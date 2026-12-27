import { carrying } from './drag'
// The project's own files: folders, subtitles, search, filter, sort and grid or list view.
import { useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent, useEffect } from 'react'
import { ArrowDownUp, AudioLines, Captions, ChevronRight, Eye, EyeOff, Film, FolderPlus, Image, LayoutGrid, List, ListFilter, Plus, Search, Trash2, Link } from 'lucide-react'
import { make } from './Make'
import type { Asset, Project, Sub } from './project'
import { newId } from './timeline'
import { drag } from './drag'
import Menu from './Menu'

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export type PoolProps = {
  project: Project
  used: Set<string>
  selected: Set<string>
  folder: string // open folder, '' for the top level
  openFolder(id: string): void
  select(ids: Set<string>): void
  edit(change: (p: Project) => Project): void
  importFiles(): void
  addToTimeline(assets: Asset[]): void
  addSubtitles(subs: Sub[]): void
  removeAssets(ids: Set<string>): void
  transcribe(assets: Asset[]): void
  editSubs(subs: Sub[]): void
}

type Type = 'Video' | 'Audio' | 'Images' | 'Subtitles'
type Item = { id: string; name: string; folder?: string; type: Type; duration: number; thumb: string; asset?: Asset; sub?: Sub }
const TYPES: [Type, typeof Film][] = [['Video', Film], ['Audio', AudioLines], ['Images', Image], ['Subtitles', Captions]]
const SORTS = ['Date added', 'Name', 'Type', 'Duration'] as const
const stored = <T,>(key: string, fallback: T): T => JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback

// Several files are carried as one pile of their pictures, with how many there are.
function stackImage(e: React.DragEvent, count: number) {
  const pile = document.createElement('div')
  pile.className = 'drag-pile'
  const picture = e.currentTarget.querySelector('.thumb img')
  for (let i = Math.min(3, count) - 1; i >= 0; i--) {
    const card = pile.appendChild(document.createElement('span'))
    card.style.transform = `translate(${i * 6}px, ${i * -6}px)`
    if (picture && !i) card.appendChild(picture.cloneNode())
  }
  pile.appendChild(document.createElement('b')).textContent = String(count)
  document.body.appendChild(pile)
  e.dataTransfer.setDragImage(pile, 40, 30)
  setTimeout(() => pile.remove())
}

export default function MediaPool({ project, used, selected, folder, openFolder, select, edit, importFiles, addToTimeline, addSubtitles, removeAssets, transcribe, editSubs }: PoolProps) {
  const [search, setSearch] = useState('')
  const [view, setView] = useState(() => stored('pool-view', 'grid'))
  const [size, setSize] = useState(() => stored('pool-size', 96))
  const [sort, setSort] = useState<(typeof SORTS)[number]>(() => stored('pool-sort', 'Date added'))
  const [off, setOff] = useState(new Set<Type>())
  const [popup, setPopup] = useState<{ x: number; y: number; which: 'filter' | 'sort' } | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; folder?: string } | null>(null)
  const [renaming, setRenaming] = useState('')
  // The file under the pointer plays, after a moment so that passing over does not.
  const [peek, setPeek] = useState('')
  const wait = useRef(0)
  const still = () => { clearTimeout(wait.current); setPeek('') }
  const [band, setBand] = useState<{ left: number; top: number; width: number; height: number } | null>(null)
  const { assets, folders, subs = [] } = project
  const open = folders.find((f) => f.id === folder)
  const keep = <T,>(key: string, set: (v: T) => void) => (v: T) => { set(v); localStorage.setItem(key, JSON.stringify(v)) }

  const all: Item[] = [
    ...assets.map((a): Item => ({ id: a.id, name: a.name, folder: a.folder, type: a.image ? 'Images' : a.kind === 'video' ? 'Video' : 'Audio', duration: a.duration, thumb: a.thumb, asset: a })),
    ...subs.map((s): Item => ({ id: s.id, name: s.name, folder: s.folder, type: 'Subtitles', duration: (project.words[s.id] ?? s.lines)?.at(-1)?.end ?? 0, thumb: '', sub: s })),
  ]
  // Searching looks everywhere.
  const shown = all.filter((a) => !off.has(a.type) && (search ? a.name.toLowerCase().includes(search.toLowerCase()) : (a.folder ?? '') === (open?.id ?? '')))
  if (sort === 'Name') shown.sort((a, b) => a.name.localeCompare(b.name))
  if (sort === 'Type') shown.sort((a, b) => a.type.localeCompare(b.type))
  if (sort === 'Duration') shown.sort((a, b) => b.duration - a.duration)
  const chosen = all.filter((a) => selected.has(a.id))
  const media = chosen.flatMap((a) => a.asset ?? [])

  useEffect(() => {
    const all = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'a' || document.body.dataset.area !== 'pool' || (e.target as HTMLElement).matches('input, textarea, [contenteditable]')) return
      e.preventDefault()
      e.stopImmediatePropagation()
      select(new Set(shown.map((a) => a.id)))
    }
    addEventListener('keydown', all, true)
    return () => removeEventListener('keydown', all, true)
  })
  const file = (ids: Set<string>, into: string) => edit((p) => {
    const moved = <T extends { id: string }>(x: T) => (ids.has(x.id) ? { ...x, folder: into || undefined } : x)
    return { ...p, assets: p.assets.map(moved), subs: p.subs?.map(moved) }
  })
  const makeFolder = () => {
    const id = newId()
    edit((p) => ({ ...p, folders: [...p.folders, { id, name: `Folder ${p.folders.length + 1}` }] }))
    openFolder('')
    setRenaming(id)
  }
  const rename = (id: string, name: string) => {
    if (name.trim()) edit((p) => ({ ...p, folders: p.folders.map((f) => (f.id === id ? { ...f, name: name.trim() } : f)) }))
    setRenaming('')
  }
  const renameFile = (id: string, name: string) => {
    if (name.trim()) edit((p) => {
      const named = <T extends { id: string }>(x: T) => (x.id === id ? { ...x, name: name.trim() } : x)
      return { ...p, assets: p.assets.map(named), subs: p.subs?.map(named) }
    })
    setRenaming('')
  }
  const removeFolder = (id: string) => edit((p) => {
    const out = <T extends { folder?: string }>(x: T) => (x.folder === id ? { ...x, folder: undefined } : x)
    return { ...p, folders: p.folders.filter((f) => f.id !== id), assets: p.assets.map(out), subs: p.subs?.map(out) }
  })
  const add = (items: Item[]) => {
    const files = items.flatMap((a) => a.asset ?? [])
    if (files.length) addToTimeline(files)
    const lines = items.flatMap((a) => a.sub ?? [])
    if (lines.length) addSubtitles(lines)
  }
  const dropInto = (into: string) => ({
    onDragOver: (e: DragEvent) => e.dataTransfer.types.includes('asset') && e.preventDefault(),
    onDrop: (e: DragEvent) => {
      const ids = e.dataTransfer.getData('asset')
      if (!ids) return
      e.preventDefault()
      e.stopPropagation()
      file(new Set(ids.split(',')), into)
    },
  })

  const choose = (e: React.MouseEvent, id: string) => {
    if (e.ctrlKey || e.metaKey) {
      const next = new Set(selected)
      next.has(id) ? next.delete(id) : next.add(id)
      select(next)
    } else if (e.shiftKey && selected.size) {
      const ids = shown.map((x) => x.id)
      const from = ids.findIndex((x) => selected.has(x))
      const to = ids.indexOf(id)
      select(new Set(ids.slice(Math.min(from, to), Math.max(from, to) + 1)))
    } else select(new Set([id]))
  }
  // Drag over empty space to select with a box.
  const boxSelect = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('.asset')) return
    select(new Set())
    const area = e.currentTarget
    const [x0, y0] = [e.clientX, e.clientY]
    drag(
      (m) => {
        const r = { left: Math.min(x0, m.clientX), top: Math.min(y0, m.clientY), width: Math.abs(m.clientX - x0), height: Math.abs(m.clientY - y0) }
        setBand(r)
        const hit = [...area.querySelectorAll<HTMLElement>('.asset[data-id]')].filter((el) => {
          const b = el.getBoundingClientRect()
          return b.left < r.left + r.width && b.right > r.left && b.top < r.top + r.height && b.bottom > r.top
        })
        select(new Set(hit.map((el) => el.dataset.id!)))
      },
      () => setBand(null),
    )
  }
  const item = (label: string, run: () => void) => (
    <button key={label} role="menuitem" onClick={() => { run(); setMenu(null) }}>{label}</button>
  )
  const under = (which: 'filter' | 'sort') => (e: React.MouseEvent) => {
    const r = e.currentTarget.getBoundingClientRect()
    setPopup({ x: r.left, y: which === 'sort' ? r.top - 130 : r.bottom + 4, which })
  }

  return (
    <>
      <div className="row">
        <span className="stock-search"><Search /><input aria-label="Search project media" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} /></span>
        <button onClick={importFiles}><Plus /> Import</button>
        <button title="Download a video from a link" aria-label="From a link" onClick={() => make()}><Link /></button>
        <button title="New folder" aria-label="New folder" onClick={makeFolder}><FolderPlus /></button>
        <button title="Show or hide types" aria-label="Filter" aria-pressed={off.size > 0} onClick={under('filter')}><ListFilter /></button>
      </div>
      {open && (
        <nav className="crumbs" aria-label="Folder path">
          <button onClick={() => openFolder('')} {...dropInto('')}>Media Pool</button><ChevronRight /><span>{open.name}</span>
        </nav>
      )}
      <div
        className={`assets ${view}`}
        style={view === 'grid' ? { gridTemplateColumns: `repeat(auto-fill, minmax(${size}px, 1fr))` } : undefined}
        onPointerDown={boxSelect}
        onDoubleClick={(e) => !(e.target as HTMLElement).closest('.asset') && importFiles()}
      >
        {!open && !search && folders.map((f) => {
          const inside = all.filter((a) => a.folder === f.id)
          const cover = inside.find((a) => a.thumb)?.thumb
          return (
            <div
              key={f.id}
              className="asset folder"
              role="button"
              tabIndex={0}
              title="Double-click to open"
              onDoubleClick={() => renaming !== f.id && openFolder(f.id)}
              onKeyDown={(e) => e.key === 'Enter' && renaming !== f.id && openFolder(f.id)}
              onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, folder: f.id }) }}
              {...dropInto(f.id)}
            >
              <div className="thumb">{cover && <img src={cover} alt="" draggable={false} />}<small>{inside.length}</small></div>
              {renaming === f.id
                ? <input autoFocus aria-label="Folder name" defaultValue={f.name} onFocus={(e) => e.target.select()} onDoubleClick={(e) => e.stopPropagation()}
                    onBlur={(e) => rename(f.id, e.target.value)}
                    onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') rename(f.id, e.currentTarget.value); if (e.key === 'Escape') setRenaming('') }} />
                : <span>{f.name}</span>}
            </div>
          )
        })}
        {shown.map((a) => (
          <button
            key={a.id}
            data-id={a.id}
            className={`asset${selected.has(a.id) ? ' selected' : ''}`}
            title={`${a.name}\nClick to preview. Double-click or drag to add to the timeline`}
            draggable
            onPointerEnter={() => { clearTimeout(wait.current); wait.current = window.setTimeout(() => setPeek(a.id), 250) }}
            onPointerLeave={still}
            onPointerDown={still}
            onDragStart={(e) => {
              still()
              carrying.range = undefined
              carrying.ids = selected.has(a.id) ? [...selected] : [a.id]
              e.dataTransfer.setData('asset', carrying.ids.join(','))
              if (carrying.ids.length > 1) stackImage(e, carrying.ids.length)
            }}
            onDragEnd={() => { carrying.ids = [] }}
            onClick={(e) => choose(e, a.id)}
            onDoubleClick={() => add([a])}
            onContextMenu={(e) => {
              e.preventDefault()
              if (!selected.has(a.id)) select(new Set([a.id]))
              setMenu({ x: e.clientX, y: e.clientY })
            }}
          >
            <div className="thumb">
              {a.thumb ? <img src={a.thumb} alt="" draggable={false} /> : a.sub ? <Captions /> : <AudioLines />}
              {peek === a.id && a.asset && (a.type === 'Video' ? <video src={a.asset.url} autoPlay loop playsInline /> : a.type === 'Audio' && <audio src={a.asset.url} autoPlay loop />)}
              {a.type !== 'Images' && <small>{clock(a.duration)}</small>}
              {used.has(a.id) && <small className="added">✓</small>}
            </div>
            {renaming === a.id
              ? <input autoFocus aria-label="File name" defaultValue={a.name} onFocus={(e) => e.target.select()} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
                  onBlur={(e) => renameFile(a.id, e.target.value)}
                  onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') renameFile(a.id, e.currentTarget.value); if (e.key === 'Escape') setRenaming('') }} />
              : <span>{a.name}</span>}
          </button>
        ))}
        {!shown.length && (open || !folders.length) && <p>{off.size && all.length ? 'Everything here is filtered out.' : 'Double-click to import, or drop video, music, images and .srt files here.'}</p>}
      </div>
      <footer className="pool-foot">
        <button title="Grid view" aria-label="Grid view" aria-pressed={view === 'grid'} onClick={() => keep('pool-view', setView)('grid')}><LayoutGrid /></button>
        <button title="List view" aria-label="List view" aria-pressed={view === 'list'} onClick={() => keep('pool-view', setView)('list')}><List /></button>
        <input type="range" aria-label="Thumbnail size" min={64} max={200} value={size} disabled={view !== 'grid'} onChange={(e) => keep('pool-size', setSize)(+e.target.value)} />
        <button title={`Sort: ${sort}`} aria-label="Sort" onClick={under('sort')}><ArrowDownUp /></button>
        <button className="bin" title="Remove from the project (files stay on disk)" aria-label="Remove" disabled={!chosen.length} onClick={() => removeAssets(selected)}><Trash2 /></button>
      </footer>
      {band && <div className="band" style={band} />}
      {popup && (
        <Menu x={popup.x} y={popup.y} onClose={() => setPopup(null)}>
          {popup.which === 'sort' ? SORTS.map((s) => (
            <button key={s} role="menuitemradio" aria-checked={sort === s} onClick={() => { keep('pool-sort', setSort)(s); setPopup(null) }}>{sort === s ? '✓ ' : ''}{s}</button>
          )) : <>
            <button role="menuitem" disabled={!off.size} onClick={() => setOff(new Set())}>Show all</button>
            {TYPES.map(([type, Icon]) => {
              const count = all.filter((a) => a.type === type).length
              return (
                <button key={type} role="menuitemcheckbox" aria-checked={!off.has(type)} className="filter-row"
                  onClick={() => { const next = new Set(off); next.has(type) ? next.delete(type) : next.add(type); setOff(next) }}>
                  {off.has(type) ? <EyeOff /> : <Eye />}<Icon /> {type} <kbd>{count}</kbd>
                </button>
              )
            })}
          </>}
        </Menu>
      )}
      {menu && (
        <Menu x={menu.x} y={menu.y} onClose={() => setMenu(null)}>
          {menu.folder ? (
            <>
              {item('Open', () => openFolder(menu.folder!))}
              {item('Rename', () => setRenaming(menu.folder!))}
              {item('Delete folder (keeps the files)', () => removeFolder(menu.folder!))}
            </>
          ) : (
            <>
              {item('Add to timeline', () => add(chosen))}
              {chosen.length === 1 && item('Rename', () => setRenaming(chosen[0].id))}
              {media.length === 1 && item('Show in folder', () => void window.api.reveal(media[0].path))}
              {media.length > 0 && item('Copy path', () => void window.api.copy(media.map((a) => a.path).join('\n')))}
              {chosen.some((a) => a.sub) && item('Edit words', () => editSubs(chosen.flatMap((a) => a.sub ?? [])))}
              {media.some((a) => a.hasAudio) && item('Transcribe', () => transcribe(media))}
              {folders.filter((f) => f.id !== open?.id).map((f) => item(`Move to ${f.name}`, () => file(selected, f.id)))}
              {open && item('Move out of folder', () => file(selected, ''))}
              {item('Delete from project (file stays on disk)', () => removeAssets(selected))}
            </>
          )}
        </Menu>
      )}
    </>
  )
}
