// Runs the app's one-click installs for real. Only for a throwaway machine (CI): it installs software.
const os = require('node:os')
const path = require('node:path')
const { install, list } = require('../electron/tools.cjs')
;(async () => {
  if (!process.env.CI) throw new Error('This installs software. Run it only on a CI machine.')
  const bin = path.join(os.tmpdir(), 'recut-bin')
  for (const id of ['antigravity', 'claude', 'codex', 'opencode', 'kilo', 'cline', 'ollama', 'ytdlp']) {
    try {
      await install(id, bin, () => {})
      console.log('ok', id)
    } catch (e) {
      console.log('FAILED', id, e.message)
      process.exitCode = 1
    }
  }
  console.log('seen:', list(bin).filter((t) => t.installed).map((t) => t.id).join(' '))
  process.exit()
})()
