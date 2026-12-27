// The packs in library/ (MIT, github.com/Aaryan6/ai-video-library): animations, themes, backgrounds, sounds, music and skills.
const { protocol, net } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const ROOT = path.join(__dirname, '..', 'library')
const within = (root, file) => {
  const out = path.resolve(root, file)
  if (!out.startsWith(path.resolve(root) + path.sep)) throw new Error(`Only files inside ${root} can be used.`)
  return out
}

// The user's own animations, kept with the app's data.
let mine = ''
const own = (dir) => { mine = dir }
const owned = () => (mine && fs.existsSync(mine) ? fs.readdirSync(mine).filter((f) => /\.html?$/i.test(f)) : [])
const add = (files) => {
  fs.mkdirSync(mine, { recursive: true })
  for (const f of files) if (/\.html?$/i.test(f)) fs.copyFileSync(f, path.join(mine, path.basename(f)))
}
const entry = (name) => ({ id: `user-${name}`, kind: 'animations', type: 'mine', title: name.replace(/\.html?$/i, ''), desc: 'Your own animation.', path: `user/${name}`, live: `user/${name}` })

// The window shows pages of the library from their own origin, so their scripts cannot reach the app.
const scheme = () => protocol.registerSchemesAsPrivileged([{ scheme: 'recutlib', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } }])
const serve = () => protocol.handle('recutlib', (request) => {
  try {
    const file = decodeURIComponent(new URL(request.url).pathname).slice(1)
    return net.fetch(pathToFileURL(file.startsWith('user/') ? within(mine, file.slice(5)) : within(ROOT, file)).href)
  } catch {
    return new Response('Not found', { status: 404 })
  }
})

const list = () => {
  const { types, items } = JSON.parse(fs.readFileSync(path.join(ROOT, 'index.json'), 'utf8'))
  return { types: { ...types, mine: 'Yours' }, items: [...owned().map((n) => ({ ...entry(n), file: path.join(mine, n) })), ...items.map((i) => ({ ...i, file: path.join(ROOT, i.path) }))] }
}

// A working copy beside the AI's files. Music and sounds are read from where they are.
function prepare(dir) {
  const out = path.join(dir, 'library')
  if (!fs.existsSync(path.join(out, 'index.json'))) {
    fs.cpSync(ROOT, out, { recursive: true, filter: (from) => !['music', 'index.json', path.join('skills', 'omni-flow')].includes(path.relative(ROOT, from)) })
  }
  // Written every time, so what was added since is there.
  fs.cpSync(path.join(ROOT, 'skills'), path.join(out, 'skills'), { recursive: true })
  if (owned().length) fs.cpSync(mine, path.join(out, 'user'), { recursive: true })
  const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'index.json'), 'utf8'))
  fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify({ types: { ...index.types, mine: "The user's own" }, items: [...owned().map(entry), ...index.items] }))
  return `A library of ready animations (HTML + GSAP), themes, backgrounds, sound effects and skills is in ${out}: index.json lists them. What the user picked (their message lists it) comes first. Beyond that, look through index.json yourself and use what suits the video: animations for lists, steps, numbers and comparisons, a theme or background where it helps, sounds and music where they fit. A few well chosen ones, never clutter; a small edit needs none. Entries of type "mine" are the user's own. To use an animation, edit the CONFIG block of its .html (or of a copy beside it, so its ../ paths still work), take out the stand-in speaker ([data-speaker]) and backdrop if it goes over the user's footage, turn it into video with render_html, and hand it back in deliver's overlays. Music is in ${path.join(ROOT, 'music')}. A skill is used by reading its SKILL.md and following it. Before making a new video from nothing, if the user has given no footage, logo, screenshots or pictures for it, ask once, in one short message, for the ones that would help; if they say go ahead, have none or already told you to decide, make it with your own. Look at every file they do give (open pictures, take frames from videos) and use it.`
}

module.exports = { ROOT, scheme, serve, list, prepare, within, own, add }
