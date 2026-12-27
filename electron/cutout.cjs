// Cuts the subject (people) out of a picture or a stretch of video, leaving the background see-through.
// Runs as a utility process so the window never freezes; `cutout` is also run directly by test/check.mjs.
const { spawn } = require('node:child_process')
const fs = require('node:fs')

const MODEL = 'Xenova/modnet' // Apache-2.0, made for people

// `matte(rgb)` returns one opacity byte per pixel.
async function cutout({ ffmpeg, file, start, length, width, height, fps, image, out }, matte, onProgress) {
  const part = `${out}.part.${image ? 'png' : 'webm'}`
  const reader = spawn(ffmpeg, ['-v', 'error', ...(image ? [] : ['-ss', String(start), '-t', String(length)]), '-i', file, ...(image ? ['-frames:v', '1'] : []),
    '-vf', `${image ? '' : `fps=${fps},`}scale=${width}:${height}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
  const writer = spawn(ffmpeg, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-r', String(fps), '-i', '-',
    ...(image ? ['-frames:v', '1', '-update', '1'] : ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-auto-alt-ref', '0', '-deadline', 'realtime', '-cpu-used', '5', '-b:v', '0', '-crf', '30', '-g', '30']), part])
  let log = ''
  const ended = (child) => new Promise((resolve, reject) => {
    child.stderr.on('data', (d) => (log = (log + d).slice(-600)))
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(log.trim() || 'Could not read the video.'))))
  })
  const done = Promise.all([ended(reader), ended(writer)])
  done.catch(() => {}) // reported by the await below
  writer.stdin.on('error', () => {}) // a dead writer shows up as its exit code
  try {
    const frame = Buffer.alloc(width * height * 3)
    const total = image ? 1 : Math.max(1, Math.round(length * fps))
    let filled = 0
    let count = 0
    for await (const chunk of reader.stdout) {
      for (let at = 0; at < chunk.length; ) {
        const n = chunk.copy(frame, filled, at)
        filled += n
        at += n
        if (filled < frame.length) continue
        filled = 0
        const alpha = await matte(frame)
        const rgba = Buffer.alloc(width * height * 4)
        for (let i = 0; i < width * height; i++) {
          frame.copy(rgba, i * 4, i * 3, i * 3 + 3)
          rgba[i * 4 + 3] = alpha[i]
        }
        // Wait for the writer to catch up; give up waiting if it died.
        if (!writer.stdin.write(rgba)) await new Promise((resolve) => {
          const go = () => { writer.stdin.off('drain', go).off('error', go); writer.off('close', go); resolve() }
          writer.stdin.on('drain', go).on('error', go)
          writer.on('close', go)
          if (writer.exitCode !== null) go()
        })
        count++
        onProgress?.(Math.min(1, count / total))
      }
    }
    writer.stdin.end()
    await done
    if (!count) throw new Error('No picture in that part of the file.')
    fs.renameSync(part, out)
  } catch (e) {
    reader.kill()
    writer.kill()
    fs.rmSync(part, { force: true })
    throw e
  }
}

// Where the head is, twice a second: the middle of the top of the person's outline.
async function track({ ffmpeg, file, start, length, width, height }, matte, onProgress) {
  const reader = spawn(ffmpeg, ['-v', 'error', '-ss', String(start), '-t', String(length), '-i', file, '-vf', `fps=2,scale=${width}:${height}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
  let log = ''
  reader.stderr.on('data', (d) => (log = (log + d).slice(-600)))
  const closed = new Promise((resolve, reject) => { reader.on('error', reject); reader.on('close', resolve) })
  closed.catch(() => {})
  const frame = Buffer.alloc(width * height * 3)
  const found = []
  let filled = 0
  try {
    for await (const chunk of reader.stdout) {
      for (let at = 0; at < chunk.length; ) {
        const n = chunk.copy(frame, filled, at)
        filled += n
        at += n
        if (filled < frame.length) continue
        filled = 0
        found.push([Math.round((start + found.length / 2) * 1000) / 1000, head(await matte(frame), width, height)])
        onProgress?.(Math.min(1, found.length / Math.max(1, length * 2)))
      }
    }
    if ((await closed) !== 0 || !found.length) throw new Error(log.trim() || 'No picture in that part of the file.')
  } finally {
    reader.kill()
  }
  return found
}
function head(alpha, width, height) {
  let top = 0
  const solid = (y) => { let n = 0; for (let x = 0; x < width; x++) if (alpha[y * width + x] > 128) n++; return n }
  while (top < height && solid(top) < width * 0.02) top++
  const bottom = Math.min(height, top + Math.round(height * 0.25))
  let sum = 0
  let count = 0
  for (let y = top; y < bottom; y++) for (let x = 0; x < width; x++) if (alpha[y * width + x] > 128) { sum += x; count++ }
  return count > width * height * 0.003 ? Math.round((sum / count / width) * 1000) / 1000 : null
}

async function segmenter(cacheDir, download, width, height) {
  const { pipeline, env, RawImage } = await import('@huggingface/transformers')
  env.cacheDir = cacheDir
  env.allowRemoteModels = download
  const run = await pipeline('background-removal', MODEL, { dtype: 'fp32' })
  return async (rgb) => {
    const [out] = [await run(new RawImage(new Uint8ClampedArray(rgb), width, height, 3))].flat()
    const alpha = Buffer.alloc(width * height)
    for (let i = 0; i < alpha.length; i++) alpha[i] = out.data[i * out.channels + out.channels - 1]
    return alpha
  }
}

process.parentPort?.on('message', async ({ data: job }) => {
  try {
    const matte = await segmenter(process.argv[2], job.download, job.width, job.height)
    let last = 0
    const report = (p) => { if (p - last >= 0.01 || p === 1) process.parentPort.postMessage({ progress: (last = p) }) }
    if (job.track) return process.parentPort.postMessage({ done: true, faces: await track(job, matte, report) })
    await cutout(job, matte, report)
    process.parentPort.postMessage({ done: true })
  } catch (e) {
    process.parentPort.postMessage({ error: e.message })
  }
})

module.exports = { cutout, track }
