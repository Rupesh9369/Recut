const { app, BrowserWindow, nativeTheme, Menu, dialog, ipcMain, screen, utilityProcess, clipboard, desktopCapturer, session, shell, safeStorage } = require('electron')
const { execFile, spawn } = require('node:child_process')
const crypto = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
// System windows say Recut; projects and settings stay in the folder they are already in.
const home = app.getPath('userData')
app.setName('Recut')
app.setPath('userData', home)
const styles = require('./styles.cjs')
const update = require('./update.cjs')
const { rampArgs, encoderArgs, buildExport, AUDIO_EFFECTS } = require('./export.cjs')
const { searchAudio, download, waveform } = require('./stock.cjs')
const { searchMedia } = require('./media.cjs')
const { buildProcess } = require('./process.cjs')
const { open: openBake } = require('./bake.cjs')
const { render: renderTemplate } = require('./template.cjs')
const TEMPLATES = () => require('../src/occ/templates.json')
const { audioChain } = require('./audiofx.cjs')
// A Mac app opened from the Dock gets a bare PATH: the AI tools, node, yt-dlp and python are looked for here too.
if (process.platform !== 'win32') {
  const home = require('node:os').homedir()
  process.env.PATH = [...new Set([...(process.env.PATH ?? '').split(':'), '/opt/homebrew/bin', '/usr/local/bin', `${home}/.local/bin`, `${home}/.npm-global/bin`, `${home}/.opencode/bin`])].filter(Boolean).join(':')
}
try {
  process.loadEnvFile(path.join(__dirname, '..', '.env'))
} catch {} // no .env: the stock tabs say so
const { serveMcp, TOOLS, STUDIO_TOOLS } = require('./mcp.cjs')
const { readPremiere } = require('./premiere.cjs')
const tools = require('./tools.cjs')
const { findAgent, listAgents, signIn, askAgent, askOllama } = require('./agent.cjs')
const eleven = require('./eleven.cjs')
const cloud = require('./cloud.cjs')
const library = require('./library.cjs')
const link = require('./fetch.cjs')
library.scheme()
const { writeRecut, readRecut } = require('./recut.cjs')

// An installed app cannot start a program from inside its archive; the binary is unpacked beside it.
const ffmpeg = require('ffmpeg-static').replace('app.asar', 'app.asar.unpacked')
const VIDEO = ['mp4', 'mov', 'm4v', 'webm', 'mkv']
const AUDIO = ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac']
const IMAGE = ['png', 'jpg', 'jpeg', 'webp', 'bmp']

const run = (args, encoding) =>
  new Promise((resolve) => execFile(ffmpeg, args, { encoding, maxBuffer: 1 << 24 }, (_e, stdout, stderr) => resolve({ stdout, stderr })))

const probeSeconds = async (file) => {
  const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(String((await run(['-hide_banner', '-i', file])).stderr))
  return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : 0
}
async function probe(file) {
  const ext = path.extname(file).slice(1).toLowerCase()
  if (ext === 'srt') {
    // A subtitle file is read here; it is text, and small.
    const data = await fs.promises.stat(file).then((s) => (s.size > 2e6 ? null : fs.promises.readFile(file))).catch(() => null)
    if (!data) return null
    const utf16 = data[0] === 0xff && data[1] === 0xfe
    return { path: file, name: path.basename(file), kind: 'subtitle', text: data.toString(utf16 ? 'utf16le' : 'utf8').replace(/^\uFEFF/, '') }
  }
  const image = IMAGE.includes(ext)
  const kind = image || VIDEO.includes(ext) ? 'video' : AUDIO.includes(ext) ? 'audio' : null
  if (!kind) return null
  const info = String((await run(['-hide_banner', '-i', file])).stderr)
  let thumb = ''
  if (kind === 'video') {
    const { stdout } = await run(['-v', 'error', ...(image ? [] : ['-ss', '0.5']), '-i', file, '-frames:v', '1', '-vf', 'scale=268:-2', '-f', 'image2pipe', '-c:v', 'mjpeg', '-'], 'buffer')
    if (stdout.length) thumb = 'data:image/jpeg;base64,' + stdout.toString('base64')
  }
  return { path: file, url: pathToFileURL(file).href, name: path.basename(file), kind, thumb, hasAudio: !image && /Stream #.*Audio:/.test(info), ...(image && { image }) }
}

ipcMain.handle('pick', async (e) => {
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Video, audio, images and subtitles', extensions: [...VIDEO, ...AUDIO, ...IMAGE, 'srt'] }],
  })
  return r.filePaths
})

ipcMain.handle('probe', async (_e, files) => (await Promise.all(files.map(probe))).filter(Boolean))

ipcMain.handle('stock-search', (_e, query, category) => searchAudio(query, category))
ipcMain.handle('stock-wave', (_e, id) => waveform(id))
// One render at a time; a finished one is found again by its name.
async function processed(e, job, key) {
  const stat = fs.statSync(job.input)
  const name = crypto.createHash('sha1').update(`${JSON.stringify(job)}|${stat.size}|${stat.mtimeMs}`).digest('hex')
  const dir = data('processed')
  const work = path.join(dir, name)
  const { passes, ext } = buildProcess(job, path.join(dir, `${name}.part`))
  const out = `${work}.${ext}`
  if (!fs.existsSync(out)) {
    fs.mkdirSync(work, { recursive: true })
    const seconds = job.source?.length || (await probeSeconds(job.input)) || 1
    try {
      for (const [i, args] of passes.entries()) {
        await new Promise((resolve, reject) => {
          const child = spawn(ffmpeg, ['-v', 'error', '-y', '-progress', 'pipe:1', '-nostats', ...args], { cwd: work })
          let log = ''
          child.stderr.on('data', (d) => (log = (log + d).slice(-600)))
          child.stdout.on('data', (d) => {
            const at = /out_time_us=(\d+)/.exec(String(d))
            if (at && !e.sender.isDestroyed()) e.sender.send('process-progress', { key, done: (i + Math.min(1, at[1] / 1e6 / seconds)) / passes.length })
          })
          child.on('error', reject)
          child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(log.trim() || 'The video could not be processed.'))))
        })
      }
      fs.renameSync(path.join(dir, `${name}.part.${ext}`), out)
    } finally {
      fs.rmSync(work, { recursive: true, force: true })
      fs.rmSync(path.join(dir, `${name}.part.${ext}`), { force: true })
    }
  }
  return { path: out, url: pathToFileURL(out).href }
}
ipcMain.handle('process', processed)

// Effects and transitions: see electron/bake.cjs and src/bake.ts.
const bakes = new Map()
ipcMain.handle('bake-start', async (e, job) => {
  const { shader, transition, ...rest } = job.options
  const stat = fs.statSync(job.input)
  const name = crypto.createHash('sha1').update(`${JSON.stringify(job)}|${stat.size}|${stat.mtimeMs}`).digest('hex')
  const ext = job.image ? 'png' : null
  for (const x of ext ? [ext] : ['mp4', 'webm']) {
    const found = data('processed', `${name}.${x}`)
    if (fs.existsSync(found)) return { made: { path: found, url: pathToFileURL(found).href } }
  }
  fs.mkdirSync(data('processed'), { recursive: true })
  // Other processing on the same clip comes first.
  const first = Object.keys(rest).length ? await processed(e, { ...job, options: rest, range: undefined }, name) : null
  const input = first?.path ?? job.input
  const alpha = input.endsWith('.webm')
  const session = openBake({ ffmpeg, input, alpha, image: job.image, width: job.width, height: job.height, fps: job.fps, range: job.range, out: data('processed', name) })
  const id = crypto.randomUUID()
  bakes.set(id, { ...session, out: data('processed', `${name}.${session.ext}`) })
  return { id, width: session.width, height: session.height, total: session.total }
})
ipcMain.handle('bake-next', (_e, id) => bakes.get(id).next())
ipcMain.handle('bake-write', (_e, id, frame) => bakes.get(id).write(frame))
ipcMain.handle('bake-end', async (_e, id) => {
  const b = bakes.get(id)
  await b.end()
  bakes.delete(id)
  fs.renameSync(b.part, b.out)
  return { path: b.out, url: pathToFileURL(b.out).href }
})
ipcMain.handle('bake-cancel', (_e, id) => {
  const b = bakes.get(id)
  if (!b) return
  bakes.delete(id)
  b.kill()
  setTimeout(() => fs.rmSync(b.part, { force: true }), 500)
})
ipcMain.handle('template', async (e, id, props) => {
  const t = TEMPLATES().find((x) => x.id === id)
  if (!t) throw new Error('No such template.')
  // Only the template's own settings, as plain values.
  const clean = Object.fromEntries(Object.entries(props ?? {}).filter(([k, v]) => Object.hasOwn(t.props, k) && ['string', 'number', 'boolean'].includes(typeof v)).map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, 500) : v]))
  const name = crypto.createHash('sha1').update(JSON.stringify([id, clean])).digest('hex')
  fs.mkdirSync(data('templates'), { recursive: true })
  const out = data('templates', `${name}.webm`)
  await renderTemplate({ ffmpeg, id, props: clean, width: t.width, height: t.height, fps: t.fps, frames: t.frames, out, onProgress: (done) => { if (!e.sender.isDestroyed()) e.sender.send('template-progress', done) } })
  return out
})
ipcMain.handle('media-search', (_e, kind, query, page) => searchMedia(kind, query, page))
const stockAdd = async (item) => {
  const file = await download(item, data('library'))
  if (!item.sticker || !file.endsWith('.gif')) return file
  // A GIF cannot be a timeline clip; WebM keeps it moving and see-through.
  const out = file.replace(/gif$/, 'webm')
  if (!fs.existsSync(out)) {
    const made = await run(['-v', 'error', '-y', '-i', file, '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuva420p', '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '32', out])
    if (!fs.existsSync(out)) throw new Error(`The sticker could not be converted. ${made.stderr ?? ''}`.trim())
  }
  return out
}
ipcMain.handle('stock-add', (_e, item) => stockAdd(item))

const premiereEntry = (file) => ({ path: file, name: path.basename(file, path.extname(file)), folder: path.dirname(file), time: fs.statSync(file).mtimeMs })

// Premiere projects in the usual folders, newest first. Its automatic backups are left out.
ipcMain.handle('find-premiere', async () => {
  const found = []
  let looked = 0
  const walk = async (dir, depth) => {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => [])
    for (const e of entries) {
      if (++looked > 20000 || found.length >= 100) return
      const full = path.join(dir, e.name)
      if (e.isDirectory() && depth < 4 && !/^\.|node_modules|Auto-Save/i.test(e.name)) await walk(full, depth + 1)
      else if (e.isFile() && /\.prproj$/i.test(e.name)) found.push(premiereEntry(full))
    }
  }
  for (const name of ['documents', 'downloads', 'desktop']) await walk(app.getPath(name), 0)
  return found.sort((a, b) => b.time - a.time)
})
// Every picture, video and sound directly inside a chosen folder.
ipcMain.handle('pick-folder', async (e) => {
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { properties: ['openDirectory'] })
  if (r.canceled) return []
  const wanted = new Set([...VIDEO, ...AUDIO, ...IMAGE, 'srt'])
  return fs.readdirSync(r.filePaths[0], { withFileTypes: true })
    .filter((f) => f.isFile() && wanted.has(path.extname(f.name).slice(1).toLowerCase())).map((f) => path.join(r.filePaths[0], f.name))
})

ipcMain.handle('pick-premiere', async (e) => {
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Premiere Pro project', extensions: ['prproj'] }] })
  return r.filePaths.map(premiereEntry)
})
ipcMain.handle('read-premiere', async (_e, file) => {
  if (typeof file !== 'string' || !/\.prproj$/i.test(file)) throw new Error('Choose a .prproj file.')
  return { name: path.basename(file, path.extname(file)), ...readPremiere(await fs.promises.readFile(file)) }
})

// Frames from along a video, tiled in one picture, for the timeline.
ipcMain.handle('strip', async (_e, file, duration) => {
  const count = Math.max(1, Math.min(240, Math.ceil(duration * 2)))
  const cols = Math.min(10, count)
  const rows = Math.ceil(count / cols)
  const { stdout } = await run(['-v', 'error', '-i', file, '-vf', `fps=${count / duration},scale=-2:108,tile=${cols}x${rows}`, '-frames:v', '1', '-q:v', '3', '-f', 'image2pipe', '-c:v', 'mjpeg', '-'], 'buffer')
  if (!stdout.length) throw new Error('No frames.')
  return { url: 'data:image/jpeg;base64,' + stdout.toString('base64'), count, cols, rows }
})

// Loudest sample in each 1/rate second, 0-255, for drawing the waveform.
ipcMain.handle('peaks', (_e, file, rate, channel) => new Promise((resolve, reject) => {
  const size = Math.round(8000 / rate)
  const child = spawn(ffmpeg, ['-v', 'error', '-i', file, '-vn', ...(channel === 0 || channel === 1 ? ['-af', `aformat=channel_layouts=stereo,pan=mono|c0=c${channel}`] : ['-ac', '1']), '-ar', '8000', '-f', 's16le', '-'])
  const peaks = []
  let max = 0
  let count = 0
  let odd = Buffer.alloc(0)
  child.stdout.on('data', (chunk) => {
    const data = Buffer.concat([odd, chunk])
    const whole = data.length - (data.length % 2)
    for (let i = 0; i < whole; i += 2) {
      max = Math.max(max, Math.abs(data.readInt16LE(i)))
      if (++count === size) {
        peaks.push(max)
        max = count = 0
      }
    }
    odd = data.subarray(whole)
  })
  child.stderr.resume()
  child.on('error', reject)
  child.on('close', (code) => {
    if (code !== 0) return reject(new Error('Could not read the sound.'))
    // Scale to the file's own loudest point so quiet voices are still visible.
    const top = peaks.reduce((m, v) => Math.max(m, v), 1)
    resolve(peaks.map((v) => Math.round((v / top) * 255)))
  })
}))

const data = (...parts) => path.join(app.getPath('userData'), ...parts)
const readSettings = () => {
  try {
    return JSON.parse(fs.readFileSync(data('settings.json'), 'utf8'))
  } catch {
    return {}
  }
}
let settings = { model: '', language: 'hindi', mcp: false, token: '' }
// The folder of the project on screen: what the app makes for it is kept there.
// ponytail: one for all windows, the last opened; keep one per window if two projects are worked on at once.
let projectDir = ''
const ownDir = (kind) => (projectDir && fs.existsSync(projectDir) ? path.join(projectDir, kind) : data(kind))
const saveSettings = () => fs.writeFileSync(data('settings.json'), JSON.stringify(settings))

// A smaller copy of a video, so preview stays smooth. Export always uses the original.
ipcMain.handle('proxy', async (_e, file, divisor) => {
  if (![2, 4].includes(divisor)) throw new Error('Bad preview size.')
  const stat = fs.statSync(file)
  const name = crypto.createHash('sha1').update(`${file}|${stat.size}|${stat.mtimeMs}|${divisor}`).digest('hex') + '.mp4'
  const out = data('proxies', name)
  if (!fs.existsSync(out)) {
    fs.mkdirSync(data('proxies'), { recursive: true })
    const part = out + '.part.mp4'
    await new Promise((resolve, reject) => {
      const child = spawn(ffmpeg, ['-v', 'error', '-y', '-i', file, '-vf', `scale=trunc(iw/${divisor}/2)*2:-2`, '-c:v', 'libx264', '-preset', 'ultrafast',
        '-crf', '28', '-g', '15', '-pix_fmt', 'yuv420p', '-c:a', 'aac', part])
      child.stderr.resume()
      child.on('error', reject)
      child.on('close', (code) => (code === 0 ? resolve() : reject(new Error('Could not make the preview copy.'))))
    })
    fs.renameSync(part, out)
  }
  return pathToFileURL(out).href
})

// What ffmpeg says about a file, for the File tab.
ipcMain.handle('file-info', async (_e, file) => {
  const text = String((await run(['-hide_banner', '-i', file])).stderr)
  const video = /Stream #.*Video: (\w+)[^,]*, (\w+)/.exec(text)
  const audio = /Stream #.*Audio: (\w+)[^,]*, (\d+) Hz, ([\w.]+)/.exec(text)
  const fps = /([\d.]+) fps/.exec(text)
  const size = fs.statSync(file).size
  return [
    fps && ['Frame rate', `${fps[1]} fps`],
    audio && ['Sample rate', `${audio[2] / 1000} kHz`],
    audio && ['Channels', audio[3]],
    ['Codec', [video?.[1], audio?.[1]].filter(Boolean).join(' · ')],
    video && ['Color format', video[2]],
    video && ['Color depth', `${/p(10|12)(le|be)/.exec(video[2])?.[1] ?? 8}-bit`],
    ['Format', path.extname(file).slice(1).toLowerCase()],
    ['File size', `${(size / 1048576).toFixed(1)} MB (${size.toLocaleString('en-US')} bytes)`],
  ].filter(Boolean)
})

// The sound of a file run through a Library audio effect, for the preview.
ipcMain.handle('fx-audio', async (_e, file, name, stack) => {
  const effects = String(name ?? '').split(',').filter(Boolean)
  if (!effects.every((n) => Object.hasOwn(AUDIO_EFFECTS, n))) throw new Error('Unknown effect.')
  const filters = [...effects.map((n) => AUDIO_EFFECTS[n]), audioChain(stack)].filter(Boolean).join(',') || 'anull'
  const stat = fs.statSync(file)
  const out = data('proxies', crypto.createHash('sha1').update(`${file}|${stat.size}|${stat.mtimeMs}|${filters}`).digest('hex') + '.m4a')
  if (!fs.existsSync(out)) {
    fs.mkdirSync(data('proxies'), { recursive: true })
    const part = out + '.part.m4a'
    const { stderr } = await run(['-v', 'error', '-y', '-i', file, '-vn', '-af', filters, part])
    if (!fs.existsSync(part)) throw new Error(`Could not apply the effect. ${String(stderr).slice(-200)}`)
    fs.renameSync(part, out)
  }
  return pathToFileURL(out).href
})

// The screen the user picked in the record menu is the one that gets captured.
let chosenScreen = ''
const sources = () => desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 0, height: 0 } })
ipcMain.handle('screens', async () => (await sources()).map((s) => ({ id: s.id, name: s.name })))
ipcMain.handle('choose-screen', (_e, id) => { chosenScreen = String(id) })

// A browser recording has no length in its header; ffmpeg rewrites it into an ordinary file.
ipcMain.handle('save-recording', async (_e, kind, bytes) => {
  if (!['voice', 'camera', 'screen'].includes(kind)) throw new Error('Unknown recording.')
  const dir = ownDir('recordings')
  fs.mkdirSync(dir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const raw = path.join(dir, `${stamp}.webm`)
  const out = path.join(dir, `${{ voice: 'Voiceover', camera: 'Camera', screen: 'Screen' }[kind]} ${stamp}.${kind === 'voice' ? 'm4a' : 'mp4'}`)
  fs.writeFileSync(raw, Buffer.from(bytes))
  const format = kind === 'voice' ? ['-vn', '-c:a', 'aac'] : ['-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac']
  const { stderr } = await run(['-v', 'error', '-y', '-i', raw, ...format, out])
  // The raw recording stays if it could not be converted.
  if (!fs.existsSync(out)) throw new Error(`Could not save the recording (kept at ${raw}). ${String(stderr).slice(-200)}`)
  fs.rmSync(raw, { force: true })
  return out
})
// ponytail: the frame as it is on screen, so at screen size. Render through the export plan if full size is needed.
ipcMain.handle('snapshot', async (e, rect) => {
  const win = BrowserWindow.fromWebContents(e.sender)
  const zoom = e.sender.getZoomFactor()
  const shot = await e.sender.capturePage(Object.fromEntries(Object.entries(rect).map(([k, v]) => [k, Math.round(Number(v) * zoom)])))
  const { filePath } = await dialog.showSaveDialog(win, { defaultPath: 'frame.png', filters: [{ name: 'PNG', extensions: ['png'] }] })
  if (filePath) fs.writeFileSync(filePath, shot.toPNG())
})
// The quiet stretches of a file's sound, in its own seconds.
ipcMain.handle('silences', async (_e, file, noise, least) => {
  if (typeof file !== 'string' || !fs.existsSync(file)) throw new Error('File not found.')
  const db = Math.max(-60, Math.min(-15, Number(noise) || -32))
  const seconds = Math.max(0.2, Math.min(5, Number(least) || 0.5))
  const { stderr } = await run(['-i', file, '-vn', '-af', `silencedetect=noise=${db}dB:d=${seconds}`, '-f', 'null', '-'])
  const found = []
  for (const [, key, at] of String(stderr).matchAll(/silence_(start|end): (-?[\d.]+)/g)) {
    if (key === 'start') found.push([Math.max(0, Number(at)), 1e9])
    else if (found.length) found.at(-1)[1] = Number(at)
  }
  return found
})

ipcMain.handle('track-faces', async (e, job, download) => {
  if (cutter) throw new Error('The background tool is busy. Wait for it to finish.')
  if (typeof job?.path !== 'string' || !fs.existsSync(job.path)) throw new Error('File not found.')
  const num = (v, min, max) => { if (!Number.isFinite(v)) throw new Error('Bad clip.'); return Math.max(min, Math.min(max, v)) }
  const small = 384 / Math.max(num(job.width, 2, 16384), num(job.height, 2, 16384))
  const even = (v) => Math.max(2, Math.round((v * small) / 2) * 2)
  cutter = utilityProcess.fork(path.join(__dirname, 'cutout.cjs'), [data('models')])
  const child = cutter
  try {
    const faces = await new Promise((resolve, reject) => {
      child.on('message', (m) => {
        if (m.progress !== undefined) return e.sender.send('cutout-progress', m.progress)
        m.error ? reject(new Error(m.error)) : resolve(m.faces)
      })
      child.on('exit', () => reject(new Error('CANCELLED')))
      child.postMessage({ track: true, ffmpeg, file: job.path, start: num(job.start, 0, 1e7), length: num(job.length, 0.04, 1e7), width: even(job.width), height: even(job.height), download: !!download })
    })
    fs.writeFileSync(marker('modnet'), '')
    return faces
  } finally {
    cutter = null
    child.kill()
  }
})

// Following an object, and eye contact: electron/track.cjs, in a process of its own.
async function tracker(e, job) {
  if (cutter) throw new Error('The background tool is busy. Wait for it to finish.')
  cutter = utilityProcess.fork(path.join(__dirname, 'track.cjs'))
  const child = cutter
  try {
    return await new Promise((resolve, reject) => {
      child.on('message', (m) => {
        if (m.progress !== undefined) return e.sender.send('cutout-progress', m.progress)
        m.error ? reject(new Error(m.error)) : resolve(m.path)
      })
      child.on('exit', () => reject(new Error('CANCELLED')))
      child.postMessage(job)
    })
  } finally {
    cutter = null
    child.kill()
  }
}
const stretchOf = (job) => {
  if (typeof job?.file !== 'string' || !fs.existsSync(job.file)) throw new Error('File not found.')
  const num = (v, min, max) => { if (!Number.isFinite(v)) throw new Error('Bad clip.'); return Math.max(min, Math.min(max, v)) }
  return { num, base: { ffmpeg, file: job.file, start: num(job.start, 0, 1e7), length: num(job.length, 0.04, 600), width: num(job.width, 2, 16384), height: num(job.height, 2, 16384), at: num(job.at, 0, 600) } }
}
ipcMain.handle('track-object', async (e, job) => {
  const { num, base } = stretchOf(job)
  return tracker(e, { ...base, box: [0, 1, 2, 3].map((i) => num(job.box?.[i], 0, 1)), scale: !!job.scale, planar: !!job.planar })
})
ipcMain.handle('eye-contact', async (e, job) => {
  const { num, base } = stretchOf(job)
  const eyes = [0, 1].map((i) => [num(job.eyes?.[i]?.[0], 0, 1), num(job.eyes?.[i]?.[1], 0, 1)])
  const task = { ...base, eyes, fps: num(job.fps, 1, 120), strength: num(job.strength, 0, 1) }
  const stat = fs.statSync(job.file)
  const out = data('processed', `${crypto.createHash('sha1').update(`${JSON.stringify({ ...task, ffmpeg: 0 })}|${stat.size}|${stat.mtimeMs}`).digest('hex')}.mp4`)
  if (!fs.existsSync(out)) {
    fs.mkdirSync(data('processed'), { recursive: true })
    await tracker(e, { ...task, out })
  }
  return out
})

ipcMain.handle('choose-folder', async (e) => (await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: 'Where should the videos be saved?', buttonLabel: 'Save here', properties: ['openDirectory', 'createDirectory'] })).filePaths[0] ?? '')
ipcMain.handle('reveal', (e, file) => {
  // A packaged host (Windows Store apps) keeps AppData in a private copy that Explorer only finds by its real path.
  try { shell.showItemInFolder(fs.realpathSync.native(file)) } catch { dialog.showErrorBox('File not found', `This file is no longer there:\n${file}`) }
})

// Speech to text runs in its own process so the window never freezes.
const MODELS = [
  ['tiny', 40], ['tiny.en', 40], ['base', 80], ['base.en', 80], ['small', 250], ['small.en', 250], ['medium.en', 990], ['medium', 990], ['large-v3-turbo', 760], ['medium-hq', 1900], ['large-v3-turbo-hq', 3000],
].map(([name, mb]) => ({ name, mb }))
const known = (name) => {
  if (!MODELS.some((m) => m.name === name)) throw new Error('Unknown model.')
  return name
}
const marker = (name) => data('models', `${name}.ready`)
let worker = null
let jobs = new Map()
function ask(message, onProgress) {
  if (!worker) {
    worker = utilityProcess.fork(path.join(__dirname, 'whisper.cjs'), [data('models')])
    worker.on('message', (m) => {
      const job = jobs.get(m.id)
      if (!job) return
      if (m.progress !== undefined) return job.onProgress?.(m.progress)
      jobs.delete(m.id)
      m.error ? job.reject(new Error(m.error)) : job.resolve(m.result)
    })
    worker.on('exit', () => {
      for (const job of jobs.values()) job.reject(new Error('The speech engine stopped. The model may be too large for this PC.'))
      jobs = new Map()
      worker = null
    })
  }
  const id = crypto.randomUUID()
  return new Promise((resolve, reject) => {
    jobs.set(id, { resolve, reject, onProgress })
    worker.postMessage({ ...message, id })
  })
}

ipcMain.handle('models', () => MODELS.map((m) => ({ ...m, ready: fs.existsSync(marker(m.name)) })))
ipcMain.handle('download-model', async (e, name) => {
  await ask({ type: 'download', model: known(name) }, (p) => e.sender.send('model-progress', name, p))
  fs.writeFileSync(marker(name), '')
})
ipcMain.handle('delete-model', (_e, name) => {
  fs.rmSync(marker(known(name)), { force: true })
  const base = name.replace(/-hq$/, '')
  const folder = data('models', 'onnx-community', `whisper-${base}_timestamped`)
  // The -hq model shares its folder with the small one: keep it while the other is there, less this one's own encoder.
  const other = name === base ? `${base}-hq` : base
  if (!fs.existsSync(marker(other))) return fs.rmSync(folder, { recursive: true, force: true })
  const own = name !== base ? ['encoder_model.onnx', 'encoder_model.onnx_data'] : base === 'medium' ? ['encoder_model_quantized.onnx'] : ['encoder_model_q4.onnx', 'decoder_model_merged_q4.onnx']
  for (const file of own) fs.rmSync(path.join(folder, 'onnx', file), { force: true })
})
ipcMain.handle('transcribe', (e, file, translate, engine) => hear(file, translate, (done) => { if (!e.sender.isDestroyed()) e.sender.send('transcribe-progress', file, done) }, settings.model, settings.language, engine || settings.engine))
const ENGINES = ['local', 'deepgram', 'ai33']
async function hear(file, translate, progress = () => {}, model = settings.model, spoken = settings.language, engine = settings.engine) {
  if (engine && !ENGINES.includes(engine)) throw new Error('engine must be local, deepgram or ai33')
  // Deepgram and AI33 hear the sound on their servers; translating is done only on this computer.
  if ((engine === 'deepgram' || engine === 'ai33') && !translate) {
    const sound = path.join(os.tmpdir(), `vid-editor-${crypto.randomUUID()}.mp3`)
    try {
      await new Promise((resolve, reject) => {
        execFile(ffmpeg, ['-v', 'error', '-y', '-i', file, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '64k', sound], (err) => (err ? reject(new Error('Could not read the sound.')) : resolve()))
      })
      progress(0.3)
      return await (engine === 'deepgram' ? cloud.deepgram(secret('deepgram'), sound, spoken) : cloud.ai33Words(secret('ai33'), sound, spoken))
    } finally {
      fs.rmSync(sound, { force: true })
    }
  }
  if (!model || !fs.existsSync(marker(known(model)))) throw new Error('NO_MODEL')
  const pcm = path.join(os.tmpdir(), `vid-editor-${crypto.randomUUID()}.pcm`)
  try {
    await new Promise((resolve, reject) => {
      execFile(ffmpeg, ['-v', 'error', '-y', '-i', file, '-vn', '-ac', '1', '-ar', '16000', '-f', 'f32le', pcm], (err) => (err ? reject(new Error('Could not read the sound.')) : resolve()))
    })
    const language = model.endsWith('.en') ? undefined : spoken
    return await ask({ type: 'transcribe', model, pcm, language, translate: !!translate }, progress)
  } finally {
    fs.rmSync(pcm, { force: true })
  }
}

// Voice typing: what was said into the chat box, as text. Hindi needs a model that knows more than English.
ipcMain.handle('dictate', async (_e, bytes) => {
  const model = ['large-v3-turbo-hq', 'large-v3-turbo', 'medium-hq', 'medium', 'small', 'base', 'tiny'].find((n) => fs.existsSync(marker(n)))
  if (!model && (settings.engine ?? 'local') === 'local') throw new Error('NO_MODEL')
  const file = path.join(os.tmpdir(), `vid-editor-${crypto.randomUUID()}.webm`)
  fs.writeFileSync(file, Buffer.from(bytes))
  try {
    return (await hear(file, false, undefined, model, 'auto')).map((w) => w.text).join(' ')
  } finally {
    fs.rmSync(file, { force: true })
  }
})

// Background removal. One job at a time; cancelling stops its process.
let cutter = null
ipcMain.handle('cutout-ready', () => fs.existsSync(marker('modnet')))
ipcMain.handle('cutout-cancel', () => cutter?.kill())
ipcMain.handle('cutout', async (e, job, download) => {
  if (cutter) throw new Error('Another background removal is running.')
  if (!download && !fs.existsSync(marker('modnet'))) throw new Error('NO_MODEL')
  const num = (v, min, max) => {
    if (!Number.isFinite(v)) throw new Error('Bad clip.')
    return Math.max(min, Math.min(max, v))
  }
  if (typeof job?.path !== 'string' || !fs.existsSync(job.path)) throw new Error('File not found.')
  // Keep the source size, up to 1920 on the long side.
  const fit = Math.min(1, 1920 / Math.max(num(job.width, 2, 16384), num(job.height, 2, 16384)))
  const even = (v) => Math.max(2, Math.round((v * fit) / 2) * 2)
  fs.mkdirSync(ownDir('cutouts'), { recursive: true })
  const out = path.join(ownDir('cutouts'), `${crypto.randomUUID()}.${job.image ? 'png' : 'webm'}`)
  cutter = utilityProcess.fork(path.join(__dirname, 'cutout.cjs'), [data('models')])
  const child = cutter
  try {
    await new Promise((resolve, reject) => {
      child.on('message', (m) => {
        if (m.progress !== undefined) return e.sender.send('cutout-progress', m.progress)
        m.error ? reject(new Error(m.error)) : resolve()
      })
      child.on('exit', () => reject(new Error('CANCELLED')))
      child.postMessage({
        ffmpeg, file: job.path, start: num(job.start, 0, 1e7), length: num(job.length, 0.04, 1e7), width: even(job.width), height: even(job.height),
        fps: num(job.fps, 1, 120), image: !!job.image, out, download: !!download,
      })
    })
  } finally {
    cutter = null
    child.kill()
    for (const ext of ['png', 'webm']) fs.rmSync(`${out}.part.${ext}`, { force: true })
  }
  fs.writeFileSync(marker('modnet'), '')
  return probe(out)
})

let window_ = null
let server = null
const waiting = new Map()
const callEditor = (name, args) =>
  new Promise((resolve, reject) => {
    if (!window_ || window_.isDestroyed()) return reject(new Error('The editor window is closed.'))
    const id = crypto.randomUUID()
    waiting.set(id, { resolve, reject })
    window_.webContents.send('mcp-call', id, name, args)
  })
ipcMain.on('mcp-reply', (_e, id, ok, value) => {
  const job = waiting.get(id)
  waiting.delete(id)
  ok ? job?.resolve(value) : job?.reject(new Error(value))
})

// The user's keys: typed in Settings (kept encrypted when the system can).
const secret = (name) => {
  if (!settings[name]) return ''
  try {
    return settings[name].startsWith('plain:') ? settings[name].slice(6) : safeStorage.decryptString(Buffer.from(settings[name], 'base64'))
  } catch { return '' }
}
const elevenKey = () => secret('eleven') || process.env.ELEVENLABS_API_KEY || ''

// What costs the user's credits is asked about first, unless they allowed that kind in the agent menu.
let allowed = [] // of the request that is running; 'all' or kinds
async function permit(name, args) {
  const [kind, cost] = cloud.MAKE[name]
  if (allowed === 'all' || allowed.includes(kind)) return
  const what = String(args.prompt ?? args.text ?? args.lyrics ?? args.tags ?? path.basename(String(args.file ?? ''))).slice(0, 200)
  const { response } = await dialog.showMessageBox(window_, { type: 'question', buttons: ['Allow', 'Do not allow'], defaultId: 1, cancelId: 1, message: `The AI wants to use your AI33 Pro credits: ${name.replace(/_/g, ' ')}`, detail: `Cost: ${cost}.\n\n${what}` })
  if (response !== 0) throw new Error('The user did not allow this.')
}
// Makes a voice, sound, song or picture: with AI33 when its key is there, else ElevenLabs for voice and sound effects.
async function create(name, args) {
  const key = secret('ai33')
  if (!key && elevenKey() && (name === 'voiceover' || name === 'sound_effect')) {
    const voiceId = args.voiceId?.replace(/^elevenlabs_/, '')
    return [await eleven[name === 'voiceover' ? 'voiceover' : 'soundEffect'](elevenKey(), ownDir('generated'), { ...args, ...(voiceId && { voiceId }) })]
  }
  return cloud.make(name, key, ownDir('generated'), args)
}
ipcMain.handle('generate', async (_e, name, args) => {
  if (!Object.hasOwn(cloud.MAKE, name)) throw new Error('Unknown kind.')
  return create(name, args)
})
ipcMain.handle('credits', () => cloud.credits(secret('ai33')))

// Tools answered here; everything else is answered by the editor window.
const found = new Map() // search results of this run, so only those can be downloaded
const searchStock = async ({ category, query }) => {
  if (!['music', 'sfx', 'images', 'videos', 'gifs', 'stickers'].includes(category)) throw new Error('category must be music, sfx, images, videos, gifs or stickers')
  const list = category === 'music' || category === 'sfx' ? await searchAudio(String(query), category) : await searchMedia(category, String(query), 1)
  return list.slice(0, 15).map((item) => {
    found.set(String(item.id), item)
    return { id: String(item.id), title: item.title, creator: item.creator, seconds: item.seconds, license: item.license, credit: item.credit }
  })
}
const addStock = async ({ id, start, duration, volume, fill }) => {
  const item = found.get(String(id))
  if (!item) throw new Error('Search first with search_stock.')
  return { ...(await made(await stockAdd(item), { start, duration, volume, fill })), license: item.license, credit: item.credit }
}
const made = async (file, at) => ({ file, ...(await callEditor('import_media', { paths: [file], ...at })) })
const viewFrame = async (args) => {
  const { rect } = await callEditor('view_frame', args)
  const zoom = window_.webContents.getZoomFactor()
  const shot = await window_.webContents.capturePage(Object.fromEntries(Object.entries(rect).map(([k, v]) => [k, Math.round(v * zoom)])))
  return { image: (shot.getSize().height > 900 ? shot.resize({ height: 900 }) : shot).toJPEG(80).toString('base64') }
}
const HERE = {
  view_frame: viewFrame,
  list_templates: ({ query = '' } = {}) => TEMPLATES().filter((t) => `${t.name} ${t.category} ${t.about}`.toLowerCase().includes(String(query).toLowerCase())).slice(0, 40).map((t) => ({ id: t.id, name: t.name, category: t.category, width: t.width, height: t.height, seconds: t.frames / t.fps, props: t.props })),
  search_stock: searchStock,
  add_stock: addStock,
  download_video: async (args) => made(await downloadVideo(args)),
  list_voices: (args) => (secret('ai33') ? cloud.voices(secret('ai33'), args) : eleven.voices(elevenKey())),
  ai_credits: async () => ({ credits: await cloud.credits(secret('ai33')) }),
}
// In the editor what is made goes on the timeline; in the studio the AI gets the files.
for (const name of Object.keys(cloud.MAKE)) HERE[name] = async (args) => {
  await permit(name, args)
  const files = await create(name, args)
  return { files, ...(await callEditor('import_media', { paths: files })) }
}
const answerTool = async (name, args) => (Object.hasOwn(HERE, name) ? HERE[name](args ?? {}) : callEditor(name, args))

// An HTML composition (one with a paused GSAP timeline) drawn into video, frame by frame.
async function renderHtml(dir, args) {
  const file = library.within(dir, String(args.file))
  const transparent = args.transparent !== false
  const out = library.within(dir, String(args.out))
  if (!/\.html?$/i.test(file) || !fs.existsSync(file)) throw new Error('file must be an .html file in your work folder.')
  if (!out.toLowerCase().endsWith(transparent ? '.webm' : '.mp4')) throw new Error('out must end in .webm when transparent, else .mp4')
  const size = (v, or) => Math.max(64, Math.min(2160, Math.round(Number(v) || or) & ~1))
  const [width, height, fps] = [size(args.width, 1080), size(args.height, 1920), Math.max(10, Math.min(60, Math.round(Number(args.fps) || 30)))]
  const seconds = Math.max(0.1, Math.min(60, Number(args.seconds) || 5))
  // No network: the page is code the AI wrote, and everything it shows is in the folder.
  session.fromPartition('recut-render').webRequest.onBeforeRequest((d, done) => done({ cancel: !/^(file|data|blob|devtools):/.test(d.url) }))
  fs.rmSync(out, { force: true })
  await renderTemplate({ ffmpeg, width, height, fps, frames: Math.round(seconds * fps), out, alpha: transparent, partition: 'recut-render',
    open: async (win) => {
      await win.loadFile(file, { hash: 'play=0' })
      if (transparent) await win.webContents.insertCSS('html, body, [data-composition-id], #lv-stage { background: transparent !important } [data-speaker] { visibility: hidden !important }', { cssOrigin: 'user' })
      const ready = await win.webContents.executeJavaScript(`(async () => { for (let i = 0; i < 100; i++) { if (window.hfp || Object.keys(window.__timelines || {}).length) { await document.fonts.ready; return true } await new Promise((r) => setTimeout(r, 100)) } return false })()`)
      if (!ready) throw new Error('The page set no window.__timelines.')
    },
    frame: (n) => `(async () => { const t = ${n / fps}; if (window.hfp) window.hfp.seek(t); else for (const tl of Object.values(window.__timelines)) { tl.pause(); tl.seek(t, false) } await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))) })()`,
  })
  return { file: out, seconds, width, height }
}
ipcMain.handle('project-folder', async (e, name) => {
  const start = settings.projectsDir && fs.existsSync(settings.projectsDir) ? settings.projectsDir : path.join(app.getPath('documents'), 'Recut')
  fs.mkdirSync(start, { recursive: true })
  const { filePaths } = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: 'Where should this project\'s files be kept?', buttonLabel: 'Create project here', defaultPath: start, properties: ['openDirectory', 'createDirectory'] })
  if (!filePaths[0]) return ''
  const clean = String(name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/[. ]+$/, '').trim().slice(0, 60) || 'Project'
  let dir = path.join(filePaths[0], clean)
  for (let n = 2; fs.existsSync(dir); n++) dir = path.join(filePaths[0], `${clean} ${n}`)
  fs.mkdirSync(dir, { recursive: true })
  settings.projectsDir = filePaths[0]
  settings.projectDirs = [...(settings.projectDirs ?? []), dir]
  saveSettings()
  return dir
})
// Only a folder chosen above is written to: a project file from elsewhere cannot name its own.
ipcMain.handle('project-open', (_e, dir) => { projectDir = settings.projectDirs?.includes(dir) ? dir : '' })
ipcMain.handle('library', () => library.list())
ipcMain.handle('library-add', async (e) => {
  const { filePaths } = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Animation pages', extensions: ['html', 'htm'] }] })
  if (filePaths.length) library.add(filePaths)
  return library.list()
})
const downloadVideo = (args) => link.download(args ?? {}, projectDir && fs.existsSync(projectDir) ? path.join(projectDir, 'downloads') : path.join(app.getPath('downloads'), 'Recut Downloads'), ffmpeg, data('bin', process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp'))
// What the person asked for by hand goes into their media.
const intoMedia = (e, files) => { for (const file of files) if (!e.sender.isDestroyed()) e.sender.send('made-file', file); return files }
ipcMain.handle('fetch-link', async (e, args) => intoMedia(e, [await downloadVideo(args)]))
ipcMain.handle('trash', (_e, file) => (path.isAbsolute(String(file)) && fs.existsSync(file) && fs.statSync(file).isFile() ? shell.trashItem(path.resolve(file)) : undefined))

// What the studio's AI may ask of the app.
const studioTool = async (name, args = {}) => {
  if (name === 'search_stock') return searchStock(args)
  if (name === 'add_stock') return addStock(args)
  if (name === 'download_video') return { file: await downloadVideo(args) }
  if (name === 'list_voices' || name === 'ai_credits') return HERE[name](args)
  if (Object.hasOwn(cloud.MAKE, name)) {
    await permit(name, args)
    return { files: await create(name, args) }
  }
  if (name === 'save_style') return styles.save(data('styles'), args)
  if (name === 'download_stock') {
    const item = found.get(String(args.id))
    if (!item) throw new Error('Search first with search_stock.')
    return { file: await stockAdd(item), license: item.license, credit: item.credit }
  }
  if (name === 'transcribe_file') {
    // The chosen speech model, or any that is already downloaded.
    const model = [settings.model, ...MODELS.map((m) => m.name)].find((n) => n && fs.existsSync(marker(n)))
    try { return await hear(String(args.file), false, undefined, model, settings.language, args.engine || settings.engine) } catch (e) { throw e.message === 'NO_MODEL' ? new Error('No speech model yet: ask the user to transcribe any clip once in the editor.') : e }
  }
  if (name === 'deliver') {
    const folder = path.join(ownDir('generated'), String(Date.now())) // one folder a delivery, so files keep readable names
    fs.mkdirSync(folder, { recursive: true })
    const title = String(args.name || 'AI edit').replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 40) || 'AI edit'
    // Copied out of the work folder, which the next request may change.
    const keep = (file, types, as) => {
      if (!types.test(String(file)) || !fs.existsSync(String(file))) throw new Error(`Not a finished file: ${file}`)
      const copy = path.join(folder, as ?? path.basename(String(file)))
      fs.copyFileSync(String(file), copy)
      return copy
    }
    const sounds = (Array.isArray(args.sounds) ? args.sounds : []).map((s) => ({ ...s, file: keep(s?.file, /\.(mp3|wav|ogg|m4a|flac|aac)$/i) }))
    const overlays = (Array.isArray(args.overlays) ? args.overlays : []).map((o) => ({ ...o, file: keep(o?.file, /\.(png|jpe?g|webp|gif|mp4|mov|webm)$/i) }))
    return callEditor('deliver_timeline', { ...args, name: title, file: keep(args.file, /\.mp4$/i, `${title}.mp4`), sounds, overlays })
  }
  return callEditor(name, args) // list_caption_styles and burn_captions are drawn by the window
}

// Asked once for each start of the app.
let newer
ipcMain.handle('update-check', () => (newer ??= update.check(process.env.RECUT_UPDATE_URL || require('../package.json').updates, app.getVersion())))
ipcMain.handle('update-open', (_e, url) => (/^https:\/\//.test(url) ? shell.openExternal(url) : undefined))


// Added to a request that teaches the AI a new style.
const LEARN = 'This request is to learn an editing style from the reference video given, not to edit it: deliver nothing. Study it deeply with ffmpeg: size, frame rate and length; every cut and shot length; contact sheets sampled densely (every 0.25 s or closer around cuts and animations) that you look at; framing, zooms and camera moves; transitions; caption font, size, colour, position, words per line and animation (name the closest list_caption_styles look, and say what differs); titles, graphics and their motion; colour grade; music, sound effects, silences and pacing (transcribe_file for the speech). Write a recipe detailed enough that someone who never saw the reference can recreate it on different footage: a second-by-second breakdown of every scene with exact timings, positions, sizes, colours, fonts and easing; every overlay, logo, picture and motion graphic and what in the speech triggers it; the sound design; and working scripts you wrote for its motion, tested by rendering a few frames and comparing them with the reference. Extract every frame at full rate around cuts and animations, use scene detection, and search the web to identify fonts and techniques. Also list the files to ask the user for. Call save_style with a short name, the recipe, and up to 20 telling reference frames and those scripts as files. Then tell the user briefly what the style is, what you could not copy, and ask them for their footage and assets.'

// The chat panel. Each question gets its own private MCP server, open only while Claude answers.
let asking = null
const installing = new Map()
ipcMain.handle('tools', () => tools.list(data('bin')))
ipcMain.handle('install-tool', (e, id) => {
  if (!installing.has(id)) installing.set(id, tools.install(id, data('bin'), (line) => { if (!e.sender.isDestroyed()) e.sender.send('tool-progress', id, line) }).finally(() => installing.delete(id)))
  return installing.get(id)
})
ipcMain.handle('ollama-pull', (e, name) => tools.pull(String(name), (line) => { if (!e.sender.isDestroyed()) e.sender.send('tool-progress', 'ollama-pull', line) }))
ipcMain.handle('agent-list', () => listAgents({ openrouter: !!secret('openrouter') }))
ipcMain.handle('agent-login', (_e, id) => signIn(id))
const shownStyles = () => styles.list(data('styles')).map((s) => ({ ...s, cover: s.cover && pathToFileURL(s.cover).href }))
ipcMain.handle('styles', shownStyles)
ipcMain.handle('style-open', (_e, id) => {
  const style = styles.open(data('styles'), id)
  return { ...style, files: style.files.map((f) => ({ path: f, name: path.basename(f), url: pathToFileURL(f).href })) }
})
ipcMain.handle('style-export', async (_e, id) => {
  const { name } = styles.open(data('styles'), id)
  const { filePath } = await dialog.showSaveDialog(window_, { defaultPath: `${name.replace(/[^\p{L}\p{N} _-]/gu, '') || 'style'}.recutstyle`, filters: [{ name: 'Recut style', extensions: ['recutstyle'] }] })
  if (!filePath) return ''
  await styles.pack(data('styles'), id, filePath)
  return filePath
})
ipcMain.handle('style-import', async () => {
  const { filePaths } = await dialog.showOpenDialog(window_, { properties: ['openFile'], filters: [{ name: 'Recut style', extensions: ['recutstyle'] }] })
  return filePaths[0] ? styles.unpack(data('styles'), filePaths[0]) : null
})
ipcMain.handle('style-remove', (_e, id) => { styles.remove(data('styles'), id); return shownStyles() })
ipcMain.handle('agent-stop', () => asking?.stop?.())
ipcMain.handle('agent-ask', async (e, { agent, prompt, model, effort, fast, image, session, solo, files, style, learn, allow } = {}) => {
  if (asking) throw new Error('Still working on the last request.')
  const exe = findAgent(agent)
  if (!exe) throw new Error('This AI tool is not installed. Install Antigravity, Claude Code, Codex or Ollama, then pick it under the chat box.')
  if (typeof prompt !== 'string' || !prompt.trim()) throw new Error('Nothing to ask.')
  // These go on a command line: plain words only.
  if ([model, effort].some((v) => v && !/^[a-z0-9][a-z0-9._:\/-]{0,80}$/i.test(v))) throw new Error('Unknown model or effort.')
  if (session && !/^([0-9a-f-]{36}|ses_[a-z0-9]{10,60})$/i.test(session)) throw new Error('Bad session.')
  if (!solo && agent === 'cline') throw new Error('Cline cannot be held to the editor\'s tools only, so it works on the studio screen.')
  if (agent === 'openrouter' && !secret('openrouter')) throw new Error('Add your OpenRouter key in the agent menu first.')
  let studio
  let reference = ''
  let dir = data('agent')
  if (solo) {
    if (agent === 'ollama') throw new Error('Editing runs code, which Ollama cannot do. Pick another agent in the menu below.')
    // Codex's Windows sandbox refuses to run anything in a work folder outside the temp folder.
    dir = process.platform === 'win32' && agent === 'codex' ? path.join(require('node:os').tmpdir(), 'recut-studio') : data('studio', 'work')
    fs.mkdirSync(dir, { recursive: true })
    // The AI works on copies, so the user's own files are never touched.
    const given = (Array.isArray(files) ? files : []).filter((f) => typeof f === 'string' && fs.existsSync(f)).map((f) => {
      const copy = path.join(dir, `${Date.now()}-${path.basename(f).replace(/[^\w.-]+/g, '_')}`)
      fs.copyFileSync(f, copy)
      if (learn === true && !reference && /\.(mp4|mov|webm|mkv|avi|m4v)$/i.test(f)) reference = copy
      return `${copy} (the user calls it "${path.basename(f)}")`
    })
    if (given.length) prompt = `${prompt}\n\nThe user's files:\n${given.join('\n')}`
    if (learn === true) prompt = `${prompt}\n\n${LEARN}`
    else if (style) prompt = `${prompt}\n\nMake this edit in the user's saved style. First read ${path.join(styles.copy(data('styles'), style, dir), 'STYLE.md')}, then study the reference frames, sheets, video and scripts beside it (frames/ too). Recreate every part of the style, not only the cuts: layout, captions, motion graphics, zooms, colour, sound. Compare frames of your render with the reference and improve until they match. If the recipe is thin but the folder has the reference video, study that yourself. If the folder has neither frames nor video, tell the user the style is incomplete and should be learned again with /recreate, and still make the best full edit you can. If no footage was given, ask for the files it needs instead of editing.`
    prompt = `${prompt}\n\n${library.prepare(dir)}`
    studio = { env: { FFMPEG: ffmpeg } }
  }
  const known_ = new Set(styles.list(data('styles')).map((s) => s.id))
  asking = {}
  allowed = allow === 'all' ? 'all' : Array.isArray(allow) ? allow.map(String) : []
  const token = crypto.randomBytes(24).toString('hex')
  // The plan the AI shows is drawn in the chat.
  const inStudio = async (name, args = {}) => {
    if (name === 'render_html') return renderHtml(dir, args)
    if (name !== 'show_steps') return studioTool(name, args)
    const steps = (Array.isArray(args.steps) ? args.steps : []).slice(0, 8).map((s) => String(s).slice(0, 80))
    if (!e.sender.isDestroyed()) e.sender.send('agent-event', { type: 'plan', steps, current: Math.max(0, Math.round(Number(args.current) || 0)) })
    return { ok: true }
  }
  const own = solo ? serveMcp(0, token, inStudio, STUDIO_TOOLS) : serveMcp(0, token, answerTool)
  try {
    await new Promise((resolve, reject) => own.once('listening', resolve).once('error', reject))
    const send = (event) => { if (!e.sender.isDestroyed()) e.sender.send('agent-event', event) }
    asking = agent === 'ollama' ? askOllama({ prompt, model, session, tools: TOOLS, call: answerTool }, send) : askAgent({ exe, agent, prompt, model, effort, fast: fast === true, image: image === true, session, token, url: `http://127.0.0.1:${own.address().port}/mcp`, dir, studio, solo: solo === true, key: agent === 'openrouter' ? secret('openrouter') : undefined },
      send)
    await asking.done
    for (const s of styles.list(data('styles'))) {
      if (known_.has(s.id)) continue
      if (reference) {
        send({ type: 'tool', name: 'saving frames' })
        await styles.addReference(data('styles'), s.id, reference, ffmpeg).catch((err) => send({ type: 'error', message: `The style was saved without its frames: ${err.message}` }))
      }
      send({ type: 'style', id: s.id, name: s.name })
    }
  } finally {
    asking = null
    allowed = []
    own.close()
    own.closeAllConnections()
  }
})
app.on('before-quit', () => asking?.stop?.())

const PORT = 47823
function setMcp(on) {
  server?.close()
  server = null
  settings.mcp = on
  if (!on) return
  settings.token ||= crypto.randomBytes(24).toString('hex')
  server = serveMcp(PORT, settings.token, answerTool)
  server.on('error', (e) => window_?.webContents.send('mcp-error', e.message))
}
const publicSettings = () => ({
  model: settings.model, language: settings.language, mcp: settings.mcp, engine: settings.engine ?? 'local', eleven: !!elevenKey(), openrouter: !!secret('openrouter'), ai33: !!secret('ai33'), deepgram: !!secret('deepgram'),
  command: settings.mcp ? `claude mcp add --transport http recut http://127.0.0.1:${PORT}/mcp --header "Authorization: Bearer ${settings.token}"` : '',
  json: settings.mcp ? JSON.stringify({ mcpServers: { 'recut': { type: 'http', url: `http://127.0.0.1:${PORT}/mcp`, headers: { Authorization: `Bearer ${settings.token}` } } } }, null, 2) : '',
})
ipcMain.handle('settings', () => publicSettings())
ipcMain.handle('set-settings', (_e, change) => {
  if ('model' in change) settings.model = known(change.model)
  if ('language' in change) settings.language = String(change.language)
  if ('mcp' in change) setMcp(!!change.mcp)
  if ('engine' in change) {
    if (!ENGINES.includes(change.engine)) throw new Error('Unknown engine.')
    settings.engine = change.engine
  }
  for (const name of ['eleven', 'openrouter', 'ai33', 'deepgram']) {
    if (!(`${name}Key` in change)) continue
    const key = String(change[`${name}Key`]).trim()
    if (key && !/^[\w.-]{10,300}$/.test(key)) throw new Error('That does not look like an API key.')
    if (key && name === 'openrouter' && !key.startsWith('sk-or-')) throw new Error('That does not look like an OpenRouter key (they start with sk-or-).')
    settings[name] = !key ? '' : safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(key).toString('base64') : `plain:${key}`
  }
  saveSettings()
  return publicSettings()
})
ipcMain.handle('copy', (_e, text) => clipboard.writeText(String(text)))

// The export the person can watch, so that it can be stopped.
let exporting = null
ipcMain.handle('export-cancel', () => { if (exporting) { exporting.stopped = true; exporting.child?.kill() } })

// Captions saved next to the video just exported, under the same name; an existing file is kept.
ipcMain.handle('write-beside', (_e, video, ext, text) => {
  if (!['srt', 'vtt', 'txt'].includes(ext) || !fs.existsSync(video)) return null
  const base = video.slice(0, -path.extname(video).length)
  let out = `${base}.${ext}`
  for (let i = 2; fs.existsSync(out); i++) out = `${base} (${i}).${ext}`
  fs.writeFileSync(out, String(text))
  return out
})

ipcMain.handle('export', async (e, project, target) => {
  const win = BrowserWindow.fromWebContents(e.sender)
  let r = { filePath: target, canceled: false }
  if (target) {
    // Asked for by a tool, with nobody at a dialog: never replace an existing file.
    if (!path.isAbsolute(target) || !['.mp4', '.mov'].includes(path.extname(target).toLowerCase())) throw new Error('Give a full path ending in .mp4')
    if (fs.existsSync(target)) throw new Error('That file already exists. Choose a new name.')
  } else {
    const ext = project.format === 'mov' ? 'mov' : 'mp4'
    r = await dialog.showSaveDialog(win, { defaultPath: `export.${ext}`, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] })
  }
  if (r.canceled) return null
  const sources = [...project.video, ...project.audio].filter((c) => c.path)
  const missing = sources.find((c) => !fs.existsSync(c.path))
  if (missing) throw new Error(`File not found: ${missing.path}`)
  if (sources.some((c) => path.resolve(c.path).toLowerCase() === path.resolve(r.filePath).toLowerCase()))
    throw new Error('Choose a different name: that file is used in this project.')

  const run = (exporting = {})
  try {
    await encode(project, path.resolve(r.filePath), `vid-editor-${process.pid}`, (done) => e.sender.send('progress', done), run)
  } catch (error) {
    if (!run.stopped) throw error
    fs.rmSync(r.filePath, { force: true })
    throw new Error('Export cancelled.')
  } finally {
    exporting = null
  }
  return r.filePath
})

// The graphics card's encoder for H.264 or HEVC when this computer has one that works; '' otherwise.
const cards = {}
const cardEncoder = (codec) => (cards[codec] ??= new Promise((resolve) => {
  const name = `${codec}_${process.platform === 'darwin' ? 'videotoolbox' : 'nvenc'}`
  execFile(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'color=s=1080x1920:d=0.1', '-pix_fmt', 'yuv420p', '-c:v', name, '-f', 'null', '-'], (error) => resolve(error ? '' : name))
}))

async function encode(project, out, prefix, onProgress, run) {
  const filterFile = path.join(os.tmpdir(), `${prefix}.txt`)
  const { filter, args, files } = buildExport(project, out, filterFile, prefix)
  if (!project.alpha) {
    const codec = project.codec === 'hevc' ? 'hevc' : 'h264'
    const chosen = encoderArgs({ ...project, codec }, await cardEncoder(codec))
    args.splice(args.indexOf('libx264') - 1, 6, ...chosen.video) // replaces -c:v libx264 -preset veryfast -crf 20
    args.splice(args.lastIndexOf('-c:a'), 2, ...chosen.audio)
  }
  // Windows takes about 32k characters of command line; say so instead of failing with ENAMETOOLONG.
  if (args.join(' ').length > 30000) throw new Error('This timeline has too many clips to export in one go (limit about 200). Export it in shorter pieces for now.')
  fs.writeFileSync(filterFile, filter)
  for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(os.tmpdir(), name), body)
  const total = project.duration
  try {
    await new Promise((resolve, reject) => {
      // The caption filter is given a bare file name, which avoids escaping a Windows path.
      if (run?.stopped) return reject(new Error('Export cancelled.'))
      const child = spawn(ffmpeg, args, { cwd: os.tmpdir() })
      if (run) run.child = child
      let log = ''
      child.stderr.on('data', (d) => {
        log = (log + d).slice(-2000)
        const m = /time=(\d+):(\d+):([\d.]+)/.exec(d)
        if (m) onProgress?.(Math.min(1, (m[1] * 3600 + m[2] * 60 + +m[3]) / total))
      })
      child.on('error', reject)
      child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(log.trim().split('\n').slice(-3).join('\n')))))
    })
  } finally {
    fs.rmSync(filterFile, { force: true })
    for (const name of Object.keys(files)) fs.rmSync(path.join(os.tmpdir(), name), { force: true })
  }
}

// A nest: the chosen clips as one see-through video, kept with the app's data.
ipcMain.handle('nest', async (e, plan) => {
  const stamps = [...plan.video, ...plan.audio].filter((c) => c.path).map((c) => { const s = fs.statSync(c.path); return `${s.size}|${s.mtimeMs}` })
  const name = crypto.createHash('sha1').update(`${JSON.stringify(plan)}|${stamps}`).digest('hex')
  const out = data('nests', `${name}.webm`)
  if (!fs.existsSync(out)) {
    fs.mkdirSync(data('nests'), { recursive: true })
    const part = data('nests', `${name}.part.webm`)
    try {
      await encode({ ...plan, alpha: true }, part, `vid-editor-n${process.pid}`, (done) => !e.sender.isDestroyed() && e.sender.send('progress', done))
      fs.renameSync(part, out)
    } finally { fs.rmSync(part, { force: true }) }
  }
  return out
})

// What is under an adjustment layer, as one video, for its effect to be rendered onto.
let layers = 0
ipcMain.handle('composite', async (_e, plan) => {
  const stamps = [...plan.video, ...plan.audio].filter((c) => c.path).map((c) => { const s = fs.statSync(c.path); return `${s.size}|${s.mtimeMs}` })
  const name = crypto.createHash('sha1').update(`${JSON.stringify(plan)}|${stamps}`).digest('hex')
  fs.mkdirSync(data('layers'), { recursive: true })
  const out = data('layers', `${name}.mp4`)
  if (!fs.existsSync(out)) {
    const part = data('layers', `${name}.part.mp4`)
    await encode(plan, part, `vid-editor-layer-${process.pid}-${layers++}`)
    fs.renameSync(part, out)
  }
  return out
})

ipcMain.handle('theme', (e, theme) => {
  const light = theme === 'light'
  nativeTheme.themeSource = light ? 'light' : 'dark'
  if (process.platform === 'win32') BrowserWindow.fromWebContents(e.sender).setTitleBarOverlay({ color: '#00000000', symbolColor: light ? '#222222' : '#e4e4e4' })
})

const RECUT = [{ name: 'Recut project', extensions: ['recut'] }]
ipcMain.handle('recut-save', async (e, file, name, text) => {
  // The project's own file is written again without asking, while its folder is still there.
  let to = typeof file === 'string' && file.endsWith('.recut') && fs.existsSync(path.dirname(file)) ? file : ''
  if (!to) {
    const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), { defaultPath: `${String(name).replace(/[<>:"/\\|?*]/g, '-')}.recut`, filters: RECUT })
    if (r.canceled) return null
    to = r.filePath.endsWith('.recut') ? r.filePath : `${r.filePath}.recut`
  }
  writeRecut(to, text)
  return to
})
ipcMain.handle('recut-open', async (e) => {
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { properties: ['openFile'], filters: RECUT })
  return r.canceled ? null : readRecut(r.filePaths[0])
})
// A window with unsaved work asks before it closes.
const dirty = new Set()
ipcMain.on('unsaved', (e, flag) => dirty[flag ? 'add' : 'delete'](e.sender.id))

// Window commands from the menus.
ipcMain.handle('window', (e, action, arg) => {
  const win = BrowserWindow.fromWebContents(e.sender)
  if (action === 'new') openWindow()
  else if (action === 'close') win.close()
  else if (action === 'destroy') { win.destroy(); return [] }
  else if (action === 'exit') app.quit()
  else if (action === 'fullscreen') win.setFullScreen(!win.isFullScreen())
  else if (action === 'move') {
    const d = screen.getAllDisplays().find((x) => x.id === arg)
    if (d) win.setBounds(d.workArea)
  }
  return screen.getAllDisplays().map((d, i) => ({ id: d.id, name: `Display ${i + 1} (${d.size.width} × ${d.size.height})` }))
})

ipcMain.handle('save-text', async (e, name, text) => {
  const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), { defaultPath: path.basename(String(name)), filters: [{ name: path.extname(String(name)).slice(1).toUpperCase() || 'File', extensions: [path.extname(String(name)).slice(1) || 'json'] }] })
  if (r.canceled) return null
  fs.writeFileSync(r.filePath, String(text))
  return r.filePath
})

// A new file made from part of a file: one still frame, or that stretch played backwards.
ipcMain.handle('derive', async (_e, job) => {
  const { type, file, start, length, video } = job ?? {}
  const at = Math.max(0, Number(start) || 0).toFixed(3)
  const seconds = Math.max(0.04, Number(length) || 0)
  if (type !== 'frame' && type !== 'reverse' && type !== 'ramp') throw new Error('Unknown job.')
  // ffmpeg holds every frame in memory to reverse them.
  if (type === 'reverse' && seconds > 60) throw new Error('Reverse works on clips up to 60 seconds. Cut a shorter piece first.')
  const stat = fs.statSync(file)
  const ext = type === 'frame' ? 'png' : video ? 'mp4' : 'm4a'
  const out = data('processed', crypto.createHash('sha1').update(`${JSON.stringify(job)}|${stat.size}|${stat.mtimeMs}`).digest('hex') + '.' + ext)
  if (!fs.existsSync(out)) {
    fs.mkdirSync(data('processed'), { recursive: true })
    const part = `${out}.part.${ext}`
    const sound = video && /Stream #.*Audio:/.test(String((await run(['-hide_banner', '-i', file])).stderr))
    const fps = type === 'ramp' && video ? Number(/([\d.]+) fps/.exec(String((await run(['-hide_banner', '-i', file])).stderr))?.[1]) || 30 : 0
    const args = type === 'ramp' ? rampArgs(file, at, job.segments, fps, sound || !video)
      : type === 'frame' ? ['-ss', at, '-i', file, '-frames:v', '1', '-update', '1']
      : ['-ss', at, '-t', seconds.toFixed(3), '-i', file, ...(video ? ['-vf', 'reverse', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', ...(sound ? ['-af', 'areverse'] : [])] : ['-vn', '-af', 'areverse'])]
    const { stderr } = await run(['-v', 'error', '-y', ...args, part])
    if (!fs.existsSync(part)) throw new Error(`Could not make the file. ${String(stderr).slice(-200)}`)
    fs.renameSync(part, out)
  }
  return out
})

function openWindow(area) {
  const win = new BrowserWindow({
    width: 1440, height: 880, minWidth: 1000, minHeight: 620,
    title: 'Recut', icon: path.join(__dirname, '../public/icon.png'),
    // Windows: our own bar under the Windows buttons, and glass (acrylic) behind anything see-through.
    ...(process.platform === 'win32'
      ? { titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: '#888888', height: 36 }, backgroundColor: '#00000000', backgroundMaterial: 'acrylic' }
      // Mac: our own bar too, with its three buttons inside it.
      : { backgroundColor: '#0a0a0a', ...(process.platform === 'darwin' && { titleBarStyle: 'hidden', trafficLightPosition: { x: 12, y: 12 } }) }),
    ...(area && { x: area.x, y: area.y, width: Math.min(1440, area.width), height: Math.min(880, area.height) }),
    // Playback is clocked by animation frames, which stop in a covered window.
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), backgroundThrottling: false },
  })
  // Tools act on the window used last.
  window_ = win
  win.on('focus', () => (window_ = win))
  const sender = win.webContents.id
  win.on('close', (e) => {
    if (!dirty.has(sender) || win.webContents.isCrashed()) return
    e.preventDefault()
    win.webContents.send('closing')
  })
  win.on('closed', () => { if (window_ === win) window_ = BrowserWindow.getAllWindows()[0] })
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.loadFile(path.join(__dirname, '../dist/index.html'))
  return win
}

// The Windows installer starts the app this way to fetch the voice model chosen there: a small progress window, then quit.
async function setupModel(name) {
  try {
    known(name)
    const win = new BrowserWindow({ width: 420, height: 130, resizable: false, minimizable: false, title: 'Recut Setup', autoHideMenuBar: true })
    await win.loadURL(`data:text/html,<body style="font:13px Segoe UI;margin:20px">Downloading voice model (${name})...<progress max="100" style="width:100%;margin-top:14px"></progress>`)
    await ask({ type: 'download', model: name }, (p) => { if (!win.isDestroyed()) void win.webContents.executeJavaScript(`document.querySelector('progress').value = ${Number(p) || 0}`) })
    fs.writeFileSync(marker(name), '')
    settings.model = name
    saveSettings()
    app.exit(0)
  } catch (e) {
    console.error(e)
    app.exit(1)
  }
}

app.whenReady().then(() => {
  styles.seed(data('styles'), path.join(__dirname, '..', 'library', 'styles'))
  library.own(data('animations'))
  library.serve()
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null)
  settings = { ...settings, ...readSettings() }
  fs.mkdirSync(data('models'), { recursive: true })
  const wanted = process.argv.find((a) => a.startsWith('--setup-model='))
  if (wanted) return void setupModel(wanted.slice('--setup-model='.length))
  // VID_EDITOR_DISPLAY=2 opens on the other monitor.
  const other = process.env.VID_EDITOR_DISPLAY === '2' && screen.getAllDisplays().find((d) => d.id !== screen.getPrimaryDisplay().id)
  const area = other && other.workArea
  session.defaultSession.setDisplayMediaRequestHandler(async (_request, reply) => {
    const source = (await sources()).find((s) => s.id === chosenScreen)
    chosenScreen = ''
    reply(source ? { video: source } : {})
  })
  const win = openWindow(area)
  if (settings.mcp) win.webContents.once('did-finish-load', () => setMcp(true))
})
app.on('window-all-closed', () => app.quit())
