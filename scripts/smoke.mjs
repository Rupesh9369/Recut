// Starts a packaged Recut, makes a project, imports media, edits, exports and checks the file.
//   node scripts/smoke.mjs <path to the Recut program> [--speech <audio file>]
import { spawn, execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const ffmpeg = createRequire(import.meta.url)('ffmpeg-static')
const [exe, flag, speech] = process.argv.slice(2)
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recut-smoke-'))
const file = (name) => path.join(dir, name)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const check = (ok, what) => { if (!ok) throw new Error('FAILED: ' + what); console.log('ok', what) }

execFileSync(ffmpeg, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=720x1280:d=4:r=30', ...(flag === '--speech' ? ['-i', speech] : ['-f', 'lavfi', '-i', 'sine=frequency=330:duration=4']), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', file('sample.mp4')])
const profile = `--user-data-dir=${file('profile')}`
// The installer's way of fetching a voice model; it downloads once and quits.
if (flag === '--speech') execFileSync(exe, ['--setup-model=tiny', profile], { timeout: 300000, stdio: 'inherit' })

const app = spawn(exe, ['--inspect=9281', '--remote-debugging-port=9282', profile], { stdio: 'inherit' })
const connect = async (port, pick) => {
  let target
  for (let i = 0; i < 120 && !target; i++) { await sleep(500); target = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).then((l) => l.find(pick)).catch(() => null) }
  check(target, `port ${port} answers`)
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((r) => (ws.onopen = r))
  let n = 0
  const wait = new Map()
  ws.onmessage = (m) => { const d = JSON.parse(m.data); wait.get(d.id)?.(d) }
  return async (expression) => {
    const d = await new Promise((r) => { wait.set(++n, r); ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true, includeCommandLineAPI: true } })) })
    if (d.result.exceptionDetails) throw new Error(d.result.exceptionDetails.exception?.description ?? 'eval failed')
    return d.result.result.value
  }
}
let look
try {
  const page = await connect(9282, (t) => t.type === 'page')
  const main = await connect(9281, () => true)
  look = Object.assign((x) => page(x), { shot: () => main("require('electron').BrowserWindow.getAllWindows()[0].webContents.capturePage().then((i) => i.toPNG().toString('base64'))") })
  console.log('windows:', await main("require('electron').BrowserWindow.getAllWindows().length"))
  const click = async (text) => {
    for (let i = 0; i < 40; i++) {
      if (await page(`(() => { const b = [...document.querySelectorAll('button')].find((e) => e.offsetParent && e.textContent.trim() === ${JSON.stringify(text)} && !e.disabled); b?.click(); return !!b })()`)) return sleep(1500)
      await sleep(500)
    }
    check(false, `button "${text}"`)
  }
  const call = async (name, args = {}) => {
    const id = 'T' + Math.random()
    await main(`(() => { const { ipcMain, BrowserWindow } = require('electron'); globalThis.__r ||= {}; if (!globalThis.__l) { globalThis.__l = 1; ipcMain.on('mcp-reply', (_e, id, ok, v) => (__r[id] = { ok, v })) } BrowserWindow.getAllWindows()[0].webContents.send('mcp-call', ${JSON.stringify(id)}, ${JSON.stringify(name)}, ${JSON.stringify(args)}) })()`)
    for (let i = 0; i < 600; i++) {
      const r = await main(`globalThis.__r[${JSON.stringify(id)}] ?? null`)
      if (r) { check(r.ok, name + (r.ok ? '' : ': ' + JSON.stringify(r.v))); return r.v }
      await sleep(500)
    }
    check(false, name + ' answers')
  }
  await sleep(6500) // the intro
  // Creating a project asks for a folder; there is nobody to answer on a test machine.
  await main(`(() => { require('electron').dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [${JSON.stringify(dir)}] }) })()`)
  await click('Blank project')
  // Studio opens first where an AI tool is installed; without one the editor may already be up.
  await page("[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Open in editor')?.click()")
  await sleep(2000)
  await call('import_media', { paths: [file('sample.mp4')] })
  await sleep(2000)
  const video = (await call('get_project')).clips[0]
  await call('add_graphic', { type: 'text', text: 'Recut smoke test', start: 0 })
  await call('set_color', { clipIds: [video.id], color: { saturation: 1.2 } })
  await call('set_processing', { clipIds: [video.id], process: { stabilize: { level: 'min' } } })
  await call('cut', { time: 2 })
  await call('menu_command', { path: 'Edit > Undo' })
  if (flag === '--speech') {
    const words = await call('timeline_words')
    console.log('heard:', JSON.stringify(words).slice(0, 300))
    check(/test|video|editor/i.test(JSON.stringify(words)), 'captions hear the speech')
  }
  await sleep(4000)
  await main(`(() => { require('electron').dialog.showSaveDialog = async () => ({ canceled: false, filePath: ${JSON.stringify(file('out.mp4'))} }) })()`)
  await click('Export')
  await click('Export video')
  for (let i = 0; i < 600 && !(await page(`document.body.innerText.includes('Export finished')`)); i++) await sleep(500)
  check(fs.existsSync(file('out.mp4')) && fs.statSync(file('out.mp4')).size > 100000, 'exported video')
  fs.writeFileSync('smoke.png', Buffer.from(await main(`require('electron').BrowserWindow.getAllWindows()[0].webContents.capturePage().then((i) => i.toPNG().toString('base64'))`), 'base64'))
  console.log('ALL PASSED')
} catch (e) {
  console.error(e.message)
  try { console.log('SCREEN:', await look("document.body.innerText.slice(0, 600)")); fs.writeFileSync('smoke.png', Buffer.from(await look.shot(), 'base64')) } catch (x) { console.log('no screen', x.message) }
  process.exitCode = 1
} finally {
  app.kill()
  setTimeout(() => process.exit(), 1000)
}
