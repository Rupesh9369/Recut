// Voice-over and sound effects from ElevenLabs with the user's own key. The key stays in the main process.
const fs = require('node:fs')
const path = require('node:path')

const API = 'https://api.elevenlabs.io/v1'

async function call(key, url, body) {
  if (!key) throw new Error('No ElevenLabs API key yet. Add it in Settings > API keys.')
  const res = await fetch(API + url, { method: body ? 'POST' : 'GET', headers: { 'xi-api-key': key, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(180_000) })
  if (!res.ok) throw new Error(res.status === 401 ? 'ElevenLabs refused the API key.' : `ElevenLabs error ${res.status}: ${(await res.text()).slice(0, 300)}`)
  return res
}

const voices = async (key) => (await (await call(key, '/voices')).json()).voices.map((v) => ({ id: v.voice_id, name: v.name, labels: v.labels }))

async function save(res, dir, kind) {
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, `${kind}-${Date.now()}.mp3`)
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()))
  return file
}

async function voiceover(key, dir, { text, voiceId = 'JBFqnCBsd6RMkjVDRZzb', model = 'eleven_multilingual_v2' }) {
  if (typeof text !== 'string' || !text.trim() || text.length > 5000) throw new Error('text must be 1 to 5000 characters')
  if (!/^[\w-]{5,40}$/.test(voiceId) || !/^eleven_[\w]{1,40}$/.test(model)) throw new Error('Bad voice or model id')
  return save(await call(key, `/text-to-speech/${voiceId}?output_format=mp3_44100_128`, { text, model_id: model }), dir, 'voiceover')
}

async function soundEffect(key, dir, { text, seconds }) {
  if (typeof text !== 'string' || !text.trim() || text.length > 450) throw new Error('text must be 1 to 450 characters')
  return save(await call(key, '/sound-generation', { text, ...(Number.isFinite(seconds) && { duration_seconds: Math.max(0.5, Math.min(22, seconds)) }) }), dir, 'sfx')
}

module.exports = { voices, voiceover, soundEffect }
