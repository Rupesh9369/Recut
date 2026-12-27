// The screen a project opens on: projects on the left, the chat in the middle, the video on the right.
// The full editor is the same app behind "Edit timeline".
import { Folder, LayoutGrid, Library, MapPin, MousePointer2, MoveHorizontal, SquareDashedMousePointer, X, Moon, Plus, SlidersHorizontal, Sun, Trash2 } from 'lucide-react'
import { makeProject, deleteProject, projects, renameProject } from './project'

import { useState } from 'react'
import { ask } from './ask'
import type { Theme } from './theme'
import MediaFolders from './MediaFolders'
import Menu from './Menu'
import { timecode, type Mark } from './TimelineView'

// Opening a project builds the screen anew; the list stays where it was scrolled.
let scrolled = 0
// The list gets its final height only after the rest of the side bar is drawn.
const keepPlace = (el: HTMLDivElement | null) => {
  if (!el) return
  const want = scrolled
  const back = new ResizeObserver(() => {
    if (el.scrollHeight - el.clientHeight < want) return
    el.scrollTop = want
    back.disconnect()
  })
  back.observe(el)
  return () => back.disconnect()
}

const ago = (then: number) => {
  const minutes = Math.floor((Date.now() - then) / 60000)
  return minutes < 1 ? 'Now' : minutes < 60 ? `${minutes}m` : minutes < 1440 ? `${Math.floor(minutes / 60)}h` : `${Math.floor(minutes / 1440)}d`
}

export function ProjectList({ id, open, renamed }: { id: string; open(id: string): void; renamed?(id: string, name: string): void }) {
  const [, redraw] = useState(0)
  const [menu, setMenu] = useState<{ x: number; y: number; p: { id: string; name: string } } | null>(null)
  const [renaming, setRenaming] = useState('')
  const rename = (other: string, value: string) => {
    const name = value.trim()
    if (name) { renameProject(other, name); renamed?.(other, name) }
    setRenaming('')
  }
  const remove = async (p: { id: string; name: string }) => {
    if (!await ask(`Delete "${p.name}"? This cannot be undone. Your video files and saved .recut files stay on disk.`, 'Delete', true)) return
    deleteProject(p.id)
    // The open project is gone: back to Home.
    if (p.id === id) open('')
    else redraw((n) => n + 1)
  }
  return (
    <div className="studio-recent" ref={keepPlace} onScroll={(e) => { scrolled = e.currentTarget.scrollTop }}>
      {projects().slice(0, 30).map((p) => (
        <div key={p.id} className="recent-row" onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, p }) }}>
          {renaming === p.id ? (
            <input autoFocus aria-label="Project name" defaultValue={p.name} onFocus={(e) => e.target.select()} onBlur={(e) => rename(p.id, e.target.value)}
              onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') e.currentTarget.value = p.name; if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur() }} />
          ) : (
            <button aria-current={p.id === id || undefined} onClick={() => p.id !== id && open(p.id)}>
              <Folder /><span>{p.name}</span><small>{ago(p.updated)}</small>
            </button>
          )}
          <button className="del" title={`Delete ${p.name}`} aria-label={`Delete ${p.name}`} onClick={() => void remove(p)}><Trash2 /></button>
        </div>
      ))}
      {menu && (
        <Menu x={menu.x} y={menu.y} onClose={() => setMenu(null)}>
          <button role="menuitem" onClick={() => { setRenaming(menu.p.id); setMenu(null) }}>Rename</button>
          <button role="menuitem" onClick={() => { setMenu(null); void remove(menu.p) }}>Delete</button>
        </Menu>
      )}
    </div>
  )
}

export function StudioSide({ id, open, renamed, library, home, settings, theme, setTheme, fail, use, files }: { id: string; open(id: string): void; renamed(id: string, name: string): void; library(): void; home(): void; use(path: string): void; files: unknown; settings(): void; theme: Theme; setTheme(t: Theme): void; fail(message: string): void }) {
  const list = projects()
  const create = () => void makeProject(`Video ${list.length + 1}`, { ratio: 'auto', fps: 30, rate: 48000 })
    .then((made) => { if (made) open(made) }, () => fail('Could not create the project.'))
  return (
    <nav className="studio-side" aria-label="Projects">
      <button className="app-mark" title="Home" onClick={home}><img src="./logo.svg" alt="" width="24" height="24" /> Recut</button>
      <button onClick={create}><Plus /> New video</button>
      <button onClick={library}><Library /> Library</button>
      <button onClick={home}><LayoutGrid /> Home</button>
      <h5 className="projects-head">Projects <button title="New project" aria-label="New project" onClick={create}><Plus /></button></h5>
      <ProjectList id={id} open={open} renamed={renamed} />
      <MediaFolders title="Media" use={use} changed={files} />
      <footer>
        <button title="Settings" aria-label="Settings" onClick={settings}><SlidersHorizontal /></button>
        <button title={theme === 'light' ? 'Dark' : 'Light'} aria-label="Light or dark" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>{theme === 'light' ? <Moon /> : <Sun />}</button>
      </footer>
    </nav>
  )
}

// Beside the video: how to point at something, and the list of what was marked with a note for each.
export function StudioMarks({ t, duration, fps, seek, marks, annotating, area, pick, mark, write, remove }: { t: number; duration: number; fps: number; seek(t: number): void; marks: Mark[]; annotating: boolean; area: boolean; pick(on: boolean, area: boolean): void; mark(at: number, to?: number): void; write(id: string, note: string): void; remove(id: string): void }) {
  const [from, setFrom] = useState<number | null>(null)
  const range = () => {
    if (from === null) return setFrom(t)
    if (Math.abs(t - from) > 0.05) mark(Math.min(from, t), Math.max(from, t))
    else mark(t)
    setFrom(null)
  }
  const tool = (label: string, pressed: boolean, Icon: typeof MapPin, title: string, run: () => void) => (
    <button aria-pressed={pressed} title={title} disabled={!duration} onClick={run}><Icon /><small>{label}</small></button>
  )
  return (
    <>
      <div className="mark-tools" role="toolbar" aria-label="Mark the video">
        {tool('Select', !annotating && from === null, MousePointer2, 'Select', () => { setFrom(null); pick(false, false) })}
        {tool('Point', annotating && !area, MapPin, 'Click the video to mark a spot', () => pick(true, false))}
        {tool('Area', annotating && area, SquareDashedMousePointer, 'Drag a box on the video', () => pick(true, true))}
        {tool(from === null ? 'Time' : 'End', from !== null, MoveHorizontal, 'Press at the start, move, press again at the end. Twice in one place marks that moment.', range)}
      </div>
      {!!marks.length && (
        <aside className="marks" aria-label="Marks">
          <h5>Marks <small>{marks.length}</small></h5>
          {marks.map((m, i) => (
            <div key={m.id}>
              <button className="shot" title="Go to this moment" onClick={() => seek(m.t)}>{m.thumb && <img src={m.thumb} alt="" />}</button>
              <span><b>{i + 1}</b> {m.w !== undefined ? 'Area' : m.x !== undefined ? 'Point' : m.to !== undefined ? 'Range' : 'Moment'}</span>
              <input aria-label={`Note ${i + 1}`} placeholder="What to change here" value={m.note ?? ''} onChange={(e) => write(m.id, e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
              <small>{timecode(m.t, fps)}{m.to === undefined ? '' : ` - ${timecode(m.to, fps)}`}</small>
              <button className="del" title={`Remove mark ${i + 1}`} aria-label={`Remove mark ${i + 1}`} onClick={() => remove(m.id)}><X /></button>
            </div>
          ))}
        </aside>
      )}
    </>
  )
}

type Cut = { id: string; name: string }

// Under the small timeline: the timelines (each AI edit is one).
export function StudioScrub({ timelines, active, show, add, remove }: { timelines: Cut[]; active: string; show(id: string): void; add(): void; remove(id: string): void }) {
  return (
    <div className="studio-scrub">
      <div className="studio-cuts">
        {timelines.map((s) => (
          <span key={s.id}>
            <button aria-pressed={s.id === active} title={s.name} onClick={() => show(s.id)}>{s.name}</button>
            {timelines.length > 1 && <button aria-label={`Delete ${s.name}`} title={`Delete ${s.name} (Ctrl+Z undoes)`} onClick={() => remove(s.id)}>×</button>}
          </span>
        ))}
        <button className="add-cut" title="New blank timeline" aria-label="New blank timeline" onClick={add}><Plus /></button>
      </div>
    </div>
  )
}
