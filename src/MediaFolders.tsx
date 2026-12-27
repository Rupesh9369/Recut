// Folders of thumbnails, shared by My Assets on Home and the media list beside the studio.
import { useEffect, useMemo, useState, type DragEvent } from 'react'
import { ChevronRight, Folder, FolderPlus, Link, Music, Plus, Trash2, X } from 'lucide-react'
import { addTo, folders, forget, keepMine, mine, names, rename, takeFrom } from './assetFolders'
import Menu from './Menu'
import { make } from './Make'
import { ask } from './ask'
import type { Probed } from './media'

// A thumbnail is read from the file once a run.
const seen = new Map<string, Probed | null>()

export default function MediaFolders({ use, title, changed }: { use(path: string): void; title: string; changed?: unknown }) {
  const [edits, setEdits] = useState(0)
  const redraw = () => setEdits((n) => n + 1)
  const list = useMemo(folders, [edits, changed])
  const [open, setOpen] = useState<Set<string>>(() => new Set(['recent']))
  const [naming, setNaming] = useState(false)
  const [, setRead] = useState(0)
  const [menu, setMenu] = useState<{ x: number; y: number; path: string } | null>(null)
  const [renaming, setRenaming] = useState('')
  const called = names()
  const wanted = list.filter((f) => open.has(f.id)).flatMap((f) => f.paths).filter((p) => !seen.has(p))
  useEffect(() => {
    if (!wanted.length) return
    void window.api.probe(wanted).then((found) => {
      for (const p of wanted) seen.set(p, null)
      for (const a of found as Probed[]) seen.set(a.path, a)
      setRead((n) => n + 1)
    })
  }, [wanted.join('|')])
  const toggle = (id: string) => setOpen((now) => { const next = new Set(now); if (!next.delete(id)) next.add(id); return next })
  const add = async (folder: string, paths?: string[]) => {
    const more = paths ?? await window.api.pick()
    if (!more.length) return
    addTo(folder, more)
    setOpen((now) => new Set(now).add(folder.startsWith('m:') ? folder : 'loose'))
    redraw()
  }
  // Files dragged in from the computer, or a tile dragged from another folder.
  const dropped = (folder: string) => ({
    onDragOver: (e: DragEvent) => { if (e.dataTransfer.types.some((t) => t === 'Files' || t === 'asset-path')) { e.preventDefault(); e.stopPropagation() } },
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
      const path = e.dataTransfer.getData('asset-path')
      void add(folder, path ? [path] : [...e.dataTransfer.files].map(window.api.pathOf).filter(Boolean))
    },
  })
  const item = (label: string, run: () => void) => <button key={label} role="menuitem" onClick={() => { setMenu(null); run() }}>{label}</button>
  const named = (path: string, name: string) => {
    if (name.trim()) rename(path, name.trim())
    setRenaming('')
    redraw()
  }
  const bin = async (path: string) => {
    if (!await ask(`Move "${path.split(/[\\/]/).pop()}" to the Recycle Bin? Projects that use this file will lose it.`, 'Delete', true)) return
    await window.api.trash(path)
    forget(path)
    seen.delete(path)
    redraw()
  }
  const create = (name: string) => {
    setNaming(false)
    if (!name || mine().some((f) => f.name === name)) return
    keepMine([...mine(), { name, paths: [] }])
    setOpen((now) => new Set(now).add(`m:${name}`))
    redraw()
  }
  const drop = async (name: string) => {
    if (!await ask(`Delete the folder "${name}"? The files in it stay on your computer.`, 'Delete', true)) return
    keepMine(mine().filter((f) => f.name !== name))
    redraw()
  }
  return (
    <section className="media-folders" aria-label={title}>
      <header>
        <h5>{title}</h5>
        <button title="Video from a link" aria-label="Video from a link" onClick={() => make()}><Link /></button>
        <button title="New folder" aria-label="New folder" onClick={() => setNaming(true)}><FolderPlus /></button>
        <button title="Add files" aria-label="Add files" onClick={() => void add('loose')}><Plus /></button>
      </header>
      <div className="media-list">
        {naming && <input autoFocus aria-label="Folder name" placeholder="Folder name" maxLength={60} onBlur={(e) => create(e.target.value.trim())}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = ''; e.currentTarget.blur() } }} />}
        {list.map((f) => (
          <div key={f.id} {...(f.kind === 'mine' || f.kind === 'loose' ? dropped(f.id) : {})}>
            <div className="folder-row">
              <button aria-expanded={open.has(f.id)} onClick={() => toggle(f.id)}><ChevronRight /><Folder /><span>{f.name}</span><small>{f.paths.length}</small></button>
              {f.kind === 'mine' && <>
                <button className="act" title={`Add files to ${f.name}`} aria-label={`Add files to ${f.name}`} onClick={() => void add(f.id)}><Plus /></button>
                <button className="act" title={`Delete folder ${f.name}`} aria-label={`Delete folder ${f.name}`} onClick={() => void drop(f.name)}><Trash2 /></button>
              </>}
            </div>
            {open.has(f.id) && (
              <ul>
                {f.paths.map((path) => {
                  const a = seen.get(path)
                  const name = called[path] ?? path.split(/[\\/]/).pop()!
                  if ((a?.kind as string) === 'subtitle') return null
                  return (
                    <li key={path} title={a === null ? `${name} (file not found)` : name} onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, path }) }}>
                      {renaming === path ? <input autoFocus aria-label="File name" defaultValue={name} onFocus={(e) => e.target.select()} onBlur={(e) => named(path, e.target.value)}
                        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') named(path, e.currentTarget.value); if (e.key === 'Escape') setRenaming('') }} /> :
                      <button draggable onDragStart={(e) => e.dataTransfer.setData('asset-path', path)} disabled={a === null} onClick={() => use(path)}>
                        <span className="thumb">{a?.image ? <img src={a.url} alt="" /> : a?.thumb ? <img src={a.thumb} alt="" /> : <Music />}</span>
                        <b>{name}</b>
                      </button>}
                      {(f.kind === 'mine' || f.kind === 'loose') && <button className="remove" aria-label={`Remove ${name}`} title="Remove from this folder (the file stays on disk)" onClick={() => { takeFrom(f.id, path); redraw() }}><X /></button>}
                    </li>
                  )
                })}
                {!f.paths.length && <li className="none">Empty</li>}
              </ul>
            )}
          </div>
        ))}
      </div>
      {menu && (
        <Menu x={menu.x} y={menu.y} onClose={() => setMenu(null)}>
          {item('Rename', () => setRenaming(menu.path))}
          {item('Show in folder', () => void window.api.reveal(menu.path))}
          {item('Copy path', () => void window.api.copy(menu.path))}
          {item('Remove from list', () => { forget(menu.path); redraw() })}
          {item('Delete file…', () => void bin(menu.path))}
        </Menu>
      )}
      <button className="drop-zone" onClick={() => void add('loose')} {...dropped('loose')}><Plus /> Drop files or click to import</button>
    </section>
  )
}
