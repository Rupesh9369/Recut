// The library packs: look at them, hand one to the AI, or add a sound to your media.
import { useEffect, useRef, useState } from 'react'
import { Check, Plus, Search, X } from 'lucide-react'

export type Pack = { id: string; kind: string; type?: string; title: string; desc?: string; path: string; file: string; live?: string; poster?: string; video?: string; dur?: number }

const TABS: [string, string][] = [['animations', 'Animations'], ['themes', 'Themes'], ['backgrounds', 'Backgrounds'], ['music', 'Music'], ['sfx', 'Sounds'], ['skills', 'Skills']]
export const at = (file: string) => `recutlib://lib/${file.split('/').map(encodeURIComponent).join('/')}`

// The page itself, playing, drawn at full size and scaled into its box.
const Live = ({ pack }: { pack: Pack }) => <iframe title={`Preview of ${pack.title}`} src={at(pack.live!)} sandbox="allow-scripts allow-same-origin" tabIndex={-1} />

// A photo at rest, moving under the pointer.
function Tile({ pack, open, show, chosen, choose }: { pack: Pack; open: boolean; show(): void; chosen: boolean; choose(): void }) {
  const [over, setOver] = useState(false)
  return (
    <div className="tile" onPointerEnter={() => setOver(true)} onPointerLeave={() => setOver(false)}>
    <button title={pack.desc} aria-pressed={open} onClick={show}>
      <span className={`thumb ${pack.kind === 'skills' ? 'films' : pack.kind}`}>
        {pack.poster ? <img loading="lazy" src={at(pack.poster)} alt="" /> : <span>{pack.title}</span>}
        {over && pack.live && <Live pack={pack} />}
        {over && pack.video && <video src={pack.video} autoPlay muted loop playsInline />}
      </span>
      <span>{pack.title}</span>
    </button>
    <button className="pick" aria-pressed={chosen} aria-label={`${chosen ? 'Remove' : 'Select'} ${pack.title}`} title={chosen ? 'Selected' : 'Select for the AI'} onClick={choose}>{chosen ? <Check /> : <Plus />}</button>
    </div>
  )
}

export default function Packs({ start = 'animations', picked, use, add, close }: { start?: string; picked: Pack[]; use(pack: Pack): void; add(file: string): void; close(): void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const chosen = (i: Pack) => picked.some((o) => o.id === i.id)
  const [all, setAll] = useState<{ types: Record<string, string>; items: Pack[] }>({ types: {}, items: [] })
  const [tab, setTab] = useState(start)
  const [type, setType] = useState('')
  const [find, setFind] = useState('')
  const [open, setOpen] = useState<Pack | null>(null)
  useEffect(() => { dialog.current!.showModal(); void window.api.library().then(setAll) }, [])
  const sound = tab === 'music' || tab === 'sfx'
  const q = find.trim().toLowerCase()
  const inTab = all.items.filter((i) => i.kind === tab)
  const types = [...new Set(inTab.map((i) => i.type).filter(Boolean) as string[])]
  const shown = inTab.filter((i) => (!type || i.type === type) && `${i.title} ${i.desc ?? ''}`.toLowerCase().includes(q))
  return (
    <dialog ref={dialog} className="packs" onClose={close}>
      <header>
        <nav>{TABS.map(([id, name]) => <button key={id} aria-pressed={tab === id} onClick={() => { setTab(id); setType(''); setOpen(null) }}>{name}</button>)}</nav>
        <label className="find"><Search /><input autoFocus aria-label="Search the library" placeholder="Search" value={find} onChange={(e) => setFind(e.target.value)} /></label>
        <button aria-label="Close" title="Close" onClick={close}><X /></button>
      </header>
      {types.length > 1 && <div className="chips"><button aria-pressed={!type} onClick={() => setType('')}>All</button>{types.map((t) => <button key={t} aria-pressed={type === t} onClick={() => setType(t)}>{all.types[t] ?? t}</button>)}</div>}
      <div className="body">
        <div className={sound ? 'rows' : `cards ${tab === 'skills' ? 'films' : tab}`}>
          {tab === 'animations' && !q && !type && <button className="own" title="A self-contained HTML animation page" onClick={() => void window.api.libraryAdd().then(setAll)}><Plus /> Add your own<small>HTML animation</small></button>}
          {shown.map((i) => sound ? (
            <div key={i.id}>
              <span>{i.title}<small>{i.dur ? `${Math.round(i.dur)} s` : ''}</small></span>
              <audio controls preload="none" src={at(i.path)} />
              <button onClick={() => add(i.file)}>Add to media</button>
              <button aria-pressed={chosen(i)} onClick={() => use(i)}>{chosen(i) ? '✓ Selected' : 'Use in AI'}</button>
            </div>
          ) : (
            <Tile key={i.id} pack={i} open={open?.id === i.id} show={() => setOpen(i)} chosen={chosen(i)} choose={() => use(i)} />
          ))}
          {!shown.length && <p>Nothing matches.</p>}
        </div>
        {open && !sound && (
          <aside>
            {open.live && <span key={open.id} className={`thumb ${open.kind}`}><Live pack={open} /></span>}
            {open.video ? <video key={open.id} src={open.video} poster={open.poster && at(open.poster)} controls autoPlay /> : open.kind === 'skills' && open.poster && <span className="thumb films"><img src={at(open.poster)} alt="" /></span>}
            <h4>{open.title}</h4>
            <p>{open.desc}</p>
            <button className="export" aria-pressed={chosen(open)} onClick={() => use(open)}>{chosen(open) ? '✓ Selected (click to remove)' : 'Use in AI edit'}</button>
          </aside>
        )}
      </div>
      {!!picked.length && <footer><span>{picked.length} selected for the AI</span><button className="export" onClick={close}>Done</button></footer>}
    </dialog>
  )
}
