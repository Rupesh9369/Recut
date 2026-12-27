// Renders a changed copy of a clip's file: stabilised, deflickered, blurred, interpolated, keyed or with a finished
// cut-out edge. The preview and the export both play that copy, so they cannot differ.
const num = (v, min, max, or = 0) => Math.min(max, Math.max(min, Number.isFinite(Number(v)) ? Number(v) : or))
const hex = (v) => `0x${/^#[0-9a-f]{6}$/i.test(v) ? v.slice(1) : '00ff00'}`
const even = (v) => Math.max(2, Math.round(num(v, 2, 8192, 2) / 2) * 2)
// Grows (or for a negative number shrinks) a matte by n pixels.
const grow = (n) => (Math.round(n) ? Array(Math.abs(Math.round(n))).fill(n > 0 ? 'dilation' : 'erosion').join(',') : 'null')

// job: { input, image, fps, width, height, options, source?: { path, start, length } }. With `source`, input is a cut-out
// video whose see-through part is the matte and the picture comes from the source. Returns the ffmpeg runs and the file type.
function buildProcess(job, out) {
  const { options: o = {}, image } = job
  const [W, H] = [even(job.width), even(job.height)]
  const fps = num(job.fps, 1, 240, 30)
  const see = !!(o.chroma || job.source)
  const picture = job.source ? job.source : { path: job.input }
  const cut = (s) => (s.length ? ['-ss', num(s.start, 0, 1e6).toFixed(3), '-t', num(s.length, 0.01, 1e6).toFixed(3)] : [])
  const inputs = [...(image ? [] : cut(picture)), '-i', picture.path]
  if (job.source) inputs.push(...(image ? [] : ['-c:v', 'libvpx-vp9']), '-i', job.input)
  const passes = []
  const chain = job.source ? [...(image ? [] : [`fps=${fps}`]), `scale=${W}:${H}`] : [`scale=${W}:${H}`]
  if (!image && o.stabilize) {
    const smoothing = { min: 8, rec: 20, max: 45 }[o.stabilize.level] ?? 20
    passes.push([...inputs, '-vf', `${chain.join(',')},vidstabdetect=shakiness=6:result=shake.trf`, '-f', 'null', '-'])
    chain.push(`vidstabtransform=input=shake.trf:smoothing=${smoothing}:${o.stabilize.crop ? 'optzoom=1:crop=keep' : 'optzoom=0:crop=black'}`, 'unsharp=5:5:0.6')
  }
  if (!image && o.deflicker) {
    const strength = num(o.deflicker.strength, 1, 10, 5)
    chain.push(o.deflicker.mode === 'timelapse' ? `deflicker=size=${Math.round(5 + strength * 6)}:mode=pm` : `deflicker=size=${Math.round(2 + strength)}:mode=am`)
  }
  let blur = ''
  if (!image && o.blur) {
    const frames = Math.round(2 + (num(o.blur.amount, 0, 100, 50) / 100) * 8)
    // tmix looks backwards; moving the result earlier makes the trail lead, or sit on both sides.
    const ahead = { forward: frames - 1, both: Math.floor((frames - 1) / 2) }[o.blur.direction] ?? 0
    blur = `tmix=frames=${frames}${ahead ? `,trim=start_frame=${ahead},setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop=${ahead}` : ''}`
  }
  const smooth = !image && o.interpolate ? `minterpolate=fps=${num(o.interpolate.fps, 24, 240, 120)}:mi_mode=mci` : ''

  const graph = [`[0:v]${chain.join(',')}[v0]`]
  let v = 'v0'
  const step = (filter, label) => { graph.push(`[${v}]${filter}[${label}]`); v = label }
  if (blur) {
    const sharp = num(o.blur.blend, 0, 100) / 100
    if (sharp) {
      graph.push(`[${v}]split[s0][s1]`, `[s1]${blur}[b]`, `[b][s0]blend=all_mode=normal:all_opacity=${sharp}:shortest=1[vb]`)
      v = 'vb'
    } else step(blur, 'vb')
  }
  if (smooth) step(smooth, 'vi')

  if (see) {
    if (o.chroma) {
      const c = o.chroma
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex(c.color).slice(i + 1, i + 3), 16))
      step(`format=yuva420p,chromakey=${hex(c.color)}:similarity=${(0.01 + num(c.strength, 0, 1, 0.1) * 0.4).toFixed(3)}:blend=${(num(c.soften, 0, 1) * 0.3).toFixed(3)}`, 'vk')
      const spill = num(c.spill, 0, 1)
      if (spill && Math.max(g, b) > r) step(`format=rgba,despill=type=${b > g ? 'blue' : 'green'}:mix=${spill}`, 'vd')
    }
    graph.push(`[${v}]format=rgba,split[rgb][am]`)
    if (job.source) graph.push('[am]nullsink', `[1:v]${image ? '' : `fps=${fps},`}format=rgba,alphaextract,scale=${W}:${H}[a0]`)
    else graph.push('[am]alphaextract[a0]')
    const e = o.edge ?? {}
    const feather = num(e.feather, 0, 100)
    const matte = [grow(num(e.shrink, -50, 50)), ...(feather ? [`gblur=sigma=${feather}`] : []), ...(e.invert ? ['negate'] : [])]
    graph.push(`[a0]format=gray,${matte.join(',')}[a1]`)
    const line = o.stroke
    if (line) {
      const width = num(line.width, 1, 30, 4)
      const off = num(line.place, -20, 20)
      // The line is the band between two grown copies of the matte.
      graph.push('[a1]split=3[keep][o0][i0]', `[o0]${grow(off + width)}[o1]`, `[i0]${grow(off)}[i1]`, '[o1][i1]blend=all_mode=subtract[ring0]')
      graph.push(`[ring0]${line.style === 'dashed' ? "geq=lum='if(lt(mod(X+Y,28),17),lum(X,Y),0)'" : 'null'}[ring]`)
      graph.push('[rgb][keep]alphamerge[body]', `color=c=${hex(line.color)}:s=${W}x${H}:r=${fps},format=rgb24[paint]`, '[paint][ring]alphamerge=shortest=1[stroke]', '[body][stroke]overlay=format=auto:shortest=1[done]')
    } else graph.push('[rgb][a1]alphamerge[done]')
    v = 'done'
  }
  step(see && !image ? 'format=yuva420p' : image ? 'null' : 'format=yuv420p', 'out')
  const ext = image ? 'png' : see ? 'webm' : 'mp4'
  const codec = image ? ['-frames:v', '1', '-update', '1']
    : see ? ['-c:v', 'libvpx-vp9', '-auto-alt-ref', '0', '-deadline', 'realtime', '-cpu-used', '5', '-b:v', '0', '-crf', '30', '-g', '30']
      : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-g', '30']
  passes.push([...inputs, '-filter_complex', graph.join(';'), '-map', '[out]', '-an', ...codec, `${out}.${ext}`])
  return { passes, ext }
}

module.exports = { buildProcess }
