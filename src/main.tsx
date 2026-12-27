import './fonts'
import { scrubNumbers } from './scrub'
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import Dashboard from './Dashboard'
import Intro from './Intro'
import './style.css'
import { startTheme } from './theme'
if (/Mac/.test(navigator.platform)) document.documentElement.classList.add('mac') // room for the window buttons
// Fonts of the caption looks and motion graphic templates.

// Asks once per start whether a newer version is out.
function Update() {
  const [next, setNext] = useState<Awaited<ReturnType<typeof window.api.updateCheck>>>(null)
  useEffect(() => void window.api.updateCheck().then(setNext), [])
  if (!next) return null
  // A version that must be replaced stays on screen, but blocks nothing: work can still be saved and exported.
  return (
    <dialog key={String(next.required)} ref={(d) => { if (d && !d.open) d[next.required ? 'show' : 'showModal']() }} className={next.required ? 'update required' : 'update'} aria-label="Update available" onClose={() => setNext(null)}>
      <h3>New version available: Recut {next.version}</h3>
      {next.required && <p>This version is no longer supported. Save or export your work, then update.</p>}
      {next.notes && <p>{next.notes}</p>}
      <form method="dialog">
        {!next.required && <button>Later</button>}
        {next.url && <button type="button" className="primary" onClick={() => window.api.updateOpen(next.url)}>Download</button>}
      </form>
    </dialog>
  )
}

function Root() {
  const [id, setId] = useState('')
  const [intro, setIntro] = useState(true)
  const screen = id ? <App key={id} id={id} onExit={() => setId('')} onOpen={setId} /> : <><div className="winbar">Recut</div><Dashboard open={setId} /></>
  return <>{screen}{intro && <Intro done={() => setIntro(false)} />}</>
}

// The hidden window that renders a motion graphic template loads this page with ?template=.
const query = new URLSearchParams(location.search)
if (query.has('template')) void import('./Templates').then((m) => m.renderFrames(query.get('template')!, JSON.parse(query.get('props') ?? '{}')))
else {
  scrubNumbers()
  startTheme()
  createRoot(document.getElementById('root')!).render(<><Root /><Update /></>)
}

