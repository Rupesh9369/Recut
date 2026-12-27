// Following a marked patch through a video, and turning the eyes towards the camera.
// Runs as a utility process so the window never freezes; test/check.mjs also calls it directly.
const { spawn } = require('node:child_process')
const fs = require('node:fs')

const N = 24 // the patch is compared at N x N points

// A patch `w` x `h` pixels round (x, y), as N x N values with their mean taken out, so a change of light does not matter.
function patch(get, x, y, w, h) {
  const out = new Float32Array(N * N)
  let sum = 0
  for (let j = 0, i = 0; j < N; j++) for (let k = 0; k < N; k++, i++) sum += out[i] = get(Math.round(x + ((k + 0.5) / N - 0.5) * w), Math.round(y + ((j + 0.5) / N - 0.5) * h))
  for (let i = 0; i < out.length; i++) out[i] -= sum / out.length
  return out
}

// Where the patch seen in `m` is now, looked for near where it was.
function find(get, m, scales) {
  const reach = Math.max(6, Math.round(Math.max(m.w, m.h) * m.s * 0.4))
  let best = { score: Infinity }
  const look = (x, y, s) => {
    const seen = patch(get, x, y, m.w * s, m.h * s)
    let score = 0
    for (let i = 0; i < seen.length && score < best.score * seen.length; i++) score += Math.abs(seen[i] - m.look[i])
    score /= seen.length
    // Of two as good, the nearer one.
    score *= 1 + 0.002 * Math.hypot(x - m.x, y - m.y) + 0.3 * Math.abs(s / m.s - 1)
    if (score < best.score) best = { score, x, y, s, seen }
  }
  for (let dy = -reach; dy <= reach; dy += 2) for (let dx = -reach; dx <= reach; dx += 2) look(m.x + dx, m.y + dy, m.s)
  const { x, y } = best
  for (const k of scales) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) look(x + dx, y + dy, m.s * k)
  m.x = best.x
  m.y = best.y
  m.s = best.s
  // The look is allowed to change slowly, and not at all while the patch is hidden.
  if (best.score < 30) for (let i = 0; i < m.look.length; i++) m.look[i] = m.look[i] * 0.95 + best.seen[i] * 0.05
  return m
}
const mark = (get, x, y, w, h) => ({ x, y, w, h, s: 1, look: patch(get, x, y, w, h) })
const reader = (frame, width, height) => (x, y) => frame[Math.max(0, Math.min(height - 1, y)) * width + Math.max(0, Math.min(width - 1, x))]

// `frames` are grey pictures; the box (pixels) is marked on frame `from` and followed both ways.
// Gives [x, y, scale, degrees] of the box for every frame. `planar` follows both halves, so turning is seen too.
function follow(frames, width, height, box, from, { scale = false, planar = false } = {}) {
  const [bx, by, bw, bh] = box
  const parts = planar ? [[bx - bw / 4, by, bw / 2, bh], [bx + bw / 4, by, bw / 2, bh]] : [[bx, by, bw, bh]]
  const scales = scale && !planar ? [0.96, 1, 1.04] : [1]
  const out = new Array(frames.length)
  for (const dir of [1, -1]) {
    const get0 = reader(frames[from], width, height)
    const marks = parts.map((p) => mark(get0, ...p))
    for (let i = from; i >= 0 && i < frames.length; i += dir) {
      const get = reader(frames[i], width, height)
      if (i !== from) for (const m of marks) find(get, m, scales)
      if (!planar) out[i] = [marks[0].x, marks[0].y, marks[0].s, 0]
      else {
        const [a, b] = marks
        out[i] = [(a.x + b.x) / 2, (a.y + b.y) / 2, scale ? Math.hypot(b.x - a.x, b.y - a.y) / (bw / 2) : 1, (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI]
      }
    }
  }
  return out
}

const ended = (child) => new Promise((resolve, reject) => {
  let log = ''
  child.stderr.on('data', (d) => (log = (log + d).slice(-600)))
  child.on('error', reject)
  child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(log.trim() || 'Could not read the video.'))))
})

// Calls `each` with every whole frame of a raw video stream.
async function eachFrame(stream, size, each) {
  const frame = Buffer.alloc(size)
  let filled = 0
  for await (const chunk of stream) {
    for (let at = 0; at < chunk.length; ) {
      const n = chunk.copy(frame, filled, at)
      filled += n
      at += n
      if (filled < size) continue
      filled = 0
      await each(frame)
    }
  }
}

// box: [x, y, w, h] as parts of the picture, marked `at` seconds after `start`. Gives [seconds, x, y, scale, degrees].
async function object({ ffmpeg, file, start, length, width, height, box, at, scale, planar }, onProgress) {
  const fps = 10
  const w = 320
  const h = Math.max(2, Math.round((320 * height) / width / 2) * 2)
  const child = spawn(ffmpeg, ['-v', 'error', '-ss', String(start), '-t', String(length), '-i', file, '-vf', `fps=${fps},scale=${w}:${h}`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'])
  const done = ended(child)
  done.catch(() => {})
  const frames = []
  await eachFrame(child.stdout, w * h, (f) => { frames.push(Buffer.from(f)); onProgress?.(Math.min(0.5, frames.length / (length * fps) / 2)) })
  await done
  if (!frames.length) throw new Error('No picture in that part of the file.')
  const px = [(box[0] + box[2] / 2) * w, (box[1] + box[3] / 2) * h, Math.max(8, box[2] * w), Math.max(8, box[3] * h)]
  const from = Math.max(0, Math.min(frames.length - 1, Math.round(at * fps)))
  return follow(frames, w, h, px, from, { scale, planar }).map(([x, y, s, deg], i) => [Math.round((start + i / fps) * 1000) / 1000, x / w, y / h, s, deg])
}

// Moves the dark middle of an eye towards (cx, cy). Only pixels inside the ellipse change.
function turnEye(rgb, width, height, cx, cy, rx, ry, strength) {
  const [x0, x1] = [Math.max(0, Math.floor(cx - rx)), Math.min(width - 1, Math.ceil(cx + rx))]
  const [y0, y1] = [Math.max(0, Math.floor(cy - ry)), Math.min(height - 1, Math.ceil(cy + ry))]
  if (x1 <= x0 || y1 <= y0) return [0, 0]
  const inside = []
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const r = Math.hypot((x - cx) / rx, (y - cy) / ry)
    const i = (y * width + x) * 3
    if (r < 1) inside.push([x, y, r, rgb[i] * 0.3 + rgb[i + 1] * 0.59 + rgb[i + 2] * 0.11])
  }
  if (!inside.length) return [0, 0]
  // The iris is what is much darker than the rest of the eye; the darker, the more it counts.
  const sorted = inside.map((p) => p[3]).sort((a, b) => a - b)
  const [dark, middle] = [sorted[Math.floor(sorted.length * 0.02)], sorted[Math.floor(sorted.length * 0.5)]]
  const limit = dark + (middle - dark) * 0.5
  let [sum, ix, iy] = [0, 0, 0]
  for (const [x, y, r, lum] of inside) {
    if (lum >= limit || r > 0.85) continue
    const weight = limit - lum
    sum += weight
    ix += x * weight
    iy += y * weight
  }
  if (!sum) return [0, 0]
  const dx = Math.max(-0.35 * rx, Math.min(0.35 * rx, (cx - ix / sum) * strength))
  const dy = Math.max(-0.35 * ry, Math.min(0.35 * ry, (cy - iy / sum) * strength))
  const bw = x1 - x0 + 1
  const was = Buffer.alloc(bw * (y1 - y0 + 1) * 3)
  for (let y = y0; y <= y1; y++) rgb.copy(was, (y - y0) * bw * 3, (y * width + x0) * 3, (y * width + x1 + 1) * 3)
  const get = (x, y, c) => was[((Math.max(y0, Math.min(y1, y)) - y0) * bw + Math.max(x0, Math.min(x1, x)) - x0) * 3 + c]
  for (const [x, y, r] of inside) {
    const k = r < 0.55 ? 1 : ((1 - r) / 0.45) ** 2 * (3 - 2 * ((1 - r) / 0.45))
    const [sx, sy] = [x - dx * k, y - dy * k]
    const [fx, fy] = [Math.floor(sx), Math.floor(sy)]
    const [u, v] = [sx - fx, sy - fy]
    for (let c = 0; c < 3; c++) rgb[(y * width + x) * 3 + c] = Math.round((get(fx, fy, c) * (1 - u) + get(fx + 1, fy, c) * u) * (1 - v) + (get(fx, fy + 1, c) * (1 - u) + get(fx + 1, fy + 1, c) * u) * v)
  }
  return [dx, dy]
}

// eyes: [[x, y], [x, y]] as parts of the picture, the middle of each eye opening, marked `at` seconds after `start`.
// ponytail: the eyes are found from where they were marked, with no face model; a gaze model would handle big turns.
async function eyes({ ffmpeg, file, start, length, width, height, fps, eyes: marked, at, strength, out }, onProgress) {
  const k = Math.min(1, 1920 / Math.max(width, height))
  const [w, h] = [Math.round((width * k) / 2) * 2, Math.round((height * k) / 2) * 2]
  const span = ['-ss', String(start), '-t', String(length), '-i', file]
  const rgbArgs = ['-vf', `fps=${fps},scale=${w}:${h}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']
  const green = (rgb) => (x, y) => rgb[(Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))) * 3 + 1]
  const points = marked.map(([x, y]) => [x * w, y * h])
  const apart = Math.hypot(points[1][0] - points[0][0], points[1][1] - points[0][1])
  const [rx, ry] = [apart * 0.22, apart * 0.13]
  if (rx < 4) throw new Error('The two eye marks are too close together.')
  // The look of each eye is taken from the marked frame.
  const first = spawn(ffmpeg, ['-v', 'error', '-ss', String(start + Math.max(0, Math.min(length - 1 / fps, at))), '-i', file, '-frames:v', '1', ...rgbArgs])
  const seen = ended(first)
  seen.catch(() => {})
  let marks
  await eachFrame(first.stdout, w * h * 3, (rgb) => { marks ??= points.map(([x, y]) => mark(green(rgb), x, y, rx * 4, ry * 5)) })
  await seen
  if (!marks) throw new Error('No picture at the marked time.')
  const part = `${out}.part.mp4`
  const source = spawn(ffmpeg, ['-v', 'error', ...span, ...rgbArgs])
  const writer = spawn(ffmpeg, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${w}x${h}`, '-r', String(fps), '-i', '-', ...span,
    '-map', '0:v', '-map', '1:a?', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p', '-c:a', 'aac', part])
  const done = Promise.all([ended(source), ended(writer)])
  done.catch(() => {})
  writer.stdin.on('error', () => {})
  try {
    let count = 0
    await eachFrame(source.stdout, w * h * 3, async (rgb) => {
      const get = green(rgb)
      for (const m of marks) {
        find(get, m, [1])
        turnEye(rgb, w, h, m.x, m.y, rx, ry, strength)
      }
      if (!writer.stdin.write(Buffer.from(rgb))) await new Promise((resolve) => {
        const go = () => { writer.stdin.off('drain', go); writer.off('close', go); resolve() }
        writer.stdin.on('drain', go)
        writer.on('close', go)
        if (writer.exitCode !== null) go()
      })
      count++
      onProgress?.(Math.min(1, count / (length * fps)))
    })
    writer.stdin.end()
    await done
    if (!count) throw new Error('No picture in that part of the file.')
    fs.renameSync(part, out)
  } catch (e) {
    source.kill()
    writer.kill()
    fs.rmSync(part, { force: true })
    throw e
  }
}

process.parentPort?.on('message', async ({ data: job }) => {
  try {
    let last = 0
    const report = (p) => { if (p - last >= 0.01 || p === 1) process.parentPort.postMessage({ progress: (last = p) }) }
    if (job.eyes) await eyes(job, report)
    else return process.parentPort.postMessage({ done: true, path: await object(job, report) })
    process.parentPort.postMessage({ done: true })
  } catch (e) {
    process.parentPort.postMessage({ error: e.message })
  }
})

module.exports = { follow, turnEye, object, eyes }
