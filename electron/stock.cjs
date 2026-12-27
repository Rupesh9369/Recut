// Music from Openverse (openly licensed, no key). Sound effects from Freesound when .env has its key.
const fs = require('fs')
const path = require('path')

const API = 'https://api.openverse.org/v1/audio/'
const TYPES = ['mp3', 'wav', 'ogg', 'flac', 'm4a', 'jpg', 'png', 'gif', 'mp4', 'webm']
const LIMIT = 200 * 1024 * 1024

async function freesound(query, key, more = '') {
  const url = new URL('https://freesound.org/apiv2/search/text/')
  url.search = new URLSearchParams({
    query: String(query).slice(0, 100), sort: 'downloads_desc', page_size: '20', fields: 'id,name,username,duration,previews,license,images',
    // Only sounds that may be used in any video.
    filter: `license:("Creative Commons 0" OR "Attribution")${more}`,
  })
  const reply = await fetch(url, { headers: { Authorization: `Token ${key}`, 'User-Agent': 'video-editor' }, signal: AbortSignal.timeout(20000) })
  if (!reply.ok) throw new Error(`Freesound did not answer (${reply.status}).`)
  return (await reply.json()).results.map((r) => {
    const license = r.license.includes('zero') ? 'CC0' : 'CC BY'
    return { id: `fs-${r.id}`, title: r.name, creator: r.username, seconds: r.duration, url: r.previews['preview-hq-mp3'], type: 'mp3', license, credit: `"${r.name}" by ${r.username} on Freesound, ${license}`, wave: r.images.waveform_bw_m }
  })
}

// Openverse allows only a few searches a minute, so an answer is kept for as long as the app runs.
const answers = new Map()
async function searchAudio(query, category) {
  const key = `${category}|${query}`
  if (!answers.has(key)) {
    const found = await find(query, category)
    if (!found.length) return found
    answers.set(key, found)
  }
  return answers.get(key)
}

async function find(query, category) {
  const token = process.env.FREESOUND_API_KEY
  if (category !== 'music') {
    // Openverse carries the same library, so it stands in if Freesound fails. It gives sound effects no category.
    const found = token && (await freesound(query, token).catch(() => null))
    return found || openverse(query, { source: 'freesound' })
  }
  const filed = await openverse(query, { category: 'music' }).catch((e) => e)
  if (filed.length >= 12) return filed
  // Few things are filed as music; longer sounds found without the filing fill the list up.
  const more = await (token ? freesound(query, token, ' duration:[20 TO 600]') : openverse(query, {})).catch((e) => e)
  const all = [...(Array.isArray(filed) ? filed : []), ...(Array.isArray(more) ? more.filter((m) => m.seconds >= 20) : [])]
  if (!all.length && filed instanceof Error) throw filed
  return all.filter((x, i) => all.findIndex((y) => y.id === x.id) === i).slice(0, 20)
}

async function openverse(query, narrow) {
  const url = new URL(API)
  url.search = new URLSearchParams({ q: String(query).slice(0, 100), ...narrow, license: 'cc0,pdm,by', page_size: '20', mature: 'false' })
  const reply = await fetch(url, { headers: { 'User-Agent': 'video-editor' }, signal: AbortSignal.timeout(20000) })
  if (!reply.ok) throw new Error(reply.status === 429 ? 'Openverse says too many searches. Try again in a minute.' : `Openverse did not answer (${reply.status}).`)
  return (await reply.json()).results.filter((r) => String(r.url).startsWith('https:')).map((r) => ({
    id: r.id, title: r.title || 'Untitled', creator: r.creator || '', seconds: (r.duration || 0) / 1000,
    url: r.url, type: r.filetype || '', license: `${r.license}${r.license_version ? ` ${r.license_version}` : ''}`.toUpperCase(), credit: r.attribution || '',
  }))
}

// The loudest point in each of `count` slices.
const peaks = (points, count = 240) => Array.from({ length: count }, (_, i) =>
  Math.max(0, ...points.slice(Math.floor((i * points.length) / count), Math.max(Math.floor(((i + 1) * points.length) / count), Math.floor((i * points.length) / count) + 1)).map(Number).filter(Number.isFinite)))

const shapes = new Map()
async function waveform(id) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id))) throw new Error('Unknown sound.')
  if (!shapes.has(id)) {
    const reply = await fetch(`${API}${id}/waveform/`, { headers: { 'User-Agent': 'video-editor' }, signal: AbortSignal.timeout(20000) })
    if (!reply.ok) throw new Error(`No waveform (${reply.status}).`)
    shapes.set(id, peaks((await reply.json()).points))
  }
  return shapes.get(id)
}

// A safe file name made from the sound's title.
function fileName(title, type, url) {
  const ext = [type, path.extname(new URL(url).pathname).slice(1)].map((e) => String(e).toLowerCase().replace(/^mp32$/, 'mp3')).find((e) => TYPES.includes(e)) || 'mp3'
  const base = String(title).replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[^\p{L}\p{M}\p{N} _-]+/gu, '').trim().slice(0, 60) || 'sound'
  return `${base}.${ext}`
}

async function download(item, dir) {
  if (new URL(item.url).protocol !== 'https:') throw new Error('Only https links can be downloaded.')
  const file = path.join(dir, String(item.id).replace(/[^\w-]/g, '').slice(0, 40), fileName(item.title, item.type, item.url))
  if (fs.existsSync(file)) return file
  const reply = await fetch(item.url, { signal: AbortSignal.timeout(120000) })
  if (!reply.ok) throw new Error(`The download failed (${reply.status}).`)
  if (/^text\//.test(reply.headers.get('content-type') || '')) throw new Error('That link is not a media file.')
  const parts = []
  let size = 0
  for await (const chunk of reply.body) {
    if ((size += chunk.length) > LIMIT) throw new Error('That file is too large (over 200 MB).')
    parts.push(chunk)
  }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, Buffer.concat(parts))
  return file
}

module.exports = { searchAudio, download, fileName, waveform, peaks }
