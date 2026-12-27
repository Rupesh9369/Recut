// Is a newer version out? The feed is {"version","url","notes","minVersion"} on recut.pro.
const SITE = 'https://recut.pro'
const NUMBER = /^\d+(\.\d+){1,3}$/

const older = (a, b) => a.localeCompare(b, undefined, { numeric: true }) < 0

// What to tell the user, or null. A link to anywhere but our own site is dropped.
function read(feed, current) {
  const { version, url, notes, minVersion } = feed ?? {}
  if (!NUMBER.test(version) || !older(current, version)) return null
  let link = ''
  try { if (new URL(url).origin === SITE) link = new URL(url).href } catch {}
  return { version, url: link, notes: String(notes ?? '').slice(0, 500), required: NUMBER.test(minVersion) && older(current, minVersion) }
}

// Only the version and the kind of computer are sent.
async function check(feed, current, platform = process.platform) {
  if (!/^https:\/\//.test(feed ?? '')) return null
  try {
    const at = `${feed}?v=${encodeURIComponent(current)}&os=${platform === 'darwin' ? 'mac' : 'win'}`
    return read(await (await fetch(at, { cache: 'no-store', signal: AbortSignal.timeout(5000) })).json(), current)
  } catch {
    return null
  }
}

module.exports = { read, check }
