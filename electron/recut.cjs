// A .recut file is the edit as JSON; the media stays where it is and is named by path.
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

function writeRecut(file, text) {
  // Written beside and renamed, so a failed save never leaves half a file over the old one.
  fs.writeFileSync(`${file}.part`, String(text))
  fs.renameSync(`${file}.part`, file)
}

function readRecut(file) {
  if (fs.statSync(file).size > 2e8) throw new Error('That file is too large to be a Recut project.')
  let data
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')) } catch { throw new Error('That is not a Recut project file.') }
  const p = data?.project
  if (data?.recut !== 1 || !p || !Array.isArray(p.assets) || !Array.isArray(p.clips) || !Array.isArray(p.tracks)) throw new Error('That is not a Recut project file.')
  const folder = path.dirname(file)
  let missing = 0
  p.assets = p.assets.filter((a) => typeof a?.path === 'string').map((a) => {
    let at = a.path
    // Someone else's file must not make this computer reach out to another one.
    const network = /^[\\/]{2}/.test(at) && !/^[\\/]{2}/.test(file)
    if (network || !fs.existsSync(at)) {
      const beside = path.join(folder, at.split(/[\\/]/).pop())
      if (fs.existsSync(beside)) at = beside
      else { missing++; if (network) at = beside }
    }
    // The address the player loads is made here, never taken from the file.
    return { ...a, path: at, ...(a.url !== undefined && { url: pathToFileURL(at).href }), ...(a.thumb && !String(a.thumb).startsWith('data:') && { thumb: '' }) }
  })
  return { file, name: String(data.name || path.basename(file, '.recut')).slice(0, 120), project: p, missing }
}

module.exports = { writeRecut, readRecut }
