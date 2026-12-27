// The ffmpeg side of src/bake.ts: hands decoded frames to the window and encodes what comes back.
const { spawn } = require('node:child_process')

const num = (v, min, max, or = 0) => Math.min(max, Math.max(min, Number.isFinite(Number(v)) ? Number(v) : or))
const even = (v) => Math.max(2, Math.round(num(v, 2, 8192, 2) / 2) * 2)

// `input` is the clip's file (already through process.cjs if it needed that). `alpha`: it has a see-through part.
function open({ ffmpeg, input, alpha, image, width, height, fps, range, out }) {
  const [W, H] = [even(width), even(height)]
  const rate = num(fps, 1, 240, 30)
  const from = image ? 0 : num(range?.from, 0, 1e6)
  const length = image ? 1 / rate : num(range?.length, 0.01, 1e6, 1)
  const total = image ? 1 : Math.max(1, Math.round(length * rate))
  const size = W * H * 4
  const read = (args) => {
    const child = spawn(ffmpeg, ['-v', 'error', ...args, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'])
    child.on('error', () => {})
    child.stderr.on('data', () => {})
    const frames = (async function* () {
      const frame = Buffer.alloc(size)
      let filled = 0
      for await (const chunk of child.stdout) {
        for (let at = 0; at < chunk.length; ) {
          const n = chunk.copy(frame, filled, at)
          filled += n
          at += n
          if (filled < size) continue
          filled = 0
          yield Buffer.from(frame)
        }
      }
    })()
    return { child, frames }
  }
  const scale = `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:-1:-1:color=black@0,format=rgba`
  const main = read([...(image ? [] : ['-ss', from.toFixed(3), '-t', length.toFixed(3)]), ...(alpha && !image ? ['-c:v', 'libvpx-vp9'] : []), '-i', input,
    '-vf', `${image ? '' : `fps=${rate},`}${scale}`, ...(image ? ['-frames:v', '1'] : [])])
  const ext = image ? 'png' : alpha ? 'webm' : 'mp4'
  const part = `${out}.part.${ext}`
  const codec = image ? ['-frames:v', '1', '-update', '1']
    : alpha ? ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-auto-alt-ref', '0', '-deadline', 'realtime', '-cpu-used', '5', '-b:v', '0', '-crf', '30', '-g', '30']
      : ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '18', '-g', '30']
  const writer = spawn(ffmpeg, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(rate), '-i', '-', ...codec, part])
  let log = ''
  writer.stderr.on('data', (d) => (log = (log + d).slice(-600)))
  writer.stdin.on('error', () => {})
  const ended = new Promise((resolve, reject) => {
    writer.on('error', reject)
    writer.on('close', (code) => (code === 0 ? resolve() : reject(new Error(log.trim() || 'The video could not be written.'))))
  })
  ended.catch(() => {})
  const kill = () => { main.child.kill(); writer.kill() }
  return {
    width: W, height: H, total, ext, part,
    async next() {
      const frame = (await main.frames.next()).value
      return frame ? { frame } : null
    },
    async write(bytes) {
      if (bytes.length !== size) throw new Error('Wrong frame size.')
      if (writer.exitCode !== null) await ended
      else if (!writer.stdin.write(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length))) await Promise.race([new Promise((r) => writer.stdin.once('drain', r)), ended])
    },
    async end() {
      writer.stdin.end()
      await ended
      main.child.kill()
    },
    kill,
  }
}

module.exports = { open }
