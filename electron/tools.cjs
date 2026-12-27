// One-click installs of the AI tools and helpers, each by its maker's own installer. Nothing runs until the user presses Install.
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { findAgent, find } = require('./agent.cjs')

const win = () => process.platform === 'win32'
const nodeDirs = () => [path.join(process.env.ProgramFiles ?? '', 'nodejs')]

// script: the maker's install script; npm: needs Node; winget: Windows package; page: where to get it by hand.
const TOOLS = [
  { id: 'antigravity', name: 'Antigravity', group: 'agent', about: 'Google account', page: 'https://antigravity.google/docs/getting-started', ps: 'https://antigravity.google/cli/install.ps1', sh: 'https://antigravity.google/cli/install.sh' },
  { id: 'claude', name: 'Claude Code', group: 'agent', about: 'Claude account', page: 'https://code.claude.com/docs/en/setup', ps: 'https://claude.ai/install.ps1', sh: 'https://claude.ai/install.sh' },
  { id: 'codex', name: 'Codex', group: 'agent', about: 'ChatGPT account', page: 'https://github.com/openai/codex', ps: 'https://chatgpt.com/codex/install.ps1', sh: 'https://chatgpt.com/codex/install.sh' },
  { id: 'opencode', name: 'OpenCode', group: 'agent', about: 'Free models available; also runs OpenRouter. Needs Node.js', page: 'https://opencode.ai', npm: 'opencode-ai' },
  { id: 'kilo', name: 'Kilo Code', group: 'agent', about: 'Needs Node.js', page: 'https://kilo.ai', npm: '@kilocode/cli' },
  { id: 'cline', name: 'Cline', group: 'agent', about: 'Needs Node.js', page: 'https://cline.bot', npm: 'cline' },
  { id: 'ollama', name: 'Ollama', group: 'agent', about: 'Models that run on this computer, free', page: 'https://ollama.com/download', ps: 'https://ollama.com/install.ps1', sh: 'https://ollama.com/install.sh' },
  { id: 'node', name: 'Node.js', group: 'helper', about: 'For OpenCode, Kilo, Cline and code-made videos', page: 'https://nodejs.org', winget: 'OpenJS.NodeJS.LTS' },
  { id: 'python', name: 'Python', group: 'helper', about: 'For agents that edit with their own scripts', page: 'https://www.python.org/downloads/', winget: 'Python.Python.3.12' },
  { id: 'ytdlp', name: 'yt-dlp', group: 'helper', about: 'Download a video from a link', page: 'https://github.com/yt-dlp/yt-dlp' },
]

const ytdlpName = () => (win() ? 'yt-dlp.exe' : 'yt-dlp')
function installed(id, bin) {
  if (id === 'node') return !!find('node', nodeDirs())
  // Windows has stand-ins named python.exe that only open the Store.
  if (id === 'python') return win() ? fs.existsSync(path.join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Python')) || fs.existsSync(path.join(process.env.ProgramFiles ?? '', 'Python312')) : !!find('python3', [])
  if (id === 'ytdlp') return fs.existsSync(path.join(bin, ytdlpName())) || !!find('yt-dlp', [])
  return !!findAgent(id)
}
// Whether this app can install it here, or only show where to get it.
const automatic = (t) => !((t.winget && !win()))
const list = (bin) => TOOLS.map((t) => ({ id: t.id, name: t.name, group: t.group, about: t.about, page: t.page, installed: installed(t.id, bin), auto: automatic(t) }))

function run(exe, args, say, env) {
  return new Promise((resolve, reject) => {
    let last = ''
    const all = { ...process.env, ...env }
    // PowerShell 7's module folders, if inherited, stop Windows PowerShell from loading its own commands.
    delete all.PSModulePath
    const child = spawn(exe, args, { env: all, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    const read = (chunk) => {
      const line = String(chunk).replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').split(/[\r\n]+/).map((l) => l.trim()).filter(Boolean).pop()
      if (line) say((last = line.slice(0, 160)))
    }
    child.stdout.on('data', read)
    child.stderr.on('data', read)
    const stop = setTimeout(() => child.kill(), 20 * 60000)
    child.on('error', reject)
    child.on('close', (code) => { clearTimeout(stop); code === 0 ? resolve() : reject(new Error(last || `The installer stopped (${code}).`)) })
  })
}

const winget = (id, say) => run('winget', ['install', '-e', '--id', id, '--silent', '--accept-package-agreements', '--accept-source-agreements'], say)

async function install(id, bin, say) {
  const t = TOOLS.find((x) => x.id === id)
  if (!t) throw new Error('Unknown tool.')
  if (!automatic(t)) throw new Error(`Get it from ${t.page}`)
  say('Starting...')
  if (t.id === 'ytdlp') {
    const response = await fetch(`https://github.com/yt-dlp/yt-dlp/releases/latest/download/${win() ? 'yt-dlp.exe' : 'yt-dlp_macos'}`)
    if (!response.ok) throw new Error('yt-dlp could not be downloaded.')
    fs.mkdirSync(bin, { recursive: true })
    fs.writeFileSync(path.join(bin, ytdlpName()), Buffer.from(await response.arrayBuffer()), { mode: 0o755 })
  } else if (t.winget) {
    await winget(t.winget, say)
  } else if (t.npm) {
    if (!find('node', nodeDirs())) {
      if (!win()) throw new Error('Install Node.js first (nodejs.org).')
      await winget('OpenJS.NodeJS.LTS', say)
    }
    // A Node installed a moment ago is not on this app's PATH yet. On a Mac, install where no password is needed.
    const env = { PATH: [...nodeDirs(), process.env.PATH].join(path.delimiter) }
    // Always into the folder Recut looks in, whatever prefix this npm is set to.
    const prefix = win() ? path.join(process.env.APPDATA ?? '', 'npm') : path.join(os.homedir(), '.local')
    const args = ['install', '-g', '--prefix', prefix, t.npm]
    await (win() ? run('cmd', ['/c', 'npm', ...args], say, env) : run('npm', args, say, env))
  } else {
    const env = { CODEX_NON_INTERACTIVE: '1' }
    await (win()
      ? run('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', `$ProgressPreference='SilentlyContinue'; irm ${t.ps} | iex`], say, env)
      : run('bash', ['-c', `set -o pipefail; curl -fsSL ${t.sh} | bash`], say, env))
  }
  if (!installed(id, bin)) throw new Error('The installer finished, but Recut does not see it yet. Restart Recut.')
}

// A model for Ollama, fetched by Ollama itself.
async function pull(name, say) {
  if (!/^[a-z0-9][\w.:/-]{0,100}$/i.test(name)) throw new Error('That is not a model name.')
  const exe = findAgent('ollama')
  if (!exe) throw new Error('Install Ollama first.')
  // Harmless when it is already running: the second one just stops.
  spawn(exe, ['serve'], { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref()
  await new Promise((resolve) => setTimeout(resolve, 2000))
  await run(exe, ['pull', name], say)
}

module.exports = { TOOLS, list, install, pull }
