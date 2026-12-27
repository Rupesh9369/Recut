// One-off: compiles OpenChatCut's motion graphic templates (JSX strings) into src/occ/templates.js, in English.
//   node scripts/build-templates.mjs <path to an OpenChatCut checkout>
import fs from 'node:fs'
import path from 'node:path'
import { transformWithOxc } from 'vite'

const from = path.resolve(process.argv[2] ?? '../OpenChatCut')
const english = JSON.parse(fs.readFileSync(new URL('./templates-en.json', import.meta.url)))
// Longest first, so a phrase is replaced before the words inside it.
const keys = Object.keys(english).sort((a, b) => b.length - a.length)
const translate = (s) => keys.reduce((t, k) => t.split(k).join(english[k]), s)
  .replace(/[，、]/g, ', ').replace(/。/g, '. ').replace(/：/g, ': ').replace(/！/g, '!').replace(/？/g, '?').replace(/（/g, ' (').replace(/）/g, ')')

// The same things OpenChatCut's template host refuses to run.
const FORBIDDEN = [/\bimport\s*[({]/, /(^|[^.\w])import\s+[\w{*"']/m, /\brequire\s*\(/, /\beval\b/, /\bnew\s+Function\b/, /\.\s*constructor\b/, /\bwindow\s*[.[]/, /\bdocument\s*[.[]/, /\bglobalThis\b/, /\bfetch\s*\(/, /\bnew\s+(XMLHttpRequest|WebSocket|EventSource|Worker)\b/, /\b(localStorage|sessionStorage|indexedDB)\s*[.[]/, /\.\s*cookie\b/]
const SCOPE = ['React', 'useCurrentFrame', 'useVideoConfig', 'interpolate', 'interpolateColors', 'spring', 'Easing', 'random', 'Img', 'Video', 'Audio', 'Sequence', 'AbsoluteFill', 'staticFile']

const made = []
const metadata = []
const left = new Set()
fs.mkdirSync('public/templates', { recursive: true })
for (const file of ['openchatcut-templates', 'social-shorts-templates', 'koubo-scenes-templates']) {
  for (const t of JSON.parse(fs.readFileSync(path.join(from, 'assets/templates', `${file}.json`)))) {
    const scan = t.code.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ')
    const bad = FORBIDDEN.find((re) => re.test(scan))
    if (bad) { console.log('skipped', t.name, String(bad)); continue }
    const name = (/const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(\s*\{[^)}]*\bitem\b/.exec(t.code) ?? /const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:\(|async\b|function)/.exec(t.code))?.[1]
    if (!name) { console.log('skipped', t.name, 'no component'); continue }
    const out = await transformWithOxc(t.code, 't.jsx', { jsx: { runtime: 'classic' }, sourcemap: false })
    const body = translate(out.code.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/[^\n'"`]*[\u4e00-\u9fff][^\n]*/g, ""))
    const defaults = Object.fromEntries((t.propSchema ?? []).map((p) => [p.key, p.defaultValue]))
    const meta = JSON.parse(translate(JSON.stringify({
      id: t.id, name: t.name, category: file === 'openchatcut-templates' ? t.category : file === 'social-shorts-templates' ? 'vertical-social' : 'talking-head', about: t.description,
      width: t.width, height: t.height, fps: t.fps, frames: t.durationInFrames, props: { ...defaults, ...t.props },
      fields: (t.propSchema ?? []).map((p) => ({ key: p.key, type: p.type, label: p.label })),
    })))
    for (const s of (body + JSON.stringify(meta)).match(/[\u4e00-\u9fff][\u4e00-\u9fff]*/g) ?? []) left.add(s)
    const thumb = path.join(from, 'assets', t.thumb ?? '')
    if (t.thumb && fs.existsSync(thumb) && fs.statSync(thumb).isFile()) { fs.copyFileSync(thumb, `public/templates/${t.id}${path.extname(thumb)}`); meta.thumb = `templates/${t.id}${path.extname(thumb)}` }
    metadata.push(meta)
    made.push(`  ${JSON.stringify(t.id)}: ({ ${SCOPE.join(', ')} }) => {\n${body}\nreturn ${name}\n  },`)
  }
}
fs.writeFileSync('src/occ/templates.js', `// Made by scripts/build-templates.mjs from OpenChatCut (AGPL-3.0). Do not edit.\nexport default {\n${made.join('\n')}\n}\n`)
fs.writeFileSync('src/occ/templates.json', JSON.stringify(metadata))
console.log(metadata.length, 'templates;', left.size, 'untranslated')
if (left.size) console.log([...left].join(' '))
