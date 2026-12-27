// Music and sound effects: hover to hear, click the waveform to jump, keep favourites.
import { useEffect, useRef, useState } from 'react'
import { ListPlus, Music, Pause, Play, Search, Star, X, Zap } from 'lucide-react'
import type { StockSound } from './App'
import { swipe } from './drag'

// [chip, what is searched for]
const MUSIC: [string, string][] = [['Popular', 'background instrumental'], ['Talking head', 'calm ambient'], ['Vlog', 'upbeat happy'], ['Product', 'electronic'], ['Commercial', 'corporate'], ['Cinematic', 'cinematic piano'], ['Lo-fi', 'lofi chill'], ['Epic', 'epic orchestral'], ['Emotional', 'sad emotional'], ['Indian', 'indian sitar tabla']]
const SFX: [string, string][] = [['Popular', 'sound effect'], ['Whoosh', 'whoosh'], ['Impact', 'impact hit'], ['Boost', 'power up boost'], ['Riser', 'riser'], ['Boom', 'boom'], ['UI', 'click interface'], ['Pop', 'pop'], ['Glitch', 'glitch'], ['Film', 'camera shutter'], ['Funny', 'cartoon funny'], ['Crowd', 'applause crowd'], ['Nature', 'nature ambience']]
const length = (s: number) => (s < 60 ? `0:${String(Math.ceil(s)).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`)

const waves = new Map<string, number[]>()
function Wave({ id, image, done, seek }: { id: string; image?: string; done: number; seek(to: number): void }) {
  const [points, setPoints] = useState(waves.get(id))
  useEffect(() => {
    let stale = false
    if (!image && !waves.has(id)) window.api.stockWave(id).then((p) => { waves.set(id, p); if (!stale) setPoints(p) }, () => {})
    return () => { stale = true }
  }, [id])
  const top = Math.max(0.05, ...(points ?? []))
  const click = (e: React.MouseEvent) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); seek((e.clientX - r.left) / r.width) }
  // Freesound sends a picture of the waveform instead of numbers.
  if (image) return (
    <span className="sound-picture" role="slider" aria-label="Waveform, click to play from there" aria-valuenow={Math.round(done * 100)} onClick={click}>
      <span><img src={image} alt="" draggable={false} /></span><i style={{ width: `${done * 100}%` }} />
    </span>
  )
  // Bars standing on the bottom, as on the timeline; the same curve lifts quiet parts.
  const bars = points ?? Array<number>(48).fill(0)
  const path = bars.map((v, i) => `M${i} 20v-${Math.max(1, (v / top) ** 0.65 * 19).toFixed(1)}h.75v${Math.max(1, (v / top) ** 0.65 * 19).toFixed(1)}z`).join('')
  return (
    <svg className="sound-wave" viewBox={`0 0 ${bars.length} 20`} preserveAspectRatio="none" role="slider" aria-label="Waveform, click to play from there" aria-valuenow={Math.round(done * 100)}
      onClick={click}>
      <path d={path} />
      <path className="done" d={path} style={{ clipPath: `inset(0 ${(1 - done) * 100}% 0 0)` }} />
    </svg>
  )
}

const stored = (): StockSound[] => { try { return JSON.parse(localStorage.getItem('fav-sounds') ?? '[]') } catch { return [] } }

export default function Sounds({ kind, add }: { kind: 'music' | 'sfx'; add(item: StockSound): Promise<void> }) {
  const chips = kind === 'music' ? MUSIC : SFX
  const [chip, setChip] = useState('Popular')
  const [typed, setTyped] = useState('')
  const [query, setQuery] = useState('')
  const [list, setList] = useState<StockSound[] | null>(null)
  const [error, setError] = useState('')
  const [playing, setPlaying] = useState('')
  const [pinned, setPinned] = useState<StockSound | null>(null)
  const [at, setAt] = useState({ id: '', time: 0, done: 0 })
  const [adding, setAdding] = useState('')
  const [favs, setFavs] = useState(stored)
  const audio = useRef<HTMLAudioElement>(null)
  const loaded = useRef('')
  const wait = useRef(0)
  const starred = !query && chip === 'Favorites'
  const words = query || (chips.find(([n]) => n === chip) ?? chips[0])[1]
  useEffect(() => {
    if (starred) return
    let stale = false
    setList(null)
    setError('')
    window.api.stockSearch(words, kind).then((found) => !stale && setList(found), (e: Error) => !stale && setError(e.message.replace(/^.*Error: /, '')))
    return () => { stale = true }
  }, [words, kind, starred])
  useEffect(() => () => clearTimeout(wait.current), [])

  const stop = () => { audio.current!.pause(); setPlaying('') }
  // `from` is the place to start as a share of the sound; without it a paused sound goes on.
  const play = (s: StockSound, from?: number) => {
    const el = audio.current!
    if (loaded.current !== s.id) { el.src = s.url; loaded.current = s.id }
    if (from !== undefined) el.currentTime = from * s.seconds
    setPlaying(s.id)
    el.play().catch((e: Error) => { if (e.name !== 'AbortError') { setPlaying(''); setError('Could not play that sound.') } })
  }
  const pin = (s: StockSound, from?: number) => { clearTimeout(wait.current); setPinned(s); play(s, from) }
  const enter = (s: StockSound) => { clearTimeout(wait.current); wait.current = window.setTimeout(() => playing !== s.id && play(s), 200) }
  const leave = (s: StockSound) => { clearTimeout(wait.current); if (pinned?.id !== s.id && loaded.current === s.id) stop() }
  const isFav = (s: StockSound) => favs.some((f) => f.id === s.id)
  const star = (s: StockSound) => {
    const next = isFav(s) ? favs.filter((f) => f.id !== s.id) : [...favs, { ...s, kind }]
    localStorage.setItem('fav-sounds', JSON.stringify(next))
    setFavs(next)
  }
  const put = async (s: StockSound) => { setAdding(s.id); await add(s); setAdding('') }
  const shown = starred ? favs.filter((f) => (f as StockSound & { kind?: string }).kind === kind) : list
  const Icon = kind === 'music' ? Music : Zap

  return (
    <>
      <form className="stock-search" onSubmit={(e) => { e.preventDefault(); setQuery(typed.trim()) }}>
        <Search /><input aria-label="Search" value={typed} onChange={(e) => { setTyped(e.target.value); if (!e.target.value) setQuery('') }} placeholder={kind === 'music' ? 'Search music by mood or genre, then Enter' : 'Search sounds, then Enter'} />
      </form>
      <div className="chips-row line" onPointerDown={swipe} onWheel={(e) => { e.currentTarget.scrollLeft += e.deltaY }}>
        {['Favorites', ...chips.map(([name]) => name)].map((name) => <button key={name} aria-pressed={!query && chip === name} onClick={() => { setChip(name); setQuery(''); setTyped(''); setError('') }}>{name}</button>)}
      </div>
      <div className="sounds">
        {error && <p>{error}</p>}
        {!error && !shown && <p>Searching…</p>}
        {shown && !shown.length && <p>{starred ? 'Star a sound to keep it here.' : 'Nothing found. Try other words.'}</p>}
        {shown?.map((s) => (
          <div key={s.id} className={pinned?.id === s.id ? 'sound pinned' : playing === s.id ? 'sound on' : 'sound'} title={s.credit} draggable onDragStart={(e) => { clearTimeout(wait.current); e.dataTransfer.setData('stock', JSON.stringify(s)) }} onPointerEnter={() => enter(s)} onPointerLeave={() => leave(s)} onClick={() => pin(s)}>
            <button className="thumb" aria-label={playing === s.id ? `Pause ${s.title}` : `Play ${s.title}`} onClick={(e) => { e.stopPropagation(); if (playing === s.id && pinned?.id === s.id) stop(); else pin(s) }}>{playing === s.id ? <Pause /> : <Icon />}</button>
            <span><b>{s.title}</b><small>{s.creator}</small></span>
            <Wave id={s.id} image={s.wave} done={at.id === s.id ? at.done : 0} seek={(to) => pin(s, to)} />
            <time>{length(s.seconds)}</time>
            <button title="Add to the timeline" aria-label={`Add ${s.title}`} disabled={!!adding} onClick={(e) => { e.stopPropagation(); void put(s) }}>{adding === s.id ? '…' : <ListPlus />}</button>
          </div>
        ))}
      </div>
      {pinned && (
        <div className="player">
          <button className="thumb" aria-label={playing === pinned.id ? 'Pause' : 'Play'} onClick={() => (playing === pinned.id ? stop() : play(pinned))}>{playing === pinned.id ? <Pause /> : <Play />}</button>
          <span><b>{pinned.title}</b><small>{length(at.id === pinned.id ? at.time : 0)} / {length(pinned.seconds)}</small></span>
          <button title="Favorite" aria-label="Favorite" aria-pressed={isFav(pinned)} onClick={() => star(pinned)}><Star /></button>
          <button title="Add to the timeline" aria-label="Add to the timeline" disabled={!!adding} onClick={() => void put(pinned)}><ListPlus /></button>
          <button title="Close" aria-label="Close player" onClick={() => { stop(); setPinned(null) }}><X /></button>
          <input type="range" aria-label="Position" min={0} max={1} step={0.001} value={at.id === pinned.id ? at.done : 0} onChange={(e) => play(pinned, +e.target.value)} />
        </div>
      )}
      <audio ref={audio} onEnded={() => setPlaying('')}
        onTimeUpdate={(e) => { const el = e.currentTarget; setAt({ id: loaded.current, time: el.currentTime, done: el.duration ? el.currentTime / el.duration : 0 }) }} />
    </>
  )
}
