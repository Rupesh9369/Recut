// Renders a motion graphic template into a see-through video: a hidden window draws each frame, ffmpeg joins them.
const { BrowserWindow } = require('electron')
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

let queue = Promise.resolve()

// By default a template of the app is drawn; `open` and `frame` let it draw any page instead.
function render({ ffmpeg, id, props, width, height, fps, frames, out, onProgress, alpha = true, partition, open = (win) => win.loadFile(path.join(__dirname, '../dist/index.html'), { query: { template: id, props: JSON.stringify(props) } }), frame = (n) => `window.frame(${n})` }) {
  const job = async () => {
    if (fs.existsSync(out)) return
    const win = new BrowserWindow({ width, height, useContentSize: true, show: false, frame: false, transparent: true, enableLargerThanScreen: true, webPreferences: { offscreen: true, backgroundThrottling: false, ...(partition && { partition }) } })
    const part = `${out}.part.${alpha ? 'webm' : 'mp4'}`
    const child = spawn(ffmpeg, ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'png', '-framerate', String(fps), '-i', '-',
      ...(alpha ? ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-auto-alt-ref', '0', '-deadline', 'realtime', '-cpu-used', '5', '-b:v', '0', '-crf', '30', '-g', '30'] : ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '18']), part])
    let log = ''
    child.stderr.on('data', (d) => (log = (log + d).slice(-600)))
    child.stdin.on('error', () => {})
    const ended = new Promise((resolve, reject) => {
      child.on('error', reject)
      child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(log.trim() || 'The graphic could not be rendered.'))))
    })
    ended.catch(() => {})
    try {
      win.webContents.setFrameRate(60)
      await open(win)
      win.webContents.debugger.attach()
      await win.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
      await win.webContents.debugger.sendCommand('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } })
      for (let n = 0; n < frames; n++) {
        await win.webContents.executeJavaScript(frame(n))
        const shot = await win.webContents.debugger.sendCommand('Page.captureScreenshot', { format: 'png' })
        if (!child.stdin.write(Buffer.from(shot.data, 'base64'))) await Promise.race([new Promise((r) => child.stdin.once('drain', r)), ended])
        onProgress?.((n + 1) / frames)
      }
      child.stdin.end()
      await ended
      fs.renameSync(part, out)
    } finally {
      child.kill()
      win.destroy()
      fs.rmSync(part, { force: true })
    }
  }
  return (queue = queue.then(job, job))
}

module.exports = { render }
