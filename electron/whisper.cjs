// Utility process: downloads Whisper models and turns 16 kHz mono float samples into timed words.
const fs = require('node:fs')

let loaded = { name: '', run: null }

async function load(name, download, onProgress) {
  if (loaded.name === name) return loaded.run
  const { pipeline, env } = await import('@huggingface/transformers')
  env.cacheDir = process.argv[2]
  env.allowRemoteModels = download
  const seen = new Map()
  const base = name.replace(/-hq$/, '')
  const run = await pipeline('automatic-speech-recognition', `onnx-community/whisper-${base}_timestamped`, {
    // Compressed weights: much smaller, nearly as accurate.
    // -hq: the encoder, which does the hearing, at full precision.
    dtype: name !== base ? { encoder_model: 'fp32', decoder_model_merged: 'q8' } : name === 'large-v3-turbo' ? { encoder_model: 'q4', decoder_model_merged: 'q4' } : 'q8',
    ...(name === 'large-v3-turbo-hq' && { use_external_data_format: { 'encoder_model.onnx': true } }),
    progress_callback: (p) => {
      if (p.status !== 'progress' || !p.total || !p.file.endsWith('.onnx')) return
      seen.set(p.file, [p.loaded, p.total])
      const [done, all] = [...seen.values()].reduce((s, v) => [s[0] + v[0], s[1] + v[1]], [0, 0])
      onProgress?.(done / all)
    },
  })
  loaded = { name, run }
  return run
}

// The library assumes English when not told, so ask the model which of the two languages it hears.
async function hindiOrEnglish(run, audio) {
  const ids = run.model.generation_config?.lang_to_id
  if (!ids) return undefined // an English-only model
  const { Tensor } = await import('@huggingface/transformers')
  const { input_features } = await run.processor(audio.subarray(0, 30 * 16000))
  const start = BigInt(run.model.generation_config.decoder_start_token_id)
  const { logits } = await run.model({ input_features, decoder_input_ids: new Tensor('int64', [start], [1, 1]) })
  const score = (l) => Number(logits.data[ids[`<|${l}|>`]] ?? -Infinity)
  // Spoken Hindi is often heard as Urdu.
  return Math.max(score('hi'), score('ur')) > score('en') ? 'hindi' : 'english'
}

process.parentPort.on('message', async ({ data: m }) => {
  const reply = (body) => process.parentPort.postMessage({ id: m.id, ...body })
  try {
    if (m.type === 'download') {
      await load(m.model, true, (progress) => reply({ progress }))
      return reply({ result: true })
    }
    const run = await load(m.model, false)
    const bytes = fs.readFileSync(m.pcm)
    const audio = new Float32Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.length / 4)).slice()
    // Real progress: Whisper hears the sound 30 s at a time, 20 s further each time, and marks the time as it writes.
    const seconds = audio.length / 16000
    let [chunk, far] = [0, 0]
    const report = (at) => {
      const done = Math.min(0.99, at / seconds)
      if (done >= far + 0.01) reply({ progress: (far = done) })
    }
    const begin = run.tokenizer.timestamp_begin
    const streamer = {
      put(tokens) { for (const token of tokens[0]) { const at = (Number(token) - begin) * 0.02; if (at >= 0 && at <= 30) report(chunk * 20 + at) } },
      end() { report(++chunk * 20) },
    }
    // Voice typing: Hindi or English, whichever the start of the recording sounds like.
    // If the check itself fails, Hindi, which was the default, is assumed.
    const spoken = m.language === 'auto' ? await hindiOrEnglish(run, audio).catch(() => 'hindi') : m.language
    const out = await run(audio, { streamer, return_timestamps: 'word', chunk_length_s: 30, stride_length_s: 5, ...(spoken && { language: spoken, task: m.translate ? 'translate' : 'transcribe' }) })
    const words = out.chunks
      .map((c) => ({ text: c.text.trim(), start: c.timestamp[0], end: c.timestamp[1] ?? c.timestamp[0] + 0.3 }))
      .filter((w) => w.text)
    reply({ result: words })
  } catch (e) {
    reply({ error: e.message })
  }
})
