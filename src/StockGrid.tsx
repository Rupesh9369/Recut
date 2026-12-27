// Stock images, videos, GIFs and stickers. Click one to put it on the timeline at the playhead.
import { useEffect, useState } from 'react'
import { Search } from 'lucide-react'
import type { StockMedia } from './App'
import { swipe } from './drag'

export type MediaTab = 'Images' | 'Videos' | 'GIFs'
// [chip, what is searched for]
const TOPICS: [string, string][] = [['Popular', ''], ['Nature', 'nature'], ['Business', 'business office'], ['Technology', 'technology'], ['People', 'people'], ['City', 'city'], ['Background', 'abstract background'], ['Food', 'food'], ['Travel', 'travel']]
const MOODS: [string, string][] = [['Popular', 'trending'], ['Reaction', 'reaction'], ['Funny', 'funny'], ['Love', 'love'], ['Happy', 'happy'], ['Wow', 'wow'], ['Arrow', 'arrow'], ['Subscribe', 'subscribe']]
const KINDS = ['GIFs', 'Stickers', 'Memes']

export default function Media({ tab, add }: { tab: MediaTab; add(item: StockMedia): Promise<void> }) {
  const [sub, setSub] = useState('GIFs')
  const [chip, setChip] = useState('Popular')
  const [typed, setTyped] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [list, setList] = useState<StockMedia[]>([])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [adding, setAdding] = useState('')
  const [hovered, setHovered] = useState('')
  const chips = tab === 'GIFs' ? MOODS : TOPICS
  const words = query || chips.find(([n]) => n === chip)![1] || 'beautiful'
  const kind = (tab === 'GIFs' ? sub : tab).toLowerCase()
  useEffect(() => { setList([]); setPage(1) }, [words, kind])
  useEffect(() => {
    let stale = false
    setBusy(true)
    setError('')
    window.api.mediaSearch(kind, words, page).then(
      (found) => { if (!stale) { setList((old) => (page === 1 ? found : [...old, ...found.filter((m) => !old.some((o) => o.id === m.id))])); setBusy(false) } },
      (e: Error) => { if (!stale) { setError(e.message.replace(/^.*Error: /, '')); setBusy(false) } },
    )
    return () => { stale = true }
  }, [words, kind, page])
  const strip = (names: string[], on: string, pick: (n: string) => void) => (
    <div className="chips-row line" onPointerDown={swipe} onWheel={(e) => { e.currentTarget.scrollLeft += e.deltaY }}>
      {names.map((name) => <button key={name} aria-pressed={on === name} onClick={() => pick(name)}>{name}</button>)}
    </div>
  )
  return (
    <>
      <form className="stock-search" onSubmit={(e) => { e.preventDefault(); setQuery(typed.trim()) }}>
        <Search /><input aria-label="Search" value={typed} onChange={(e) => { setTyped(e.target.value); if (!e.target.value) setQuery('') }} placeholder={`Search ${kind}, then Enter`} />
      </form>
      {tab === 'GIFs' && strip(KINDS, sub, setSub)}
      {strip(chips.map(([n]) => n), query ? '' : chip, (n) => { setChip(n); setQuery(''); setTyped('') })}
      <div className="stock-scroll">
        {error && <p className="note">{error}</p>}
        <div className="media-grid">
          {list.map((m) => (
            <button key={m.id} className={m.sticker ? 'media sticker' : 'media'} title={`${m.title} · ${m.credit}`} aria-label={`Add ${m.title}`} disabled={!!adding} draggable onDragStart={(e) => e.dataTransfer.setData('stock', JSON.stringify(m))}
              onPointerEnter={() => setHovered(m.id)} onPointerLeave={() => setHovered('')} onClick={async () => { setAdding(m.id); await add(m); setAdding('') }}>
              {hovered === m.id && m.motion ? <video src={m.motion} muted autoPlay loop /> : <img src={m.thumb} alt="" loading="lazy" draggable={false} />}
              {m.seconds ? <time>{m.seconds}s</time> : null}
              {adding === m.id && <span>Adding…</span>}
            </button>
          ))}
        </div>
        {busy && <p className="note">Searching…</p>}
        {!busy && !error && !list.length && <p className="note">Nothing found. Try other words.</p>}
        {!busy && !error && !!list.length && <button className="more" onClick={() => setPage(page + 1)}>Load more</button>}
      </div>
    </>
  )
}
