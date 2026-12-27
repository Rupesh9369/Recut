import { useEffect, useState } from 'react'
import { SlidersHorizontal, ArrowUp, ChevronDown, Clapperboard, FileInput, Folder, House, Layers, Pencil, Plug, Plus, Trash2 } from 'lucide-react'
import Settings from './Settings'
import { AGENT_NAMES, AgentMenu, LOGOS, NO_AI, Popup, useAgents, useClose } from './AgentBar'
import Assets from './Assets'
import { importPremiere } from './premiere'
import { makeProject, deleteProject, projects, renameProject } from './project'
import { openRecut } from './recut'
import { ask } from './ask'
import SequenceForm from './SequenceForm'

const NAV = [[House, 'Home'], [Folder, 'Projects'], [Layers, 'My Assets'], [Plug, 'Connectors']] as const
const IDEAS = [
  ['Add captions', 'Add captions to my video.'],
  ['Talking head edit', 'Edit my talking-head video: cut the pauses, add captions and a title.'],
  ['Product ad', 'Make a short product ad from my footage with bold titles.'],
  ['Long video to short', 'Cut my long video down to the best 45 seconds.'],
]

export default function Dashboard({ open }: { open(id: string): void }) {
  const [list, setList] = useState(projects)
  const [creating, setCreating] = useState(false)
  const [renaming, setRenaming] = useState('')
  const [error, setError] = useState('')
  const [page, setPage] = useState('Home')
  const [prompt, setPrompt] = useState('')
  const [files, setFiles] = useState<string[]>([])
  const [popup, setPopup] = useState<DOMRect | null>(null)
  const [settings, setSettings] = useState(false)
  const [menu, setMenu] = useState<{ x: number; y: number; p: { id: string; name: string } } | null>(null)
  const closePopup = useClose(setPopup)
  const { agents, ai, set, refresh } = useAgents()
  const model = agents.find((a) => a.id === ai.agent)?.models.find((m) => m.id === ai.model)
  const make = (name: string, settings: Parameters<typeof makeProject>[1] = { ratio: 'auto', fps: 30, rate: 48000 }) => void makeProject(name, settings).then((made) => {
    if (made) return open(made)
    // Cancelled: the waiting request must not turn up in some other project.
    sessionStorage.removeItem('first-prompt')
    sessionStorage.removeItem('first-files')
  }, () => setError('Could not create the project.'))
  // The request and footage wait in the new project's chat box; nothing is sent until Send is pressed there.
  const start = () => {
    if (!prompt.trim() && !files.length) return
    sessionStorage.setItem('first-prompt', prompt.trim())
    sessionStorage.setItem('first-files', JSON.stringify(files))
    make(prompt.trim().slice(0, 40) || `Project ${list.length + 1}`)
  }
  const use = (text: string, path?: string) => {
    if (text) setPrompt(text)
    if (path) setFiles((now) => [...new Set([...now, path])])
    setPage('Home')
  }
  const fromPremiere = async () => {
    const [file] = await window.api.pickPremiere()
    if (!file) return
    setError('Importing...')
    try { open((await importPremiere(file.path)).id) } catch (e) { setError((e as Error).message) }
  }
  const remove = (p: { id: string; name: string }) => void ask(`Delete "${p.name}"? This cannot be undone. Your video files and saved .recut files stay on disk.`, 'Delete', true).then((yes) => { if (yes) { deleteProject(p.id); setList(projects()) } })
  // An AI agent can only edit an open project.
  useEffect(() => window.api.onMcpCall((id) => window.api.mcpReply(id, false, 'Open a project in Recut first.')), [])
  return (
    <div className="dashboard">
      <nav aria-label="Main">
        <div className="brand"><h1><button title="Home" onClick={() => setPage('Home')}><img src="./logo.svg" alt="" width="28" height="28" /> Recut</button></h1>{agents.filter((a) => a.signedIn).map((a) => <img key={a.id} className="logo" src={LOGOS[a.id]} alt={a.name} title={`${a.name} is signed in`} />)}</div>
        {NAV.map(([Icon, name]) => <button key={name} aria-current={page === name ? 'page' : undefined} onClick={() => setPage(name)}><Icon /> {name}</button>)}
        <button onClick={() => setSettings(true)}><SlidersHorizontal /> Settings</button>
        {settings && <Settings onClose={() => setSettings(false)} />}
        {!!list.length && <h2>Recents</h2>}
        {list.slice(0, 8).map((p) => <button key={p.id} className="recent" onClick={() => open(p.id)} onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, p }) }}>{p.name}</button>)}
      </nav>
      <div className="home">
        <div className="home-top">
          {page === 'Projects' && <button onClick={() => void fromPremiere()}><FileInput /> Import from Premiere</button>}
          <button onClick={() => void openRecut().then((id) => id && open(id), (e) => setError((e as Error).message.replace(/^.*?Error: /, '')))}><FileInput /> Open .recut</button>
          {<button onClick={() => setCreating(true)}><Plus /> Custom size</button>}
          <button onClick={() => make(`Project ${list.length + 1}`)}><Plus /> Blank project</button>
        </div>
        {error && <p role="alert">{error}</p>}
        {page === 'Home' && (
          <>
            <div className="hero">
              <h2>What do you want to create today?</h2>
              <form className="prompt" onSubmit={(e) => { e.preventDefault(); start() }}>
                {!!files.length && <div className="chips">{files.map((f) => <span key={f} className="chip"><span>{f.split(/[\\/]/).pop()}</span><button type="button" aria-label="Remove" onClick={() => setFiles(files.filter((x) => x !== f))}>×</button></span>)}</div>}
                <textarea aria-label="Describe your video" placeholder="Describe the video you want, or add footage and say how to edit it..." value={prompt} onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); start() } }} />
                <div className="prompt-row">
                  <button type="button" title="Add footage" aria-label="Add footage" onClick={() => void window.api.pick().then((more) => setFiles((now) => [...new Set([...now, ...more])]))}><Plus /></button>
                  <span className="spacer" />
                  <button type="button" className="agent" title="Agent and model" onClick={(e) => { setPopup(e.currentTarget.getBoundingClientRect()); refresh() }}>
                    <img className="logo" src={LOGOS[ai.agent]} alt="" /> {model?.id ? model.name : AGENT_NAMES[ai.agent]} <small>{ai.effort}</small><ChevronDown />
                  </button>
                  <button className="send" aria-label="Start" disabled={!prompt.trim() && !files.length}><ArrowUp /></button>
                </div>
              </form>
              <div className="ideas">{IDEAS.map(([name, text]) => <button key={name} onClick={() => setPrompt(text)}>{name}</button>)}</div>
            </div>
            {/* Editing needs no account of ours: the AI works through the user's own sign-in. */}
            {agents.length > 0 && !agents.some((a) => a.signedIn) && (
              <div className="agent-logins">
                <h3>{agents.some((a) => a.installed) ? 'Sign in' : 'Set up AI'}</h3>
                {!agents.some((a) => a.installed) && <p>{NO_AI}</p>}
                {agents.filter((a) => a.installed && ['claude', 'codex', 'antigravity'].includes(a.id)).map((a) => (
                  <div key={a.id}><img className="logo" src={LOGOS[a.id]} alt="" width="18" height="18" /><span>{a.name}</span>
                    <button onClick={() => void window.api.agentLogin(a.id).then(() => setTimeout(refresh, 8000))}>Sign in</button>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
        {page === 'My Assets' && <Assets use={(path) => use('', path)} />}
        {page === 'Connectors' && <div className="hero"><h2>Connectors</h2><p>Coming soon.</p></div>}
        {page === 'Projects' && (
          <>
            <h3>Projects</h3>
            {!list.length && <p>No projects yet.</p>}
      <ul>
        {list.map((p) => (
          <li key={p.id}>
            <button className="open" onClick={() => open(p.id)}>
              <span className="thumb">{p.thumb ? <img src={p.thumb} alt="" /> : <Clapperboard />}</span>
              {renaming !== p.id && <b>{p.name}</b>}
              <small>{new Date(p.updated).toLocaleString()}</small>
            </button>
            {renaming === p.id && (
              <input autoFocus aria-label="Project name" defaultValue={p.name} onFocus={(e) => e.target.select()}
                onBlur={(e) => { const name = e.target.value.trim(); if (name) renameProject(p.id, name); setList(projects()); setRenaming('') }}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
            )}
            <span className="tools-row">
              <button title={`Rename ${p.name}`} onClick={() => setRenaming(p.id)}><Pencil /></button>
              <button title={`Delete ${p.name}`} onClick={() => remove(p)}><Trash2 /></button>
            </span>
          </li>
        ))}
      </ul>
          </>
        )}
        {popup && <Popup from={popup} onClose={closePopup}>{(side) => <AgentMenu side={side} agents={agents} ai={ai} set={set} refresh={refresh} />}</Popup>}
      </div>
      {menu && (
        <div className="recent-menu" onPointerDown={() => setMenu(null)} onContextMenu={(e) => { e.preventDefault(); setMenu(null) }}>
          <div className="menu" style={{ left: menu.x, top: Math.min(menu.y, innerHeight - 90) }} onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && setMenu(null)}>
            <button autoFocus onClick={() => { setMenu(null); open(menu.p.id) }}><Folder /> Open</button>
            <button onClick={() => { setMenu(null); remove(menu.p) }}><Trash2 /> Delete</button>
          </div>
        </div>
      )}
      {creating && (
        <SequenceForm title="New project" withName initial={{ name: `Project ${list.length + 1}`, width: 1920, height: 1080, fps: 30, rate: 48000 }}
          onClose={() => setCreating(false)}
          onSave={(s) => { setCreating(false); make(s.name, { ratio: `${s.width}x${s.height}`, fps: s.fps, rate: s.rate }) }} />
      )}
    </div>
  )
}
