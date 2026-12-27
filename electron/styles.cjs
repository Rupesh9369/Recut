// Editing styles the AI learned from a reference video: a written recipe and the files it kept, one folder each.
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { execFile } = require('node:child_process')

const ID = /^[a-z0-9-]{1,60}$/

// A style's picture: the frame taken from its reference, else the middle one of the stills it kept.
function cover(dir) {
  const pictures = plain(dir).map((f) => path.basename(f)).filter((f) => /\.(jpe?g|png|webp)$/i.test(f) && !/^sheet/i.test(f))
  const stills = pictures.filter((f) => /\.jpe?g$/i.test(f)).sort()
  const best = pictures.includes('cover.jpg') ? 'cover.jpg' : stills[stills.length >> 1] ?? pictures[0]
  return best ? path.join(dir, best) : ''
}

function list(root) {
  let ids = []
  try { ids = fs.readdirSync(root).filter((d) => ID.test(d)) } catch {}
  return ids.flatMap((id) => {
    try {
      const { name, created } = JSON.parse(fs.readFileSync(path.join(root, id, 'meta.json'), 'utf8'))
      return [{ id, name, created, cover: cover(path.join(root, id)) }]
    } catch { return [] }
  }).sort((a, b) => b.created - a.created)
}

const run = (exe, args) => new Promise((resolve, reject) => execFile(exe, args, { windowsHide: true, maxBuffer: 1 << 24 }, (e, _out, err) => (e ? reject(new Error(String(err).slice(-300) || e.message)) : resolve())))
// Windows ships its own tar; another one on PATH may read "C:" as a host name.
const TAR = process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar'
const plain = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.join(dir, f.name)) } catch { return [] } }
const slug = (root, title) => {
  const base = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'style'
  let id = base
  for (let i = 2; fs.existsSync(path.join(root, id)); i++) id = `${base}-${i}`
  return id
}

// Every frame of the reference, ten a second, on contact sheets the AI can look through, and the video itself.
async function addReference(root, id, video, ffmpeg) {
  if (!ID.test(String(id))) return
  const dir = path.join(root, id)
  fs.mkdirSync(path.join(dir, 'frames'), { recursive: true })
  await run(ffmpeg, ['-v', 'error', '-y', '-t', '180', '-i', video, '-vf', 'fps=10,scale=216:-2,tile=5x5', '-q:v', '5', path.join(dir, 'frames', 'sheet-%03d.jpg')])
  // The liveliest of the first frames. Without it the kept stills serve.
  await run(ffmpeg, ['-v', 'error', '-y', '-ss', '1', '-i', video, '-vf', 'thumbnail=90,scale=360:-2', '-frames:v', '1', path.join(dir, 'cover.jpg')]).catch(() => {})
  const kept = fs.statSync(video).size < 300e6 ? `reference${path.extname(video).toLowerCase()}` : ''
  if (kept) fs.copyFileSync(video, path.join(dir, kept))
  fs.appendFileSync(path.join(dir, 'STYLE.md'), `\n\n## Reference frames\nframes/sheet-NNN.jpg holds the reference at 10 frames a second, 25 to a sheet (2.5 s), left to right then top to bottom: sheet-001 starts at 0.0 s, sheet-002 at 2.5 s, and so on.${kept ? ` ${kept} is the reference video itself, for any frame at full size.` : ''} Look through them before editing.\n`)
}

// One file to hand to someone else.
const pack = (root, id, out) => {
  if (!ID.test(String(id))) throw new Error('That style no longer exists.')
  return run(TAR, ['-czf', out, '-C', path.join(root, id), '.'])
}
async function unpack(root, file) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'recut-style-'))
  try {
    await run(TAR, ['-xzf', file, '-C', tmp])
    // Only ordinary files are taken over; links and other folders in the archive are left behind.
    const top = plain(tmp)
    const named = (n) => top.find((f) => path.basename(f) === n)
    if (!named('meta.json') || !named('STYLE.md')) throw new Error('This is not a Recut style.')
    const title = String(JSON.parse(fs.readFileSync(named('meta.json'), 'utf8')).name ?? '').trim().slice(0, 60)
    if (!title) throw new Error('This is not a Recut style.')
    const id = slug(root, title)
    const dir = path.join(root, id)
    fs.mkdirSync(path.join(dir, 'frames'), { recursive: true })
    for (const f of top) if (!/^(\.env|meta\.json)/i.test(path.basename(f))) fs.copyFileSync(f, path.join(dir, path.basename(f)))
    if (fs.existsSync(path.join(tmp, 'frames')) && fs.lstatSync(path.join(tmp, 'frames')).isDirectory()) for (const f of plain(path.join(tmp, 'frames'))) fs.copyFileSync(f, path.join(dir, 'frames', path.basename(f)))
    fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ name: title, created: Date.now() }))
    return { id, name: title }
  } catch (e) {
    throw e.message === 'This is not a Recut style.' ? e : new Error(`Could not read that style file. ${e.message}`)
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

function save(root, { name, recipe, files } = {}) {
  const title = String(name ?? '').trim().slice(0, 60)
  if (!title || !String(recipe ?? '').trim()) throw new Error('A style needs a name and a recipe.')
  const id = slug(root, title)
  const dir = path.join(root, id)
  fs.mkdirSync(dir, { recursive: true })
  for (const f of Array.isArray(files) ? files.slice(0, 60) : []) {
    const file = String(f)
    if (fs.existsSync(file) && fs.statSync(file).isFile() && fs.statSync(file).size < 50e6 && !/^(\.env|meta\.json|STYLE\.md)/i.test(path.basename(file)))
      fs.copyFileSync(file, path.join(dir, path.basename(file)))
  }
  fs.writeFileSync(path.join(dir, 'STYLE.md'), String(recipe))
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ name: title, created: Date.now() }))
  return { id, name: title }
}

// The styles that come with the app are put beside the user's own once, so a deleted one stays deleted.
function seed(root, from) {
  const mark = path.join(root, '.seeded')
  let done = []
  try { done = JSON.parse(fs.readFileSync(mark, 'utf8')) } catch {}
  let fresh = []
  try { fresh = fs.readdirSync(from).filter((d) => ID.test(d) && !done.includes(d)) } catch {}
  if (!fresh.length) return
  fs.mkdirSync(root, { recursive: true })
  for (const id of fresh) {
    if (fs.existsSync(path.join(root, id))) continue
    fs.cpSync(path.join(from, id), path.join(root, id), { recursive: true })
    const meta = path.join(root, id, 'meta.json')
    fs.writeFileSync(meta, JSON.stringify({ ...JSON.parse(fs.readFileSync(meta, 'utf8')), created: Date.now() }))
  }
  fs.writeFileSync(mark, JSON.stringify([...done, ...fresh]))
}

function remove(root, id) {
  if (ID.test(String(id))) fs.rmSync(path.join(root, id), { recursive: true, force: true })
}

function open(root, id) {
  const found = list(root).find((s) => s.id === id)
  if (!found) throw new Error('That style no longer exists.')
  const dir = path.join(root, found.id)
  const files = [...plain(dir).filter((f) => !/^(meta\.json|STYLE\.md)$/.test(path.basename(f))), ...plain(path.join(dir, 'frames'))]
  return { name: found.name, recipe: fs.readFileSync(path.join(dir, 'STYLE.md'), 'utf8'), files }
}

// A copy inside the folder the AI works in.
function copy(root, id, work) {
  if (!ID.test(String(id)) || !fs.existsSync(path.join(root, id, 'STYLE.md'))) throw new Error('That style no longer exists.')
  const to = path.join(work, `style-${id}`)
  fs.cpSync(path.join(root, id), to, { recursive: true })
  return to
}

module.exports = { seed, list, save, open, remove, copy, addReference, pack, unpack }
