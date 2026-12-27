// A video from a link, with yt-dlp: the copy in the app's data if there is one, else the one installed.
const { execFile } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const time = (v) => (/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(String(v ?? '').trim()) ? String(v).trim() : '')

function command({ url, from, to }, dir, ffmpeg) {
  if (!/^https?:\/\/\S+$/i.test(String(url ?? '').trim())) throw new Error('Give a web link to a video.')
  for (const v of [from, to]) if (String(v ?? '').trim() && !time(v)) throw new Error('Times are seconds or m:ss.')
  const part = time(from) || time(to)
  return ['--ignore-config', '--no-playlist', '--no-progress', '--encoding', 'utf-8', '--ffmpeg-location', ffmpeg,
    '-f', 'bv*[height<=1080]+ba/b[height<=1080]/b', '--merge-output-format', 'mp4', '-P', dir,
    '-o', part ? `%(title).60s [%(id)s] ${Date.now()}.%(ext)s` : '%(title).60s [%(id)s].%(ext)s', '--print', 'after_move:filepath', '--no-simulate',
    ...(part ? ['--download-sections', `*${time(from) || 0}-${time(to) || 'inf'}`, '--force-keyframes-at-cuts'] : []), '--', String(url).trim()]
}

function run(args, own) {
  return new Promise((resolve, reject) => {
    execFile(own && fs.existsSync(own) ? own : 'yt-dlp', args, { encoding: 'utf8', timeout: 1800000, maxBuffer: 1e7, windowsHide: true }, (error, stdout, stderr) => {
      const file = stdout.trim().split('\n').pop()?.trim()
      if (!error && file && fs.existsSync(file)) return resolve(path.resolve(file))
      reject(new Error(error?.code === 'ENOENT' ? 'Downloading needs yt-dlp, which is not installed.' : (stderr.match(/ERROR:.*/)?.[0] ?? 'The video could not be downloaded.').slice(0, 300)))
    })
  })
}

async function download(what, dir, ffmpeg, own) {
  const args = command(what, dir, ffmpeg)
  fs.mkdirSync(dir, { recursive: true })
  if (!time(what.from) && !time(what.to)) return run(args, own)
  const started = Date.now() - 2000
  try {
    return await run(args, own)
  } catch {
    for (const n of fs.readdirSync(dir)) if (n.endsWith('.part') && fs.statSync(path.join(dir, n)).mtimeMs >= started) fs.rmSync(path.join(dir, n), { force: true })
    // Some servers cannot give a part: take the whole video and cut it here.
    const whole = await run(command({ url: what.url }, dir, ffmpeg), own)
    const out = whole.replace(/(\.[^.\\/]+)$/, ` ${Date.now()}.mp4`)
    await new Promise((resolve, reject) => execFile(ffmpeg, ['-v', 'error', '-i', whole, '-ss', time(what.from) || '0', ...(time(what.to) ? ['-to', time(what.to)] : []), '-c:v', 'libx264', '-crf', '18', '-c:a', 'aac', out], { timeout: 1800000, windowsHide: true }, (e) => (e ? reject(new Error('The video was downloaded but could not be trimmed.')) : resolve())))
    return out
  }
}

module.exports = { download, command }
