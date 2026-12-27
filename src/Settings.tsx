import { setTheme, useTheme, type Theme } from './theme'
import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import KeyForm, { Ai33 } from './KeyForm'
import Installs from './Installs'

export type Config = { model: string; language: string; mcp: boolean; eleven: boolean; openrouter: boolean; ai33: boolean; deepgram: boolean; engine: Engine; command: string; json: string }
export type Engine = 'local' | 'deepgram' | 'ai33'
export type KeyChange = Partial<Config> & { elevenKey?: string; openrouterKey?: string; ai33Key?: string; deepgramKey?: string }
export const ENGINES: [Engine, string][] = [['local', 'This computer (Whisper)'], ['deepgram', 'Deepgram'], ['ai33', 'AI33 Pro']]
export type Model = { name: string; mb: number; ready: boolean }

export const LANGUAGES = ['hindi', 'english', 'urdu', 'punjabi', 'marathi', 'bengali', 'gujarati', 'tamil', 'telugu', 'kannada', 'malayalam', 'nepali', 'assamese', 'sindhi', 'sanskrit', 'spanish', 'french', 'german', 'italian', 'portuguese', 'dutch', 'russian', 'ukrainian', 'polish', 'swedish', 'greek', 'turkish', 'arabic', 'hebrew', 'persian', 'indonesian', 'vietnamese', 'thai', 'chinese', 'japanese', 'korean']

export default function Settings({ onClose }: { onClose(): void }) {
  const theme = useTheme()
  const dialog = useRef<HTMLDialogElement>(null)
  const [config, setConfig] = useState<Config | null>(null)
  const [models, setModels] = useState<Model[]>([])
  const [busy, setBusy] = useState<Record<string, number>>({})
  const [error, setError] = useState('')
  const [page, setPage] = useState<'tools' | 'transcription' | 'mcp' | 'keys'>('tools')
  const change = async (c: KeyChange) => setConfig(await window.api.setSettings(c))
  const refresh = async () => setModels(await window.api.models())

  useEffect(() => {
    dialog.current!.showModal()
    void refresh()
    void window.api.settings().then(setConfig)
    const stopProgress = window.api.onModelProgress((name, p) => setBusy((b) => ({ ...b, [name]: p })))
    const stopErrors = window.api.onMcpError((message) => setError(`MCP server: ${message}`))
    return () => { stopProgress(); stopErrors() }
  }, [])

  const download = async (name: string) => {
    setError('')
    setBusy((b) => ({ ...b, [name]: 0 }))
    try {
      await window.api.downloadModel(name)
      await change({ model: name })
    } catch (e) {
      setError(`Download failed: ${(e as Error).message}`)
    }
    setBusy(({ [name]: _, ...rest }) => rest)
    await refresh()
  }

  return (
    <dialog ref={dialog} className="settings" onClose={onClose}>
      <nav>
        <button className="back-app" onClick={onClose}><X /> Close settings</button>
        <h2>Settings</h2>
        <button aria-current={page === 'tools'} onClick={() => setPage('tools')}>AI tools</button>
        <button aria-current={page === 'transcription'} onClick={() => setPage('transcription')}>Transcription</button>
        <button aria-current={page === 'mcp'} onClick={() => setPage('mcp')}>MCP server</button>
        <button aria-current={page === 'keys'} onClick={() => setPage('keys')}>API keys</button>
      </nav>
      <section>
        <label className="appearance">Appearance{' '}
          <select aria-label="Appearance" value={theme} onChange={(e) => setTheme(e.target.value as Theme)}><option value="light">Light</option><option value="dark">Dark</option></select>
        </label>
      {page === 'tools' && <Installs />}
      {page === 'transcription' && <>
      <h3>Transcription</h3>
      <label>Transcribed by{' '}
        <select aria-label="Transcribed by" value={config?.engine ?? 'local'} onChange={(e) => change({ engine: e.target.value as Engine })}>
          {ENGINES.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      {config && config.engine !== 'local' && <p>The sound is sent to {config.engine === 'ai33' ? 'AI33 Pro' : 'Deepgram'} and uses your credits there{config[config.engine] ? '.' : ': add its key under API keys first.'} Translating still runs on this computer.</p>}
      <label>Spoken language{' '}
        <select value={config?.language ?? 'hindi'} onChange={(e) => change({ language: e.target.value })}>
          {LANGUAGES.map((l) => <option key={l} value={l}>{l[0].toUpperCase() + l.slice(1)}</option>)}
        </select>
      </label>
      <p>Models for this computer, downloaded from huggingface.co. Bigger is more accurate and slower. ".en" models are English only; "-hq" ones need 8 GB of memory or more.</p>
      <ul>
        {models.map((m) => (
          <li key={m.name}>
            <span><b>{m.name}</b> <small>about {m.mb >= 1000 ? `${(m.mb / 1000).toFixed(1)} GB` : `${m.mb} MB`}</small></span>
            {m.name in busy ? <progress value={busy[m.name]} />
              : m.ready ? (
                <>
                  <button disabled={config?.model === m.name} onClick={() => change({ model: m.name })}>{config?.model === m.name ? 'In use' : 'Use'}</button>
                  <button onClick={async () => { await window.api.deleteModel(m.name); await refresh() }}>Delete</button>
                </>
              ) : <button onClick={() => download(m.name)}>Download</button>}
          </li>
        ))}
      </ul>
      </>}
      {page === 'keys' && <>
      <h3>AI33 Pro (voices, music, images, sound effects, dubbing, speech to text)</h3>
      <Ai33 saved={!!config?.ai33} done={() => void window.api.settings().then(setConfig)} />
      <h3>Deepgram (speech to text)</h3>
      <p>Get a key at deepgram.com. The sound you transcribe with it is sent to Deepgram.</p>
      <KeyForm name="deepgram" label="Deepgram" saved={!!config?.deepgram} done={() => void window.api.settings().then(setConfig)} />
      <h3>ElevenLabs (voice-over and sound effects)</h3>
      <p>Get a key at elevenlabs.io. Used when there is no AI33 Pro key.</p>
      <KeyForm name="eleven" label="ElevenLabs" saved={!!config?.eleven} done={() => void window.api.settings().then(setConfig)} />
      <p>Keys are stored encrypted on this computer. An agent that runs code on it could still read them.</p>
      </>}
      {page === 'mcp' && <>
      <h3>MCP: let an AI agent edit this project</h3>
      <label><input type="checkbox" checked={!!config?.mcp} onChange={(e) => change({ mcp: e.target.checked })} /> Turn on the local MCP server</label>
      <p>Works with any AI app that speaks MCP. Anyone holding the token below can edit, import files and export from this app. It only listens on this computer.</p>
      {config?.command && (
        <>
          <h4>Any MCP client (paste into its config file)</h4>
          <code>{config.json}</code>
          <button onClick={() => window.api.copy(config.json)}>Copy config</button>
          <h4>Claude Code</h4>
          <code>{config.command}</code>
          <button onClick={() => window.api.copy(config.command)}>Copy command</button>
        </>
      )}
      </>}
      {error && <p role="alert">{error}</p>}
      </section>
    </dialog>
  )
}
