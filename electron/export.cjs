// Builds the ffmpeg arguments for an export. Pure, so test/check.mjs can run it.
// `video` is ordered bottom layer first; every clip has its own `start` on the timeline.
const stamp = (s) => {
  const cs = Math.round(s * 100)
  const two = (n) => String(n).padStart(2, '0')
  return `${Math.floor(cs / 360000)}:${two(Math.floor(cs / 6000) % 60)}:${two(Math.floor(cs / 100) % 60)}.${two(cs % 100)}`
}

// ASS colours are &HBBGGRR&.
const colour = (hex) => `&H${hex.slice(5, 7)}${hex.slice(3, 5)}${hex.slice(1, 3)}&`
const clean = (text) => String(text).replace(/[{}\\\r\n]/g, '')

function assFile(width, height, events) {
  const size = Math.round(Math.min(width, height) * 0.075)
  return `[Script Info]
ScriptType: v4.00+
PlayResX: ${width}
PlayResY: ${height}
WrapStyle: 2

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, OutlineColour, BackColour, Bold, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV
Style: Word,Nirmala UI,${size},&H00FFFFFF,&H00000000,&H00000000,1,1,${Math.max(1, Math.round(size / 14))},0,2,20,20,${Math.round(height * 0.16)}

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${events.map(([start, end, text]) => `Dialogue: 0,${stamp(start)},${stamp(end)},Word,,0,0,0,,${text}`).join('\n')}
`
}

// One word per caption layer, where the preview draws it.
const bgr = (hex) => (/^#[0-9a-f]{6}$/i.test(hex) ? `&H${hex.slice(5)}${hex.slice(3, 5)}${hex.slice(1, 3)}&` : '')
const own = (c, unit) => (c.font ? `\\fn${clean(c.font)}` : '') + (bgr(c.color) && `\\1c${bgr(c.color)}`) + (bgr(c.outline) && `\\3c${bgr(c.outline)}`) + (c.width >= 0 ? `\\bord${+((c.width * unit) / 1080).toFixed(1)}` : '')
const buildCaptions = ({ width, height, captions }) => assFile(width, height, captions.map((c) => [c.start, c.end,
  `{\\an5\\pos(${Math.round((c.x ?? 0.5) * width)},${Math.round((c.y ?? 0.8) * height)})\\fs${Math.round((c.size ?? 0.075) * Math.min(width, height))}${own(c, Math.min(width, height))}}${String(c.text).split('\n').map((line) => clean(line).replace(/\u00a0/g, '\\h')).join('\\N')}`]))

// The same names as src/fx.ts. Only these reach ffmpeg.
const EFFECTS = {
  mono: 'colorchannelmixer=.3:.59:.11:0:.3:.59:.11:0:.3:.59:.11',
  sepia: 'colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131',
  vivid: 'hue=s=1.6',
  faded: "lutrgb=r='val*0.8+38':g='val*0.8+38':b='val*0.8+38'",
  warm: 'colorbalance=rm=.15:bm=-.15',
  cool: 'colorbalance=rm=-.12:bm=.18',
  bright: "lutrgb=r='val*1.2':g='val*1.2':b='val*1.2'",
  dark: "lutrgb=r='val*0.65':g='val*0.65':b='val*0.65'",
  invert: 'negate',
  blur: 'gblur=sigma=9',
  mirror: 'hflip',
  upside: 'vflip',
}
const AUDIO_EFFECTS = {
  denoise: 'afftdn=nf=-25',
  chorus: 'chorus=0.6:0.9:50|60:0.4|0.32:0.25|0.4:2|1.3',
  echo: 'aecho=0.8:0.7:260:0.4',
  subtle: 'aecho=0.8:0.6:90:0.2',
  room: 'aecho=0.8:0.85:40:0.35',
  hall: 'aecho=0.8:0.9:600|900:0.3|0.22',
  clarity: 'highpass=f=90,equalizer=f=3000:t=q:w=1:g=5',
  highpass: 'highpass=f=900',
  lowpass: 'lowpass=f=900',
  flanger: 'flanger=delay=5:depth=4:speed=0.5',
  phaser: 'aphaser=speed=0.6:decay=0.5',
  crush: 'acrusher=level_in=3:level_out=0.5:bits=6:mode=log',
  telephone: 'highpass=f=450,lowpass=f=3000,volume=1.5',
}
const { audioChain } = require('./audiofx.cjs')
const known = (table, name) => (Object.hasOwn(table, name) ? table[name] : null)

// Blend modes, and the colour that leaves the picture underneath as it is.
const BLENDS = { screen: 'black', lighten: 'black', multiply: 'white', darken: 'white', overlay: '0x808080', 'color-dodge': 'black', 'color-burn': 'white', 'hard-light': '0x808080', 'soft-light': '0x808080', difference: 'black', exclusion: 'black' }
// ffmpeg's names where they differ from the CSS ones.
const MODES = { 'color-dodge': 'dodge', 'color-burn': 'burn', 'hard-light': 'hardlight', 'soft-light': 'softlight' }
const num = (v) => (Number.isFinite(Number(v)) ? +Number(v).toFixed(4) : 0)

// Chroma key, then the colour settings (src/colourPlan.ts): a LUT, what needs neighbouring pixels, and local areas.
// `files` gets the LUTs and masks under names starting with `name`; `size` is the picture's size at this point.
function gradeFilters({ key, grade, alpha }, files, name, size) {
  const out = []
  if (key) out.push('format=rgba', `colorchannelmixer=ar=${num(key[0])}:ag=${num(key[1])}:ab=${num(key[2])}:aa=1`)
  if (!grade) return out
  const within = (v, max) => Math.max(-max, Math.min(max, num(v)))
  const { clarity, sharpness, grain, halation, vignette } = grade.spatial ?? {}
  // ponytail: these three filters drop see-through parts, so cut-out and keyed pictures go without them.
  const solid = !key && !alpha
  if (solid && clarity) out.push(`unsharp=13:13:${within(clarity * 0.8, 1.5)}`)
  if (solid && sharpness > 0) out.push(`unsharp=5:5:${within(sharpness, 1.5)}`)
  const lut = (text, tag) => {
    files[`${name}-${tag}.cube`] = String(text)
    return `lut3d=file=${name}-${tag}.cube:interp=trilinear`
  }
  if (grade.lut) out.push('format=rgba', lut(grade.lut, 'base'))
  ;(grade.locals ?? []).slice(0, 3).forEach((l, i) => {
    const t = `${name}-${i}`.replace(/[^a-z0-9]/gi, '')
    let area = `[b${t}]${lut(l.lut, `local${i}`)}`
    if (l.mask) {
      files[`${name}-mask${i}.png`] = Buffer.from(l.mask.slice(l.mask.indexOf(',') + 1), 'base64')
      area += `,split[c${t}][d${t}];[d${t}]alphaextract[e${t}];movie=${name}-mask${i}.png,format=rgba,alphaextract,scale=${size[0]}:${size[1]}[f${t}];[e${t}][f${t}]blend=all_mode=multiply:shortest=0:repeatlast=1[g${t}];[c${t}][g${t}]alphamerge`
    }
    out.push('format=rgba', `split[a${t}][b${t}];${area}[h${t}];[a${t}][h${t}]overlay=0:0:format=auto`, 'format=rgba')
  })
  if (solid && halation > 0) {
    const t = name.replace(/[^a-z0-9]/gi, '')
    out.push('format=gbrp', `split[ha${t}][hb${t}];[hb${t}]curves=all='0/0 0.6/0 1/1',gblur=sigma=14,colorchannelmixer=rr=1:gg=.35:bb=.2[hc${t}];[ha${t}][hc${t}]blend=all_mode=screen:all_opacity=${within(halation, 1)}`)
  }
  if (solid && vignette > 0) out.push(`vignette=angle=${num(within(vignette, 1) * 1.1)}`)
  if (solid && grain > 0) out.push(`noise=alls=${Math.round(within(grain, 1) * 30)}:allf=t`)
  return out
}

// src/fx.ts `zoomShape` as ffmpeg expressions.
function zoomShape(z, u, length) {
  const c = (v) => `clip(${v},0,1)`
  const by = (share) => c(`${u}/${Math.max(0.01, length * share).toFixed(4)}`)
  const q = c(`${u}/${Math.max(0.01, length).toFixed(4)}`)
  const out = (p, n) => `(1-pow(1-${p},${n}))`
  const hold = `min(${by(0.2)},${c(`(${length.toFixed(4)}-${u})/${Math.max(0.01, length * 0.2).toFixed(4)}`)})`
  const shapes = {
    'occ-slow': () => q, 'occ-punch': () => out(by(0.2), 3), 'occ-snap': () => out(by(0.1), 3), 'occ-whip': () => out(by(0.18), 5),
    'occ-hold': () => `if(lt(${hold},0.5),4*pow(${hold},3),1-pow(2-2*${hold},3)/2)`,
    'occ-pulse': () => `(sin(${q}*PI)*(1.15-0.15*${q}))`,
    'occ-bounce': () => `(1+pow(${by(0.4)}-1,2)*(3.04192*(${by(0.4)}-1)+2.04192))`,
    'occ-easein': () => `pow(${by(0.55)},3)`, 'occ-out': () => `(1-${by(0.35)})`,
  }
  return Object.hasOwn(shapes, z) ? `(1+0.5*${shapes[z]()})` : ''
}

// Animations and zooms as ffmpeg expressions of the timeline time `t`; src/fx.ts `motion` is the same sum.
function motion(fx, from, to) {
  const length = to - from
  const span = Math.max(0.01, Math.min(0.6, length / 2)).toFixed(3)
  const u = `(t-${from.toFixed(3)})`
  const clamp = (v) => `clip(${v},0,1)`
  const pin = clamp(`${u}/${span}`)
  const u0 = Math.max(0, from)
  const pout = clamp(`(${length.toFixed(3)}-${u})/${span}`)
  const q = clamp(`${u}/${Math.max(0.01, length).toFixed(3)}`)
  const scale = []
  const dx = []
  const dy = []
  const fades = []
  for (const [name, p, type, start] of [[fx.enter, pin, 'in', u0], [fx.exit, pout, 'out', Math.max(0, to - Number(span))]]) {
    const left = `(1-${p})`
    const fade = `fade=t=${type}:st=${start.toFixed(3)}:d=${span}`
    if (name === 'fade') fades.push(`${fade}:alpha=1`)
    else if (name === 'left') dx.push(`-${left}`)
    else if (name === 'right') dx.push(`+${left}`)
    else if (name === 'up') dy.push(`+${left}`)
    else if (name === 'down') dy.push(`-${left}`)
    else if (name === 'pop') { scale.push(`(0.6+0.4*${p})`); fades.push(`${fade}:alpha=1`) }
    else if (name === 'zoom') { scale.push(`(1.5-0.5*${p})`); fades.push(`${fade}:alpha=1`) }
    else if (name === 'flash') fades.push(`${fade}:color=white`)
  }
  if (fx.fadeIn > 0) fades.push(`fade=t=in:st=${u0.toFixed(3)}:d=${num(fx.fadeIn)}:alpha=1`)
  if (fx.fadeOut > 0) fades.push(`fade=t=out:st=${Math.max(0, to - fx.fadeOut).toFixed(3)}:d=${num(fx.fadeOut)}:alpha=1`)
  const zooms = {
    push: `(1+0.25*${q})`, pull: `(1.25-0.25*${q})`, quickin: `(1+0.3*${clamp(`${u}/0.4`)})`, quickout: `(1.3-0.3*${clamp(`${u}/0.4`)})`,
    inout: `(1+0.25*(1-abs(2*${q}-1)))`, punch: `(1+0.25*gte(${q},0.5))`,
  }
  if (known(zooms, fx.zoom)) scale.push(zooms[fx.zoom])
  const shaped = zoomShape(fx.zoom, u, length)
  if (shaped) scale.push(shaped)
  if (fx.face) {
    // Zoom in on one point; src/fx.ts `motion` is the same sum.
    const f = fx.face
    const ramp = `min(${f.easeIn > 0 ? clamp(`${u}/${num(f.easeIn)}`) : 1},${f.easeOut > 0 ? clamp(`(${length.toFixed(3)}-${u})/${num(f.easeOut)}`) : 1})`
    const grow = `(${num(f.mag - 1)}*${ramp})`
    scale.push(`(1+${grow})`)
    dx.push(`+(${num(0.5 - f.x)})*${grow}`)
    dy.push(`+(${num(0.5 - f.y)})*${grow}`)
  }
  return { scale: scale.join('*'), dx: dx.join(''), dy: dy.join(''), fades }
}

// A moved, resized, turned, faded, graded or cropped picture: the filters for it and where its top left corner goes.
// `head` runs before a mask is cut into the alpha, `tail` after it.
function place(W, H, c, scaling, files = {}, name = 'grade') {
  const { fx, size: [aw, ah] } = c
  const even = (v) => Math.max(2, Math.round(v / 2) * 2)
  const mode = fx.fit ?? scaling ?? 'fit'
  const fit = mode === 'none' ? 1 : (mode === 'fill' ? Math.max : Math.min)(W / aw, H / ah)
  const scale = fx.scale ?? 1
  const angle = ((fx.rotation ?? 0) * Math.PI) / 180
  const { l = 0, t = 0, r = 0, b = 0 } = fx.crop ?? {}
  const [fw, fh] = [even(aw * fit * scale), even(ah * fit * scale * (fx.stretch ?? 1))]
  const head = [`scale=${fw}:${fh}`, 'setsar=1', ...gradeFilters(c, files, name, [fw, fh])]
  if (known(EFFECTS, fx.effect)) head.push(EFFECTS[fx.effect])
  const tail = []
  if (l || t || r || b) tail.push(`crop=${even(fw * (1 - l - r))}:${even(fh * (1 - t - b))}:${Math.round(fw * l)}:${Math.round(fh * t)}`)
  if (fx.flipX) tail.push('hflip')
  if (fx.flipY) tail.push('vflip')
  if (angle || (fx.opacity ?? 1) < 1) tail.push('format=rgba')
  if (angle) tail.push(`rotate=${angle}:ow=rotw(${angle}):oh=roth(${angle}):c=none`)
  if ((fx.opacity ?? 1) < 1) tail.push(`colorchannelmixer=aa=${num(fx.opacity)}`)
  // Cropping moves the middle of what is left; flipping and turning carry that offset round.
  const [dx, dy] = [((l - r) / 2) * fw * (fx.flipX ? -1 : 1), ((t - b) / 2) * fh * (fx.flipY ? -1 : 1)]
  const cx = (fx.x ?? 0.5) * W + dx * Math.cos(angle) - dy * Math.sin(angle)
  const cy = (fx.y ?? 0.5) * H + dx * Math.sin(angle) + dy * Math.cos(angle)
  return { head, tail, size: [fw, fh], at: `${Math.round(cx)}-w/2:${Math.round(cy)}-h/2` }
}

// atempo only goes down to half speed per step.
const tempo = (speed) => {
  const steps = []
  for (; speed < 0.5; speed /= 0.5) steps.push('atempo=0.5')
  if (speed !== 1) steps.push(`atempo=${speed}`)
  return steps.length ? steps.join(',') + ',' : ''
}

// A line through [time, value] points as an ffmpeg expression of `t`; flat before the first and after the last.
function line(rows, column, t) {
  let out = `${num(rows[0][column])}`
  for (let i = 1; i < rows.length; i++) {
    const by = num(rows[i][column] - rows[i - 1][column])
    if (by) out += `+(${by})*clip((${t}-${num(rows[i - 1][0])})/${Math.max(0.001, rows[i][0] - rows[i - 1][0]).toFixed(4)},0,1)`
  }
  return out
}

// A stretch of a file played at changing speed: `segments` are [seconds of the source, speed].
function rampArgs(file, at, segments, video, sound) {
  let a = 0
  const spans = segments.map(([len, speed]) => ({ a, len: (a += Number(len), Number(len)), speed: Math.min(10, Math.max(0.1, Number(speed))) }))
  const graph = []
  if (video) graph.push(`[0:v]setpts='(${spans.map((s) => `clip(T-${s.a.toFixed(4)},0,${s.len.toFixed(4)})/${s.speed}`).join('+')})/TB',fps=${video}[v]`)
  if (sound) {
    graph.push(`[0:a]asplit=${spans.length}${spans.map((_, i) => `[s${i}]`).join('')}`)
    spans.forEach((s, i) => {
      const tempo = []
      let speed = s.speed
      for (; speed < 0.5; speed /= 0.5) tempo.push('atempo=0.5')
      graph.push(`[s${i}]atrim=${s.a.toFixed(4)}:${(s.a + s.len).toFixed(4)},asetpts=PTS-STARTPTS,${[...tempo, `atempo=${speed}`].join(',')}[t${i}]`)
    })
    graph.push(`${spans.map((_, i) => `[t${i}]`).join('')}concat=n=${spans.length}:v=0:a=1[a]`)
  }
  return ['-ss', at, '-t', a.toFixed(3), '-i', file, '-filter_complex', graph.join(';'),
    ...(video ? ['-map', '[v]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p'] : []), ...(sound ? ['-map', '[a]'] : [])]
}

// Returns the filter script, the ffmpeg arguments and the subtitle files to write next to where ffmpeg runs.
function buildExport(p, out, filterFile, prefix = 'vid-editor') {
  const { width: W, height: H } = p
  const total = p.duration.toFixed(3)
  const fps = Number(p.fps) || 30
  const rate = Number(p.rate) || 48000
  const inputs = []
  const files = {}
  let n = 0
  const input = (c) => {
    if (c.still) { inputs.push('-i', c.path); return n++ }
    const length = (c.out - c.in).toFixed(3)
    if (c.image) inputs.push('-loop', '1', '-framerate', String(fps), '-t', length, '-i', c.path)
    // Only libvpx reads the see-through part of a cut-out video.
    else inputs.push(...(c.alpha ? ['-c:v', 'libvpx-vp9'] : []), '-ss', c.in.toFixed(3), '-t', length, '-i', c.path)
    return n++
  }
  const filters = [`color=c=black${p.alpha ? '@0' : ''}:s=${W}x${H}:r=${fps}:d=${total},format=${p.alpha ? 'yuva420p' : 'yuv420p'}[base]`]
  let picture = 'base'
  const subtitles = (name, body, label) => {
    files[name] = body
    filters.push(`[${picture}]ass=${name}[${label}]`)
    picture = label
  }
  p.video.forEach((c, k) => {
    if (c.adjust) {
      // A copy of what is under the layer is changed and laid back over it, through the mask if there is one.
      const fx = c.fx ?? {}
      const change = ['format=rgba', ...gradeFilters({ grade: c.grade }, files, `${prefix}-j${k}`, [W, H]), ...(known(EFFECTS, fx.effect) ? [EFFECTS[fx.effect]] : []), 'format=rgba']
      const { fades } = motion({ fadeIn: fx.fadeIn, fadeOut: fx.fadeOut }, c.start, c.end)
      // Coming in, going out and zooms move the whole picture under the layer, over black.
      const moving = motion({ enter: fx.enter, exit: fx.exit, zoom: fx.zoom, face: fx.face }, ...(c.whole ?? [c.start, c.end]))
      filters.push(`[${picture}]split[u${k}][c${k}]`)
      let top = `[c${k}]${change.join(',')}`
      if (c.mask) {
        const name = `${prefix}-m${k}.png`
        files[name] = Buffer.from(c.mask.slice(c.mask.indexOf(',') + 1), 'base64')
        const m = input({ still: true, path: name })
        filters.push(`${top}[w${k}]`, `[${m}:v]scale=${W}:${H},format=gray[g${k}]`)
        top = `[w${k}][g${k}]alphamerge`
      }
      if ((fx.opacity ?? 1) < 1) top += `,colorchannelmixer=aa=${num(fx.opacity)}`
      if (fades.length) top += `,${fades.join(',')}`
      filters.push(`${top}[t${k}]`, `[u${k}][t${k}]overlay=0:0:enable='gte(t,${c.start.toFixed(3)})*lt(t,${c.end.toFixed(3)})'[o${k}]`)
      picture = `o${k}`
      if (moving.scale || moving.dx || moving.dy || moving.fades.length) {
        const sized = moving.scale ? `,scale=w='max(2,trunc(iw*${moving.scale}/2)*2)':h='max(2,trunc(ih*${moving.scale}/2)*2)':eval=frame` : ''
        const to = `x='(W-w)/2${moving.dx ? `+W*(0${moving.dx})` : ''}':y='(H-h)/2${moving.dy ? `+H*(0${moving.dy})` : ''}'`
        filters.push(`[${picture}]split[a${k}][b${k}]`, `color=c=black:s=${W}x${H}:r=${fps}:d=${total}[k${k}]`,
          `[b${k}]${['format=rgba', ...moving.fades].join(',')}${sized}[s${k}]`, `[k${k}][s${k}]overlay=${to}:eval=frame[m${k}]`,
          `[a${k}][m${k}]overlay=0:0:enable='gte(t,${c.start.toFixed(3)})*lt(t,${c.end.toFixed(3)})'[z${k}]`)
        picture = `z${k}`
      }
      return
    }
    const speed = c.speed ?? 1
    const from = c.start.toFixed(3)
    const to = (c.png || c.frames ? c.end : c.start + (c.out - c.in) / speed).toFixed(3)
    const fill = p.scaling === 'fill'
    let chain = `scale=${W}:${H}:force_original_aspect_ratio=${fill ? 'increase' : 'decrease'}:force_divisible_by=2,${fill ? `crop=${W}:${H},` : ''}setsar=1`
    let at = '(W-w)/2:(H-h)/2'
    let source
    let tail = []
    let size
    if (c.frames) {
      const list = ['ffconcat version 1.0']
      c.frames.forEach((f, i) => {
        files[`${prefix}-t${k}-${i}.png`] = Buffer.from(f.png.slice(f.png.indexOf(',') + 1), 'base64')
        list.push(`file ${prefix}-t${k}-${i}.png`, `duration ${num(f.seconds)}`)
      })
      files[`${prefix}-t${k}.txt`] = list.join('\n') + '\n'
      inputs.push('-f', 'concat', '-safe', '0', '-i', `${prefix}-t${k}.txt`)
      source = n++
      chain = 'format=rgba'
    } else if (c.png) {
      // Text and shapes arrive as a transparent picture of the whole frame.
      const name = `${prefix}-g${k}.png`
      files[name] = Buffer.from(c.png.slice(c.png.indexOf(',') + 1), 'base64')
      source = input({ image: true, in: 0, out: c.end - c.start, path: name })
      chain = 'format=rgba'
    } else {
      source = input(c)
      if (c.fx) {
        const made = place(W, H, c, p.scaling, files, `${prefix}-v${k}`)
        ;({ at, tail, size } = made)
        chain = made.head.join(',')
      }
    }
    // Text and shapes move as one picture of the whole frame, so only the motion applies to them.
    const moving = motion(c.fx ?? {}, ...(c.whole ?? [Number(from), Number(to)]))
    // Keyframes and depth: the picture is stretched over the frame and its corners are put where the path says.
    let warp = ''
    if (c.quad) {
      const on = `(on/${fps}+${from})`
      const corner = [0, 1, 2, 3].map((i) => `x${i}='${line(c.quad, 1 + i * 2, on)}':y${i}='${line(c.quad, 2 + i * 2, on)}'`).join(':')
      // The see-through border is what shows outside the corners.
      warp = `,format=gbrap,pad=iw+4:ih+4:2:2:color=black@0,scale=${W}:${H},setsar=1,perspective=${corner}:sense=destination:eval=frame,format=rgba`
      if (c.alphas) {
        files[`${prefix}-o${k}.cmd`] = Array.from({ length: Math.ceil((to - from) * fps) + 1 }, (_, i) => {
          const at = Number(from) + i / fps
          const j = c.alphas.findIndex((r) => r[0] > at)
          const [a, b] = j < 0 ? [c.alphas.at(-1), c.alphas.at(-1)] : j === 0 ? [c.alphas[0], c.alphas[0]] : [c.alphas[j - 1], c.alphas[j]]
          return `${at.toFixed(3)} colorchannelmixer@o${k} aa ${num(a[1] + (b[1] - a[1]) * (b[0] > a[0] ? (at - a[0]) / (b[0] - a[0]) : 0))};`
        }).join('\n') + '\n'
        warp += `,sendcmd=f=${prefix}-o${k}.cmd,colorchannelmixer@o${k}=aa=${num(c.alphas[0][1])}`
      }
      at = '0:0'
    }
    let after = warp
    if (moving.fades.length) after += `,format=rgba,${moving.fades.join(',')}`
    if (moving.scale) after += `,scale=w='max(2,trunc(iw*${moving.scale}/2)*2)':h='max(2,trunc(ih*${moving.scale}/2)*2)':eval=frame`
    if (moving.scale || moving.dx || moving.dy) {
      const [cx, cy] = at.split(':')
      at = `x='${cx}${moving.dx ? `+${W}*(0${moving.dx})` : ''}':y='${cy}${moving.dy ? `+${H}*(0${moving.dy})` : ''}'`
    }
    let from_ = `[${source}:v]${chain}`
    if (c.mask && size) {
      // The mask multiplies into whatever see-through parts the picture already has.
      const name = `${prefix}-m${k}.png`
      files[name] = Buffer.from(c.mask.slice(c.mask.indexOf(',') + 1), 'base64')
      const m = input({ still: true, path: name })
      filters.push(
        `${from_},format=rgba,split[x${k}][y${k}]`,
        `[y${k}]alphaextract[a${k}m]`,
        `[${m}:v]scale=${size[0]}:${size[1]},format=gray[g${k}]`,
        `[a${k}m][g${k}]blend=all_mode=multiply[am${k}]`,
      )
      from_ = `[x${k}][am${k}]alphamerge`
      if (c.stroke) {
        // The line round the mask lies on top, so the mask does not cut half of it away.
        const line = `${prefix}-s${k}.png`
        files[line] = Buffer.from(c.stroke.slice(c.stroke.indexOf(',') + 1), 'base64')
        const s = input({ still: true, path: line })
        filters.push(`${from_}[cut${k}]`, `[${s}:v]scale=${size[0]}:${size[1]},format=rgba[line${k}]`)
        from_ = `[cut${k}][line${k}]overlay=0:0:format=auto`
      }
    }
    const held = c.hold ? [`tpad=stop_mode=clone:stop_duration=${num(c.out - c.in)}`, `trim=duration=${num(c.out - c.in)}`] : []
    const rest = [...tail, ...held, `setpts=(PTS-STARTPTS)/${speed}+${from}/TB`, `fps=${fps}`].join(',')
    const enable = `enable='gte(t,${from})*lt(t,${to})'`
    filters.push(`${from_},${rest}${after}[v${k}]`)
    const neutral = known(BLENDS, c.fx?.blend)
    if (neutral) {
      filters.push(
        `color=c=${neutral}:s=${W}x${H}:r=${fps}:d=${total},format=rgba[n${k}]`,
        `[n${k}][v${k}]overlay=${at}:eof_action=pass:${enable},format=gbrp[l${k}]`,
        `[${picture}]format=gbrp[p${k}]`,
        `[p${k}][l${k}]blend=all_mode=${MODES[c.fx.blend] ?? c.fx.blend}:${enable},format=yuv420p[o${k}]`,
      )
    } else filters.push(`[${picture}][v${k}]overlay=${at}:eof_action=pass:${enable}[o${k}]`)
    picture = `o${k}`
  })
  if (p.captions?.length) subtitles(`${prefix}-words.ass`, buildCaptions(p), 'captioned')
  // Styled captions arrive as pictures of the whole frame, each held for some time (src/captionDraw.ts).
  if (p.captionFrames?.length) {
    const list = ['ffconcat version 1.0']
    p.captionFrames.forEach((c, i) => {
      files[`${prefix}-c${i}.png`] = Buffer.from(c.png.slice(c.png.indexOf(',') + 1), 'base64')
      list.push(`file ${prefix}-c${i}.png`, `duration ${num(c.seconds)}`)
    })
    files[`${prefix}-captions.txt`] = list.join('\n') + '\n'
    // Some styles take the colour out of the footage for as long as they show.
    let at = 0
    const grey = []
    for (const c of p.captionFrames) {
      const to = at + c.seconds
      if (c.mono) {
        if (grey.length && at - grey.at(-1)[1] < 1e-6) grey.at(-1)[1] = to
        else grey.push([at, to])
      }
      at = to
    }
    if (grey.length) {
      filters.push(`[${picture}]hue=s=0:enable='${grey.map(([a, b]) => `gte(t,${num(a)})*lt(t,${num(b)})`).join('+')}'[grey]`)
      picture = 'grey'
    }
    inputs.push('-f', 'concat', '-safe', '0', '-i', `${prefix}-captions.txt`)
    filters.push(`[${n++}:v]format=rgba,fps=${fps}[said]`, `[${picture}][said]overlay=0:0:eof_action=pass[captioned]`)
    picture = 'captioned'
  }

  // A chosen export size: everything is drawn at the timeline's size, then scaled, so layouts stay the same.
  if (p.size) {
    const k = p.size / Math.min(W, H)
    const even = (v) => Math.round((v * k) / 2) * 2
    filters.push(`[${picture}]scale=${even(W)}:${even(H)}:flags=lanczos,setsar=1[sized]`)
    picture = 'sized'
  }

  filters.push(`anullsrc=r=${rate}:cl=stereo,atrim=0:${total}[silence]`)
  p.audio.forEach((c, k) => {
    const speed = c.speed ?? 1
    const length = ((c.out - c.in) / speed).toFixed(3)
    const fx = c.fx ?? {}
    const made = audioChain(c.stack)
    const sound = String(fx.sound ?? '').split(',').map((n) => (known(AUDIO_EFFECTS, n) ? `${AUDIO_EFFECTS[n]},` : '')).join('') + (made ? `${made},aresample=${rate},aformat=channel_layouts=stereo,` : '')
    const curve = ['tri', 'exp', 'qsin'].includes(fx.curve) ? fx.curve : 'tri'
    let fades = ''
    if (fx.fadeIn > 0) fades += `afade=t=in:st=0:d=${Number(fx.fadeIn).toFixed(3)}:curve=${curve},`
    if (fx.fadeOut > 0) fades += `afade=t=out:st=${Math.max(0, length - fx.fadeOut).toFixed(3)}:d=${Number(fx.fadeOut).toFixed(3)}:curve=${curve},`
    filters.push(
      `[${input(c)}:a]aresample=${rate},aformat=channel_layouts=stereo,${tempo(speed)}${sound}apad,atrim=0:${length},${fades}${c.volumes ? `volume='${line(c.volumes, 1, 't')}':eval=frame` : `volume=${c.volume}`},adelay=${Math.round(c.start * 1000)}:all=1[a${k}]`,
    )
  })
  filters.push(
    p.audio.length
      ? '[silence]' + p.audio.map((_, k) => `[a${k}]`).join('') + `amix=inputs=${p.audio.length + 1}:duration=first:normalize=0[sound]`
      : '[silence]anull[sound]',
  )

  // ponytail: every clip is its own ffmpeg input; Windows caps a command line near 32k chars (~250 clips). Then render in chunks.
  // ponytail: a nest with a blend mode inside comes out on black; a blend that keeps see-through parts needs its own pass.
  const graph = p.alpha ? filters.map((x) => x.replace(/overlay=([^;\[]*?)(?=\[|$)/g, (m) => (m.includes('format=') ? m : `${m}:format=auto`))) : filters
  if (p.alpha) return {
    files,
    filter: graph.join(';\n'),
    args: ['-y', ...inputs, '-filter_complex_script', filterFile, '-map', `[${picture}]`, '-map', '[sound]', '-t', total,
      '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-auto-alt-ref', '0', '-deadline', 'realtime', '-cpu-used', '5', '-b:v', '0', '-crf', '24', '-g', '30', '-c:a', 'libopus', out],
  }
  return {
    files,
    filter: filters.join(';\n'),
    args: ['-y', ...inputs, '-filter_complex_script', filterFile, '-map', `[${picture}]`, '-map', '[sound]',
      // Says which colour space the file is in; the pictures themselves are not converted.
      '-color_primaries', 'bt709', '-colorspace', 'bt709', '-color_trc', p.colour === 'srgb' ? 'iec61966-2-1' : 'bt709',
      '-t', total, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', out],
  }
}

// The video and sound encoder settings for a choice in the export window. `card` is a working hardware encoder or ''.
const QUALITY = { high: [18, 75, 20], medium: [22, 62, 25], small: [28, 48, 31] } // nvenc cq and x264 crf, videotoolbox q, x265 crf
function encoderArgs({ codec, quality, bitrate } = {}, card = '') {
  const [q, vt, x265] = QUALITY[quality] ?? QUALITY.medium
  const hevc = codec === 'hevc'
  const video = card.endsWith('_nvenc') ? [card, '-preset', 'p4', '-cq', String(q), '-b:v', '0']
    : card ? [card, '-q:v', String(vt)]
    : hevc ? ['libx265', '-preset', 'veryfast', '-crf', String(x265)] : ['libx264', '-preset', 'veryfast', '-crf', String(q)]
  return { video: ['-c:v', ...video, ...(hevc ? ['-tag:v', 'hvc1'] : [])], audio: ['-c:a', 'aac', '-b:a', `${[128, 192, 320].includes(bitrate) ? bitrate : 192}k`] }
}

module.exports = { encoderArgs, buildExport, rampArgs, EFFECTS, AUDIO_EFFECTS }
