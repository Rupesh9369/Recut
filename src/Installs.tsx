// Install the AI tools and helpers with one click, sign in, and fetch Ollama models.
import { useCallback, useEffect, useState } from 'react'

export type Install = { id: string; name: string; group: 'agent' | 'helper'; about: string; page: string; installed: boolean; auto: boolean }

// What is being installed now, kept here so that closing a menu does not lose it.
const busy = new Map<string, string>()
const failed = new Map<string, string>()
const changed = () => dispatchEvent(new Event('tools-busy'))

function start(id: string, work: () => Promise<void>) {
  busy.set(id, 'Starting...')
  failed.delete(id)
  changed()
  void work().then(() => dispatchEvent(new Event('tools-changed')), (e) => failed.set(id, (e as Error).message.replace(/^.*?Error: /, ''))).finally(() => { busy.delete(id); changed() })
}

function useBusy() {
  const [, tick] = useState(0)
  useEffect(() => {
    const again = () => tick((n) => n + 1)
    const stop = window.api.onToolProgress((id, line) => { if (busy.has(id)) { busy.set(id, line); again() } })
    addEventListener('tools-busy', again)
    return () => { stop(); removeEventListener('tools-busy', again) }
  }, [])
}

export function InstallButton({ id }: { id: string }) {
  useBusy()
  const line = busy.get(id)
  return (
    <button className="pill" disabled={line !== undefined} title={failed.get(id) ?? line ?? "Runs the maker's own installer"} onClick={() => start(id, () => window.api.installTool(id))}>
      {line !== undefined ? 'Installing...' : failed.has(id) ? 'Retry' : 'Install'}
    </button>
  )
}

const MODELS = ['qwen3:4b', 'qwen3:8b', 'llama3.2:3b', 'gemma3:4b', 'gpt-oss:20b']

export default function Installs() {
  useBusy()
  const [tools, setTools] = useState<Install[]>([])
  const [signed, setSigned] = useState<Record<string, boolean> | null>(null)
  const [model, setModel] = useState(MODELS[0])
  const [pulled, setPulled] = useState('')
  const load = useCallback(() => {
    void window.api.tools().then(setTools)
    void window.api.agentList().then((a) => setSigned(Object.fromEntries(a.map((x) => [x.id, x.signedIn]))))
  }, [])
  useEffect(() => {
    load()
    addEventListener('tools-changed', load)
    addEventListener('focus', load)
    return () => { removeEventListener('tools-changed', load); removeEventListener('focus', load) }
  }, [load])
  const row = (t: Install) => (
    <li key={t.id}>
      <span><b>{t.name}</b> <small>{busy.get(t.id) ?? failed.get(t.id) ?? t.about}</small></span>
      {t.installed
        ? <>{t.group === 'agent' && signed && !signed[t.id] ? <button onClick={() => void window.api.agentLogin(t.id)}>{t.id === 'ollama' ? 'Start' : 'Sign in'}</button> : <small>{t.group !== 'agent' ? 'Installed' : signed ? 'Ready' : 'Checking...'}</small>}</>
        : t.auto && <InstallButton id={t.id} />}
      {!t.installed && <button onClick={() => window.open(t.page)}>Website</button>}
    </li>
  )
  const pulling = busy.get('ollama-pull')
  return (
    <>
      <h3>AI tools</h3>
      <p>Install runs the maker's own installer and accepts its terms. You sign in with your own account; Recut never sees your password.</p>
      <ul>{tools.filter((t) => t.group === 'agent').map(row)}</ul>
      <h3>Helpers</h3>
      <ul>{tools.filter((t) => t.group === 'helper').map(row)}</ul>
      <h3>Ollama models</h3>
      <p>Downloaded by Ollama to this computer. They are large: several GB each.</p>
      <label>
        <input aria-label="Model name" list="ollama-models" value={model} onChange={(e) => setModel(e.target.value)} />
        <datalist id="ollama-models">{MODELS.map((m) => <option key={m} value={m} />)}</datalist>{' '}
        <button disabled={pulling !== undefined || !model.trim()} onClick={() => { setPulled(model); start('ollama-pull', () => window.api.ollamaPull(model.trim())) }}>Download</button>
      </label>
      {pulled && <p>{pulling ?? failed.get('ollama-pull') ?? `${pulled} is ready.`}</p>}
    </>
  )
}
