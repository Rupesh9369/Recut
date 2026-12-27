// Paid services used with the user's own keys: AI33 Pro (voice, sound, music, images, dubbing, speech to text) and Deepgram (speech to text).
// Keys stay in the main process.
const fs = require('node:fs')
const path = require('node:path')

const AI33 = 'https://api.ai33.pro'

async function send(url, options, name) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(600_000) })
  if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? `${name} refused the API key.` : `${name} error ${res.status}: ${(await res.text()).slice(0, 300)}`)
  return res.json()
}

// body: a plain object is sent as JSON, a FormData as it is, nothing means GET.
async function ai33(key, url, body) {
  if (!key) throw new Error('No AI33 Pro key yet. Add it in Settings > API keys.')
  const json = body && !(body instanceof FormData)
  const out = await send(AI33 + url, { method: body ? 'POST' : 'GET', headers: { 'xi-api-key': key, ...(json && { 'content-type': 'application/json' }) }, body: json ? JSON.stringify(body) : body }, 'AI33 Pro')
  if (out.success === false) throw new Error(`AI33 Pro: ${String(out.message ?? out.error ?? 'the request failed').slice(0, 300)}`)
  return out
}

const TYPES = { mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac', aac: 'audio/aac', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }
// Only media may be sent out, whatever file is named.
function attach(form, field, file, kinds) {
  const type = TYPES[path.extname(String(file)).slice(1).toLowerCase()]
  if (!type || !kinds.some((k) => type.startsWith(k)) || !fs.existsSync(String(file))) throw new Error(`Not a usable ${kinds.join(' or ').replace(/\//g, '')} file: ${file}`)
  form.append(field, new Blob([fs.readFileSync(String(file))], { type }), path.basename(String(file)))
}
const form = (fields) => {
  const body = new FormData()
  for (const [k, v] of Object.entries(fields)) if (v !== undefined) body.append(k, String(v))
  return body
}
const words = (value, max, name) => {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new Error(`${name} must be 1 to ${max} characters`)
  return value
}
const voice = (id) => {
  if (!/^[\w-]{3,120}$/.test(id)) throw new Error('Bad voice id: take one from list_voices.')
  return id
}

// Waits for a task and returns the finished record.
async function wait(key, id, version = 'v1', every = 3000) {
  if (!/^[\w-]{8,80}$/.test(String(id))) throw new Error('AI33 Pro gave no task id.')
  for (const end = Date.now() + 15 * 60_000; Date.now() < end; ) {
    const out = await ai33(key, `/${version}/task/${id}`)
    const task = out.data ?? out
    if (task.status === 'done') return task
    if (task.status === 'error') throw new Error(`AI33 Pro: ${String(task.error_message ?? 'the task failed').slice(0, 300)}`)
    await new Promise((r) => setTimeout(r, every))
  }
  throw new Error(`AI33 Pro is still working on task ${id}; try again later.`)
}

// Where a finished task left its files.
function links(task) {
  const m = task.metadata ?? {}
  const list = m.result_images?.map((i) => i.imageUrl) ?? (m.all_audio_urls?.length ? m.all_audio_urls : [m.audio_url ?? task.output_uri ?? m.output_uri])
  const out = list.filter((u) => /^https:\/\//.test(u ?? ''))
  if (!out.length) throw new Error('AI33 Pro finished but sent no file.')
  return out
}
async function save(url, dir, name) {
  const res = await fetch(url, { signal: AbortSignal.timeout(600_000) })
  if (!res.ok || Number(res.headers.get('content-length')) > 500e6) throw new Error('Could not download the result.')
  fs.mkdirSync(dir, { recursive: true })
  const ext = /\.(mp3|wav|m4a|ogg|flac|png|jpg|jpeg|webp|mp4)(?=$|\?)/i.exec(url)?.[1] ?? (name.startsWith('image') ? 'webp' : 'mp3')
  const file = path.join(dir, `${name}-${Date.now()}.${ext.toLowerCase()}`)
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()))
  return file
}

// name: [what it starts, what kind of permission it needs, roughly what it costs]
const MAKE = {
  voiceover: ['Voice generation', 'per character', async (key, a) => ai33(key, '/v3/text-to-speech', form({ text: words(a.text, 5000, 'text'), voice_id: voice(a.voiceId ?? 'elevenlabs_JBFqnCBsd6RMkjVDRZzb'), speed: a.speed && Math.max(0.5, Math.min(1.5, Number(a.speed))) }))],
  sound_effect: ['Sound effects', '60 credits a second', async (key, a) => ai33(key, '/v1/task/sound-effect', { text: words(a.text, 450, 'text'), ...(Number.isFinite(a.seconds) && { duration_seconds: Math.max(0.5, Math.min(30, a.seconds)) }), model_id: 'eleven_text_to_sound_v3' })],
  generate_music: ['Music generation', '3,600 credits', async (key, a) => ai33(key, '/v1s/task/music-generation', a.lyrics || a.tags
    ? { create_mode: 'custom', title: a.title && String(a.title).slice(0, 80), lyrics: a.lyrics && words(a.lyrics, 5000, 'lyrics'), tags: a.tags && words(a.tags, 1000, 'tags') }
    : { create_mode: 'simple', gpt_description_prompt: words(a.prompt, 500, 'prompt'), make_instrumental: a.instrumental === true })],
  generate_image: ['Image generation', '550 to 2,800 credits an image', async (key, a) => {
    const fields = { prompt: words(a.prompt, 5000, 'prompt'), resolution: ['1K', '2K', '4K'].includes(a.resolution) ? a.resolution : '1K', aspect_ratio: /^(auto|\d{1,2}:\d{1,2})$/.test(a.aspect) ? a.aspect : 'auto' }
    const references = (Array.isArray(a.references) ? a.references : []).slice(0, 8)
    if (!references.length) return ai33(key, '/v3/image', fields)
    const body = form(fields)
    for (const file of references) attach(body, 'assets', file, ['image/'])
    return ai33(key, '/v3/image', body)
  }],
  change_voice: ['Voice generation', 'by length', async (key, a) => {
    const body = form({ voice_id: voice(a.voiceId), model_id: 'eleven_multilingual_sts_v2', remove_background_noise: a.denoise === true })
    attach(body, 'file', a.file, ['audio/'])
    return ai33(key, '/v1/task/voice-changer', body)
  }],
  isolate_voice: ['Voice generation', 'by length', async (key, a) => {
    const body = new FormData()
    attach(body, 'file', a.file, ['audio/'])
    return ai33(key, '/v1/task/voice-isolate', body)
  }],
  dub: ['Video translation', 'about 2,300 credits a minute', async (key, a) => {
    const body = form({ voice_id: voice(a.voiceId), language: words(a.language, 20, 'language') })
    attach(body, 'input', a.file, ['audio/', 'video/'])
    return ai33(key, '/v3/text-to-speech/dubbing', body)
  }],
}

// Makes one thing and returns the files it saved in dir.
async function make(name, key, dir, args) {
  const started = await MAKE[name][2](key, args ?? {})
  const task = await wait(key, started.task_id, name === 'generate_image' ? 'v3' : 'v1')
  const files = []
  for (const url of links(task)) files.push(await save(url, dir, name.replace(/^generate_/, '')))
  return files
}

const voices = async (key, { search, provider = 'elevenlabs' } = {}) => {
  if (!['elevenlabs', 'minimax', 'clone', 'edge', 'kokoro', 'vbee', 'fishaudio'].includes(provider)) throw new Error('Unknown voice provider.')
  const out = await ai33(key, `/v3/voices?provider=${provider}&page_size=30${search ? `&q=${encodeURIComponent(String(search).slice(0, 60))}` : ''}`)
  return out.data.map((v) => ({ id: v.voice_id, name: v.name, language: v.language, gender: v.gender }))
}
const credits = async (key) => Number((await ai33(key, '/v1/credits')).credits)

// Speech to text. Both answer with words as { text, start, end } in seconds.
const CODES = { hindi: 'hi', english: 'en', urdu: 'ur', punjabi: 'pa', marathi: 'mr', bengali: 'bn', gujarati: 'gu', tamil: 'ta', telugu: 'te', kannada: 'kn', malayalam: 'ml', nepali: 'ne', assamese: 'as', sindhi: 'sd', sanskrit: 'sa', spanish: 'es', french: 'fr', german: 'de', italian: 'it', portuguese: 'pt', dutch: 'nl', russian: 'ru', ukrainian: 'uk', polish: 'pl', swedish: 'sv', greek: 'el', turkish: 'tr', arabic: 'ar', hebrew: 'he', persian: 'fa', indonesian: 'id', vietnamese: 'vi', thai: 'th', chinese: 'zh', japanese: 'ja', korean: 'ko' }

const deepgramWords = (out) => (out.results?.channels?.[0]?.alternatives?.[0]?.words ?? []).map((w) => ({ text: w.punctuated_word ?? w.word, start: w.start, end: w.end }))

async function deepgram(key, file, language) {
  if (!key) throw new Error('No Deepgram key yet. Add it in Settings > API keys.')
  const code = CODES[language] ?? 'multi'
  const out = await send(`https://api.deepgram.com/v1/listen?model=nova-3&smart_format=true&language=${code}`, { method: 'POST', headers: { Authorization: `Token ${key}`, 'content-type': 'audio/mpeg' }, body: fs.readFileSync(file) }, 'Deepgram')
  return deepgramWords(out)
}

// A line of an SRT file, its time shared among its words by their length.
function srtWords(srt) {
  const at = (s) => s.replace(',', '.').split(':').reduce((t, v) => t * 60 + Number(v), 0)
  return String(srt).split(/\r?\n\r?\n/).flatMap((block) => {
    const m = /(\d\d:\d\d:\d\d[,.]\d+) --> (\d\d:\d\d:\d\d[,.]\d+)\r?\n([\s\S]+)/.exec(block)
    if (!m) return []
    const [from, to, list] = [at(m[1]), at(m[2]), m[3].trim().split(/\s+/)]
    const all = list.join('').length
    let start = from
    return list.map((text) => ({ text, start, end: (start += ((to - from) * text.length) / all) }))
  })
}

async function ai33Words(key, file, language) {
  const body = form({ language_code: CODES[language] ?? 'auto' })
  attach(body, 'file', file, ['audio/'])
  const task = await wait(key, (await ai33(key, '/v3/speech-to-text', body)).task_id)
  const get = async (url) => {
    if (!/^https:\/\//.test(url ?? '')) return null
    const res = await fetch(url, { signal: AbortSignal.timeout(120_000) })
    return res.ok ? res.text() : null
  }
  // Word times when the JSON has them, else the subtitle lines cut into words.
  try {
    const list = JSON.parse(await get(task.metadata?.json_url)).words.filter((w) => w.type !== 'spacing' && w.type !== 'audio_event')
    if (list.length && list.every((w) => Number.isFinite(w.start) && Number.isFinite(w.end))) return list.map((w) => ({ text: String(w.text ?? w.word).trim(), start: w.start, end: w.end })).filter((w) => w.text)
  } catch { /* not that shape */ }
  return srtWords(await get(task.metadata?.srt_url))
}

module.exports = { MAKE, make, voices, credits, deepgram, deepgramWords, srtWords, ai33Words }
