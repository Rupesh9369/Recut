import Menu from './Menu'
import { useCallback, memo, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { Captions, ChevronRight, Eye, EyeOff, Music, Plus, SquareChevronRight, Trash2, Video, Volume2, VolumeX } from 'lucide-react'
import { removeTrack, type Clip, type Graphic, type Kind, type Track, copies, cut, duration, end, length, linked, live, move, ripple, roll, setSpeed, slide, slip, trackSelect, trim, inUse, withLayer, insertInside, newTrack, addTrack, ms } from './timeline'
import { placeSub, dropAt, captionRows, dropCaptions, removeCaptionRow, frameSize, captions, captionGroups, chosenFormat, editWord, graphicName, moveCaptions, hideRow, type Caption, type Project, type Sub, insert, placeAt } from './project'
import { carrying, drag } from './drag'
import type { Tool } from './Tools'
import { centre, drawGraphic } from './graphics'

export const PEAKS = 100 // waveform points per second
export const LABEL = 124
export const MAX_ZOOM = 2000 // pixels per second: one frame is wide enough to work on
export const clampZoom = (z: number) => Math.max(0.05, Math.min(MAX_ZOOM, z)) // low enough to fit hours

// What a clip is, told by its colour, the way editing suites do it. Sound takes the colour of its layer.
const TINT = { video: '#5446a8', image: '#a24670', text: '#3b72b8', adjust: '#1f7f95', template: '#a9782f', shape: '#2f8a5f' }
const SOUND_TINTS = ['#1c7a66', '#1f6f74', '#2a7d55', '#17695c', '#2d7268', '#236a4c']
const TRANSITION = 0.5 // seconds its box stands for on the clip

// The sound of one clip, drawn only for the part in view, so zooming costs the same for any length of file.
const Wave = memo(({ peaks, left, width, height, source, step, volume, color }: {
  peaks: number[]; left: number; width: number; height: number; source: number; step: number; volume: number; color: string
}) => {
  const canvas = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const ctx = canvas.current!.getContext('2d')!
    ctx.clearRect(0, 0, width, height)
    ctx.fillStyle = color
    for (let x = 0; x < width; x++) {
      // `source` and `step` are in samples: where the first column starts and how many each column covers.
      const from = Math.floor(source + x * step)
      let top = 0
      for (let i = from, to = Math.max(from + 1, Math.floor(source + (x + 1) * step)); i < to; i++) if (peaks[i] > top) top = peaks[i]
      // The curve lifts quiet speech so it can be seen.
      const h = Math.max(1, (top / 255) ** 0.65 * height * 0.92 * volume)
      ctx.fillRect(x, height - h, 1, h)
    }
  })
  return <canvas ref={canvas} className="wave" width={width} height={height} style={{ left, width }} />
})

// A small picture of a text or shape, cut to its own box, for its clip on the timeline.
const thumbs = new WeakMap<Graphic, string>()
function graphicThumb(g: Graphic, W: number, H: number) {
  const made = thumbs.get(g)
  if (made) return made
  const flat = { ...g, rotation: 0, box: false }
  const size = drawGraphic(document.createElement('canvas').getContext('2d')!, flat, W, H)
  const [w, h] = [Math.max(1, size.w * (g.scale ?? 1)), Math.max(1, size.h * (g.scale ?? 1))]
  const [x, y] = centre(g)
  const canvas = document.createElement('canvas')
  const k = 80 / h
  canvas.width = Math.min(600, Math.ceil(w * k) + 16)
  canvas.height = 80
  const ctx = canvas.getContext('2d')!
  ctx.translate(8, 0)
  ctx.scale(k, k)
  ctx.translate(w / 2 - x * W, h / 2 - y * H)
  drawGraphic(ctx, flat, W, H)
  const url = canvas.toDataURL()
  thumbs.set(g, url)
  return url
}

export type Strip = { url: string; count: number; cols: number; rows: number }
export type WordRef = { asset: string; index: number }
import type { StockMedia, StockSound } from './App'
import { AUDIO_EFFECTS, ANIMATIONS, EFFECTS, ZOOMS, type Dragged } from './fx'
import type { Busy } from './process'

type Props = {
  project: Project
  t: number
  zoom: number
  peaks: Record<string, number[]>
  playing: boolean
  magnet: boolean
  tool: Tool
  heights: Record<string, number>
  setHeights(change: (h: Record<string, number>) => Record<string, number>): void
  strips: Record<string, Strip>
  selected: Set<string>
  select(ids: Set<string>): void
  word: WordRef | null
  selectWord(w: WordRef | null): void
  busy: Busy
  hearing: Record<string, number>
  dropStock(item: StockSound | StockMedia | Dragged, at: number, track?: string, clip?: string): void
  setZoom(z: number): void
  seek(t: number): void
  preview(p: Project): void
  commit(before: Project, after: Project): void
  menu(x: number, y: number): void
  toText(keys: Set<string>): void
  onPicked(keys: Set<string>): void
  marks: Mark[]
  annotating: boolean
  mark(t: number): void
  linkedSelection: boolean
  waves: boolean
  openClip(clip: string, tab: string): void
}
export type Mark = { id: string; t: number; to?: number; x?: number; y?: number; w?: number; h?: number; note?: string; thumb?: string } // x, y: a spot on the picture; with w, h a box

const clampHeight = (h: number) => Math.max(18, Math.min(160, h))
const PROCESS_NAMES: Record<string, string> = { stabilize: 'Stabilization', deflicker: 'Deflicker', interpolate: 'Frame interpolation', blur: 'Motion blur', chroma: 'Chroma key', edge: 'Cutout edge', stroke: 'Cutout stroke' }
// Layers start compact; one holding only text and shapes, or nothing, is slimmer still.
export const layerHeight = (heights: Record<string, number>, t: Track, slim = false) => heights[t.id] ?? (slim ? 26 : t.kind === 'video' ? 48 : 36)
const isSlim = (clips: Clip[], t: Track) => clips.every((c) => c.track !== t.id || !!c.graphic)

export default function Timeline(props: Props) {
  const { hearing, dropStock, busy, project, t, zoom, peaks, playing, magnet, tool, heights, setHeights, strips, selected, select, word, selectWord, setZoom, seek, preview, commit, menu, toText, marks, annotating, mark, linkedSelection, waves, openClip } = props
  const box = useRef<HTMLDivElement>(null)
  const anchor = useRef<{ time: number; x: number } | null>(null)
  const [size, setSize] = useState({ width: 800, height: 220 })
  const [left, setLeft] = useState(0) // scroll position in coarse steps; only what is near it gets drawn
  const [band, setBand] = useState<{ left: number; top: number; width: number; height: number } | null>(null)
  const [editing, setEditing] = useState('')
  const [picked, setPicked] = useState<Set<string>>(() => new Set()) // captions, as "asset:word"
  useEffect(() => props.onPicked(picked), [picked])
  const [wordMenu, setWordMenu] = useState<{ x: number; y: number; row: number; edit?: string } | null>(null)
  const closeWordMenu = useCallback(() => setWordMenu(null), [])
  const lastWord = useRef<Caption | null>(null)
  // Picking clips lets go of the captions.
  // Picking clips somewhere else lets the captions go; a selection made here can hold both.
  const own = useRef<Set<string> | null>(null)
  const selectBoth = (ids: Set<string>) => { own.current = ids; select(ids) }
  useEffect(() => { if (selected.size && selected !== own.current) setPicked(new Set()) }, [selected])
  // Delete removes every picked caption; this runs before the editor's own keys.
  useEffect(() => {
    if (!picked.size) return
    const key = (e: KeyboardEvent) => {
      if ((e.key !== 'Delete' && e.key !== 'Backspace') || (e.target as HTMLElement).matches('input, textarea, [contenteditable]')) return
      e.preventDefault()
      e.stopImmediatePropagation()
      const gone = dropCaptions(project, picked)
      commit(project, selected.size ? { ...gone, clips: gone.clips.filter((c) => !selected.has(c.id)) } : gone)
      setPicked(new Set())
      select(new Set())
      selectWord(null)
    }
    addEventListener('keydown', key, true)
    return () => removeEventListener('keydown', key, true)
  })
  // Ctrl+A in the timeline takes every clip and caption; in the media pool it takes the files (MediaPool.tsx).
  useEffect(() => {
    const all = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'a' || document.body.dataset.area === 'pool' || (e.target as HTMLElement).matches('input:not([type=range]), textarea, [contenteditable]')) return
      e.preventDefault()
      e.stopImmediatePropagation()
      selectBoth(new Set(clips.map((c) => c.id)))
      setPicked(new Set(captions(project, true).map((w) => `${w.asset}:${w.index}`)))
      selectWord(null)
    }
    addEventListener('keydown', all, true)
    return () => removeEventListener('keydown', all, true)
  })
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null)
  const { tracks, clips, assets } = project
  const fps = project.fps || 30
  const total = duration(clips)
  const videos = tracks.filter((x) => x.kind === 'video' && inUse(tracks, clips, x))
  const audios = tracks.filter((x) => x.kind === 'audio' && inUse(tracks, clips, x))

  const live_ = useRef({ zoom, tracks })
  live_.current = { zoom, tracks }

  // Wheel: moves along time. Ctrl: up and down through the layers. Alt: over a layer header it resizes that layer,
  // elsewhere it zooms time round the pointer, as it does over the ruler.
  useEffect(() => {
    const el = box.current!
    const wheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement
      const delta = e.deltaY || e.deltaX
      if (!(e.altKey || target.closest('.ruler'))) {
        // Left to the browser, which scrolls smoothly (Shift and sideways swipes too). Ctrl moves along the timeline.
        if (!(e.ctrlKey || e.metaKey)) return
        e.preventDefault()
        el.scrollLeft += delta
        return
      }
      e.preventDefault()
      // Alt+Shift sizes every layer together.
      if (e.altKey && e.shiftKey) return setHeights((h) => ({ ...h, ...Object.fromEntries(live_.current.tracks.map((v) => [v.id, clampHeight(layerHeight(h, v) * Math.exp(-delta / 900))])) }))
      const now = live_.current
      
      const x = e.clientX - el.getBoundingClientRect().left
      const track = now.tracks.find((v) => v.id === target.closest<HTMLElement>('.row-t[data-track]')?.dataset.track)
      if (x < LABEL && track) return setHeights((h) => ({ ...h, [track.id]: clampHeight(layerHeight(h, track) * Math.exp(-delta / 900)) }))
      anchor.current = { time: (el.scrollLeft + x - LABEL) / now.zoom, x: x - LABEL }
      setZoom(clampZoom(now.zoom * Math.exp(-delta / 700)))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    const watch = new ResizeObserver(() => setSize({ width: el.clientWidth, height: el.clientHeight }))
    watch.observe(el)
    return () => { el.removeEventListener('wheel', wheel); watch.disconnect() }
  }, [])

  useLayoutEffect(() => {
    if (!anchor.current) return
    box.current!.scrollLeft = anchor.current.time * zoom - anchor.current.x
    anchor.current = null
  }, [zoom])

  useEffect(() => {
    const el = box.current!
    const x = t * zoom
    const visible = el.clientWidth - LABEL
    if (x < el.scrollLeft || x > el.scrollLeft + visible - 20) el.scrollLeft = x - (playing ? 40 : visible / 2)
  }, [t])

  const timeAt = (clientX: number) => {
    const el = box.current!
    return (clientX - el.getBoundingClientRect().left - LABEL + el.scrollLeft) / zoom
  }

  // Holding something still over a video clip for a moment puts it inside that clip instead of on top of it.
  const HOLD = 600
  const held = useRef<{ x: number; y: number; since: number; armed: boolean }>({ x: 0, y: 0, since: 0, armed: false })
  const clipUnder = (x: number, y: number, skip: Set<string>) => {
    const row = [...box.current!.querySelectorAll<HTMLElement>('.row-t[data-kind="video"][data-track]')].find((el) => { const r = el.getBoundingClientRect(); return y >= r.top && y < r.bottom })
    const at = timeAt(x)
    return row && clips.find((c) => c.track === row.dataset.track && !c.graphic && !skip.has(c.id) && at > c.start + 0.05 && at < end(c) - 0.05)
  }
  // Puts `moving` into the clip `into` at `at`: its picture on that layer, its sound beside that clip's sound.
  const inside = (base: Clip[], moving: Clip[], into: Clip, at: number) => {
    const sound = base.find((c) => c.link === into.link && c.id !== into.id && tracks.find((l) => l.id === c.track)?.kind === 'audio')?.track ?? tracks.find((l) => l.kind === 'audio')!.id
    return { ...project, clips: insertInside(base, moving, at, (c) => (tracks.find((l) => l.id === c.track)?.kind === 'audio' ? sound : into.track)) }
  }

  // Media pool and library items can be let go anywhere on the timeline.
  const drop = (e: React.DragEvent) => {
    setGhost(null)
    const [stock, ids] = [e.dataTransfer.getData('stock'), e.dataTransfer.getData('asset').split(',')]
    const range = carrying.range
    // A part marked with In and Out is placed as a shorter file.
    const found = assets.filter((x) => ids.includes(x.id)).map((a) => (range ? { ...a, trimIn: range[0], duration: range[1] - range[0] } : a))
    const titles = (project.subs ?? []).filter((s) => ids.includes(s.id))
    if (!stock && !found.length && !titles.length) return
    e.preventDefault()
    e.stopPropagation()
    const at = Math.max(0, timeAt(e.clientX))
    const track = (e.target as Element).closest<HTMLElement>('.row-t[data-track]')?.dataset.track
    const into = held.current.armed ? clipUnder(e.clientX, e.clientY, new Set()) : undefined
    held.current.armed = false
    setTip(null)
    if (!stock && !found.length) return commit(project, titles.reduce((acc: Project, s) => placeSub(acc, { ...s, at: subAt(s, at) }, linesOf(s)), { ...project, captionsOff: false }))
    if (stock) dropStock(JSON.parse(stock), at, track, (e.target as Element).closest<HTMLElement>('.clip')?.dataset.id)
    else if (into) {
      // Each file goes in after the one before it.
      let next = project
      let spot = at
      for (const a of found.filter((x) => x.kind === 'video')) {
        const made = insert(next, a, into.track, spot)
        next = { ...inside(next.clips, made.clips.filter((c) => made.ids.has(c.id)), into, spot) }
        spot += a.duration
      }
      commit(project, next)
    } else if ((e.target as Element).closest('.row-t.space')) {
      // Let go on empty space: the files get a layer of their own, one after another.
      const kind: Kind = found.some((a) => a.kind === 'video') ? 'video' : 'audio'
      const own = newTrack(tracks, kind)
      let next = { ...project, tracks: addTrack(tracks, own) }
      let spot = at
      for (const a of found) {
        next = placeAt(next, a, spot, a.kind === kind ? own.id : undefined)
        spot += a.duration
      }
      commit(project, next)
    } else commit(project, dropAt(project, found, at, track))
  }

  // While files hover over the timeline, show where each would land.
  const linesOf = (s: Sub) => (project.words[s.id]?.length ? project.words[s.id] : s.lines ?? [])
  // Subtitles start where they are let go; close to their own times they keep them.
  const subAt = (s: Sub, at: number) => {
    const first = linesOf(s)[0]?.start ?? 0
    return Math.abs(at - first) < PULL / zoom ? 0 : Math.max(-first, ms(at - first))
  }
  const [ghost, setGhost] = useState<{ at: number; top: number; height: number; sound?: { top: number; height: number } } | null>(null)
  const hover = (e: React.DragEvent) => {
    if (!carrying.ids.length) return
    const row = (e.target as Element).closest<HTMLElement>('.row-t')
    const r = box.current!.getBoundingClientRect()
    const own = row && !row.matches('.space, .add') ? row.getBoundingClientRect() : null
    const audio = box.current!.querySelector('.row-t[data-kind="audio"]')?.getBoundingClientRect()
    setGhost({ sound: audio && { top: audio.top - r.top + box.current!.scrollTop, height: audio.height - 4 }, at: Math.max(0, timeAt(e.clientX)), top: (own ? own.top : e.clientY - 24) - r.top + box.current!.scrollTop, height: own ? own.height - 4 : 44 })
  }
  useEffect(() => {
    const done = () => setGhost(null)
    addEventListener('dragend', done)
    return () => removeEventListener('dragend', done)
  }, [])
  const ghosts = () => {
    if (!ghost) return null
    let at = ghost.at
    return carrying.ids.flatMap((id) => {
      const s = project.subs?.find((x) => x.id === id)
      if (s) {
        const from = subAt(s, ghost.at)
        return linesOf(s).map((w, i) => <div key={`${id}-${i}`} className="drop-ghost caption" style={{ left: LABEL + (from + w.start) * zoom, width: Math.max(3, (w.end - w.start) * zoom - 1), top: ghost.top, height: 22 }}><span>{w.text}</span></div>)
      }
      const a = assets.find((x) => x.id === id)
      if (!a) return []
      const span = carrying.range ? carrying.range[1] - carrying.range[0] : a.duration
      const place = { left: LABEL + at * zoom, width: span * zoom }
      at += span
      const piece = <div key={id} className="drop-ghost" style={{ ...place, top: ghost.top, height: ghost.height, backgroundImage: a.thumb ? `url(${a.thumb})` : undefined }}><span>{a.name}</span></div>
      // A video brings its sound, so that shows where it will land too.
      return a.kind === 'video' && a.hasAudio && ghost.sound ? [piece, <div key={`${id}-sound`} className="drop-ghost sound" style={{ ...place, ...ghost.sound }}><span>{a.name}</span></div>] : [piece]
    })
  }

  // Dragging a corner handle inwards fades the clip in or out.
  const pressFade = (e: ReactPointerEvent, clip: Clip, side: 'fadeIn' | 'fadeOut') => {
    if (e.button !== 0) return
    e.stopPropagation()
    select(new Set([clip.id]))
    const was = clip.fx?.[side] ?? 0
    const room = length(clip) - (clip.fx?.[side === 'fadeIn' ? 'fadeOut' : 'fadeIn'] ?? 0)
    reshape(e, (moved, m) => {
      const value = ms(Math.max(0, Math.min(room, was + (side === 'fadeIn' ? moved : -moved))))
      setTip({ x: m.clientX, y: m.clientY, text: `${side === 'fadeIn' ? 'Fade in' : 'Fade out'} ${timecode(value, fps)}` })
      return { ...project, clips: clips.map((c) => (c.id === clip.id ? { ...c, fx: { ...c.fx, [side]: value || undefined } } : c)) }
    })
    addEventListener('pointerup', () => setTip(null), { once: true })
  }

  const scrub = (e: ReactPointerEvent) => {
    if (e.button !== 0) return
    e.stopPropagation()
    seek(timeAt(e.clientX))
    drag((m) => seek(timeAt(m.clientX)))
  }

  const pan = (e: ReactPointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const el = box.current!
    const [x0, y0, x, y] = [e.clientX, e.clientY, el.scrollLeft, el.scrollTop]
    drag((m) => { el.scrollLeft = x - (m.clientX - x0); el.scrollTop = y - (m.clientY - y0) })
  }

  // Lane rows of one kind, measured once when a drag starts so new layers cannot shift the targets.
  const laneRows = (kind: Kind) => [...box.current!.querySelectorAll<HTMLElement>(`.row-t[data-kind="${kind}"]`)].map((el) => el.getBoundingClientRect())
  const rowAt = (rects: DOMRect[], y: number) => {
    if (y < rects[0].top) return -Math.ceil((rects[0].top - y) / rects[0].height)
    const i = rects.findIndex((r) => y < r.bottom)
    const last = rects[rects.length - 1]
    return i < 0 ? rects.length + Math.floor((y - last.bottom) / last.height) : i
  }

  const sourceLength = (c: Clip) => {
    const a = assets.find((x) => x.id === c.assetId)
    return c.graphic || a!.image ? 1e6 : a!.duration
  }

  // How near, in pixels, an edge must come for the magnet to take it.
  const PULL = 12
  const [caught, setCaught] = useState<number | null>(null)

  // Snap a time to the playhead, zero or a clip edge.
  const snap = (value: number, others: Clip[]) => {
    if (!magnet) return value
    const points = [0, t, ...others.flatMap((c) => [c.start, end(c)]), ...captions(project).flatMap((w) => [w.start, w.end])]
    const near = points.reduce((best, p) => (Math.abs(p - value) < Math.abs(best - value) ? p : best), Infinity)
    return Math.abs(near - value) < PULL / zoom ? near : value
  }

  // Run a drag that rebuilds the project from how far the pointer moved, then records one undo step.
  // For drags that may scroll the timeline: the view stays clear of the labels and the ruler.
  const edges = () => ({ el: box.current!, left: LABEL, top: 34 })
  const reshape = (e: ReactPointerEvent, make: (dt: number, m: PointerEvent, down: number) => Project, plain?: () => void) => {
    const el = box.current!
    const [left, top] = [el.scrollLeft, el.scrollTop]
    const x0 = e.clientX
    const y0 = e.clientY
    let result: Project | null = null
    drag(
      (m) => {
        if (!result && Math.hypot(m.clientX - x0, m.clientY - y0) < 4) return
        preview((result = make((m.clientX - x0 + el.scrollLeft - left) / zoom, m, el.scrollTop - top)))
      },
      () => (result ? commit(project, result) : plain?.()),
      edges(),
    )
  }

  const press = (e: ReactPointerEvent, clip: Clip, kind: Kind) => {
    if (e.button !== 0 || tool === 'hand') return
    e.stopPropagation()
    selectWord(null)
    const pair = new Set(linkedSelection ? linked(clips, clip.id) : [clip.id])
    if (tool === 'zoom') return setZoom(clampZoom(zoom * (e.altKey ? 1 / 1.4 : 1.4)))
    if (tool === 'razor') {
      const next = cut(clips, timeAt(e.clientX), e.altKey ? new Set([clip.id]) : pair)
      return commit(project, { ...project, clips: next })
    }
    if (tool === 'forward' || tool === 'backward') select(trackSelect(clips, clip.id, tool))
    if (tool === 'slip' || tool === 'slide') {
      select(pair)
      // Slipping drags the picture inside the clip, so the source moves against the pointer.
      return reshape(e, (dt) => ({ ...project, clips: tool === 'slip' ? slip(clips, pair, -dt, sourceLength) : slide(clips, pair, dt, sourceLength) }))
    }
    if (e.ctrlKey || e.metaKey || e.shiftKey) {
      const next = new Set(selected)
      for (const id of pair) selected.has(clip.id) ? next.delete(id) : next.add(id)
      return selectBoth(next)
    }
    // Pressing something already selected keeps the selection, so a lone Alt-picked clip can be dragged.
    if (clip.graphic && (t < clip.start || t >= end(clip))) seek(clip.start)
    const track = tool === 'forward' || tool === 'backward'
    const ids = track ? trackSelect(clips, clip.id, tool) : selected.has(clip.id) ? selected : pair
    selectBoth(ids)
    const copy = e.altKey && !track
    // Picked captions travel with the picked clips.
    const said = !track && !copy && selected.has(clip.id) ? words.filter((w) => picked.has(keyOf(w))) : []
    if (!selected.has(clip.id)) setPicked(new Set())
    const floor = said.length ? Math.min(...said.map((w) => w.start), ...clips.filter((c) => ids.has(c.id)).map((c) => c.start)) : 0
    let keys: Set<string> | null = null
    addEventListener('pointerup', () => { if (keys) setPicked(keys) }, { once: true })
    const rects = laneRows(kind)
    const lanes = (kind === 'video' ? videos : audios).map((l) => l.id)
    let timer = 0
    addEventListener('pointerup', () => { clearTimeout(timer); held.current.armed = false; setTip(null) }, { once: true })
    reshape(e, (moved, m, down) => {
      let base = clips
      let moving = ids
      if (copy) {
        const added = copies(clips, ids)
        base = [...clips, ...added]
        moving = new Set(added.map((c) => c.id))
      }
      const rows = rowAt(rects, m.clientY + down) - lanes.indexOf(clip.track)

      // Snap either end of any moving clip to the playhead, zero or another clip's edge.
      let dt = moved
      const points = [0, t, ...base.filter((c) => !moving.has(c.id)).flatMap((c) => [c.start, end(c)])]
      let best = magnet ? PULL / zoom : 0
      for (const c of base.filter((c) => moving.has(c.id)))
        for (const edge of [c.start, end(c)])
          for (const p of points)
            if (Math.abs(p - edge - moved) < best) { best = Math.abs(p - edge - moved); dt = p - edge }

      let from = project
      keys = null
      if (said.length) {
        dt = Math.max(dt, -floor)
        if (dt) ({ project: from, keys } = moveCaptions(project, picked, dt, 0))
      }

      // Dragging sound down takes its picture down too; dragging it up leaves the picture where it is.
      const next = move(base, tracks, moving, dt, { video: kind === 'video' || rows > 0 ? rows : 0, audio: kind === 'audio' ? rows : 0 })
      if (copy) select(moving)
      const h = held.current
      const far = Math.hypot(m.clientX - h.x, m.clientY - h.y) > 6
      const into = kind === 'video' ? clipUnder(m.clientX, m.clientY, moving) : undefined
      if (far || !into) {
        Object.assign(h, { x: m.clientX, y: m.clientY, armed: false })
        setTip(null)
        clearTimeout(timer)
        // A still pointer sends no moves, so the hold is finished by sending one.
        if (into) timer = window.setTimeout(() => { h.armed = true; dispatchEvent(new PointerEvent('pointermove', { clientX: h.x, clientY: h.y })) }, HOLD)
      }
      if (h.armed && into) {
        setTip({ x: m.clientX, y: m.clientY, text: 'Insert inside this clip' })
        return inside(base, base.filter((c) => moving.has(c.id)), into, Math.max(0, timeAt(m.clientX)))
      }
      return { ...from, ...next }
    }, () => { if (!track) select(copy ? new Set([clip.id]) : pair) })
  }

  const pressEdge = (e: ReactPointerEvent, clip: Clip, edge: 'in' | 'out') => {
    if (e.button !== 0 || tool === 'hand' || tool === 'razor' || tool === 'zoom') return
    e.stopPropagation()
    const ids = e.altKey || !linkedSelection ? new Set([clip.id]) : selected.has(clip.id) ? selected : new Set(linked(clips, clip.id))
    select(ids)
    const at = edge === 'in' ? clip.start : end(clip)
    const others = clips.filter((c) => !ids.has(c.id))
    reshape(e, (moved, m) => {
      const to = snap(at + moved, others)
      setCaught(to === at + moved ? null : to)
      const dt = to - at
      const after = (next: Clip[]) => {
        const now = next.find((c) => c.id === clip.id)
        if (now) {
          const change = length(now) - length(clip)
          setTip({ x: m.clientX, y: m.clientY, text: `${change < 0 ? '-' : '+'}${timecode(Math.abs(change), fps)}  Duration: ${timecode(length(now), fps)}` })
        }
        return { ...project, clips: next }
      }
      if (tool === 'rate') {
        const span = Math.max(0.1, length(clip) + (edge === 'out' ? dt : -dt))
        return after(setSpeed(clips, ids, (clip.out - clip.in) / span))
      }
      const apply = tool === 'ripple' ? ripple : tool === 'roll' ? roll : trim
      return after(apply(clips, ids, edge, dt, sourceLength))
    })
    addEventListener('pointerup', () => { setTip(null); setCaught(null) }, { once: true })
  }

  const context = (e: React.MouseEvent, clip: Clip) => {
    e.preventDefault()
    if (!selected.has(clip.id)) select(new Set(linkedSelection ? linked(clips, clip.id) : [clip.id]))
    menu(e.clientX, e.clientY)
  }

  // Middle button or the hand drags the view. On empty space the left button selects with a box; a plain click moves the playhead.
  const background = (e: ReactPointerEvent) => {
    const el = box.current!
    const target = e.target as HTMLElement
    if (e.button === 1 || (e.button === 0 && tool === 'hand' && !target.closest('.label, .ruler'))) return pan(e)
    if (e.button !== 0 || target.closest('.clip, .label, .ruler, .divider, .word')) return
    if (e.clientY - el.getBoundingClientRect().top > el.clientHeight) return // scrollbar
    const x0 = e.clientX
    const y0 = e.clientY
    if (tool === 'zoom') return setZoom(clampZoom(zoom * (e.altKey ? 1 / 1.4 : 1.4)))
    const kept = e.ctrlKey || e.metaKey || e.shiftKey ? selected : new Set<string>()
    const keptWords = e.ctrlKey || e.metaKey || e.shiftKey ? picked : new Set<string>()
    setPicked(keptWords)
    const alone = e.altKey
    selectBoth(kept)
    selectWord(null)
    let boxing = false
    const [left, top] = [el.scrollLeft, el.scrollTop]
    drag(
      (m) => {
        if (!boxing && Math.hypot(m.clientX - x0, m.clientY - y0) < 4) return
        boxing = true
        // The corner the box started from stays on the content as it scrolls.
        const [ax, ay] = [x0 - (el.scrollLeft - left), y0 - (el.scrollTop - top)]
        const r = { left: Math.min(ax, m.clientX), top: Math.min(ay, m.clientY), width: Math.abs(m.clientX - ax), height: Math.abs(m.clientY - ay) }
        const view = el.getBoundingClientRect()
        const [l, t2] = [Math.max(r.left, view.left + LABEL), Math.max(r.top, view.top + 34)]
        setBand({ left: l, top: t2, width: Math.max(0, Math.min(r.left + r.width, view.right) - l), height: Math.max(0, Math.min(r.top + r.height, view.bottom) - t2) })
        const next = new Set(kept)
        for (const node of el.querySelectorAll<HTMLElement>('.clip[data-id]')) {
          const b = node.getBoundingClientRect()
          if (b.left < r.left + r.width && b.right > r.left && b.top < r.top + r.height && b.bottom > r.top)
            for (const id of alone ? [node.dataset.id!] : linked(clips, node.dataset.id!)) next.add(id)
        }
        selectBoth(next)
        const found = new Set(keptWords)
        // Only captions in view are built, so those in the box are found by their times.
        const [a, b] = [timeAt(r.left), timeAt(r.left + r.width)]
        for (const node of el.querySelectorAll<HTMLElement>('.row-t[data-caption]')) {
          const row = node.getBoundingClientRect()
          if (row.top >= r.top + r.height || row.bottom <= r.top) continue
          for (const g of blocks) if (g[0].row === Number(node.dataset.caption) && g[0].start < b && g.at(-1)!.end > a) for (const w of g) found.add(`${w.asset}:${w.index}`)
        }
        setPicked(found)
      },
      () => {
        setBand(null)
        if (!boxing) seek(timeAt(x0))
      },
      edges(),
    )
  }

  // The line between picture and sound carries the layers with it: up brings the sound into view.
  const divide = (e: ReactPointerEvent) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    const el = box.current!
    const top = el.querySelector<HTMLElement>('.ruler-row + .space')!.offsetHeight
    const from = top - el.scrollTop
    // Where the line sits in the layers, leaving out the room above them; it stays between the ruler and the bottom edge.
    const inside = e.currentTarget.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - top
    const y0 = e.clientY
    // Written straight to the page, so the line stays under the pointer without redrawing the timeline.
    drag((m) => {
      const at = Math.max(38 - inside, Math.min(el.clientHeight - 6 - inside, from + m.clientY - y0))
      el.style.setProperty('--grow', '0 0 auto')
      el.style.setProperty('--top', `${Math.max(0, at)}px`)
      el.style.setProperty('--under', `${Math.max(0, -at)}px`)
      el.scrollTop = Math.max(0, -at)
    })
  }

  // The line at the edge of each layer changes that layer's height.
  const resizeLayer = (e: ReactPointerEvent, track: Track) => {
    if (e.button !== 0) return
    e.stopPropagation()
    const y0 = e.clientY
    const h0 = layerHeight(heights, track, isSlim(clips, track))
    const direction = track.kind === 'video' ? -1 : 1
    drag((m) => setHeights((h) => ({ ...h, [track.id]: clampHeight(h0 + direction * (m.clientY - y0)) })))
  }

  const setTrack = (id: string, change: Partial<Track>) =>
    commit(project, { ...project, tracks: tracks.map((x) => (x.id === id ? { ...x, ...change } : x)) })

  const step = [1 / fps, 2 / fps, 5 / fps, 10 / fps, 15 / fps, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600].find((s) => s * zoom >= 84) ?? 7200
  // It ends just past the last thing, and is never narrower than the view.
  const screenful = Math.max(0, size.width - LABEL) / zoom
  const rulerEnd = Math.max(total + 80 / zoom, ...captions(project, true).map((w) => w.end), screenful)
  const lane = rulerEnd * zoom
  const from = left - 400
  const to = left + size.width + 400
  const ticks = []
  for (let i = Math.max(0, Math.floor(from / zoom / step)); i * step <= Math.min(rulerEnd, to / zoom); i++) ticks.push(i * step)

  // Only the stretches that have picture get the yellow line.
  const covered = clips.filter((c) => videos.some((v) => v.id === c.track)).sort((a, b) => a.start - b.start)
    .reduce<[number, number][]>((all, c) => {
      const last = all.at(-1)
      if (last && c.start <= last[1] + 0.002) last[1] = Math.max(last[1], end(c))
      else all.push([c.start, end(c)])
      return all
    }, [])

  // Frames keep their own shape at every zoom; only the ones near the view are made.
  const filmstrip = (c: Clip, height: number): ReactNode => {
    const strip = strips[c.assetId]
    const a = assets.find((x) => x.id === c.assetId)
    if (!strip || !a?.height) return null
    const picture = Math.max(8, height - 15)
    const slot = (picture * a.width) / a.height
    const start = c.start * zoom
    const first = Math.max(0, Math.floor((from - start) / slot))
    const last = Math.ceil((Math.min(to, start + length(c) * zoom) - start) / slot)
    return (
      <div className="film">
        {Array.from({ length: Math.max(0, last - first) }, (_, n) => {
          const i = first + n
          const source = a.image ? 0 : c.in + (((i + 0.5) * slot) / zoom) * (c.speed ?? 1)
          const frame = Math.max(0, Math.min(strip.count - 1, Math.floor((source / a.duration) * strip.count)))
          return <span key={i} style={{ left: i * slot, width: slot, backgroundImage: `url(${strip.url})`, backgroundSize: `${strip.cols * slot}px ${strip.rows * picture}px`, backgroundPosition: `${-(frame % strip.cols) * slot}px ${-Math.floor(frame / strip.cols) * picture}px` }} />
        })}
      </div>
    )
  }

  const wave = (c: Clip, height: number, tint: string) => {
    const start = c.start * zoom
    const first = Math.max(0, Math.floor(from - start))
    const width = Math.ceil(Math.min(to, start + length(c) * zoom) - start) - first
    if (width <= 0) return null
    const perPixel = ((c.speed ?? 1) / zoom) * PEAKS
    return <Wave peaks={peaks[c.assetId]} left={first} width={width} height={Math.max(4, height - 15)} source={c.in * PEAKS + first * perPixel} step={perPixel} volume={c.volume} color={`color-mix(in srgb, ${tint} 40%, #e8eeec)`} />
  }

  // Dragging the line across a sound clip sets how loud it is.
  const pressLevel = (e: ReactPointerEvent, clip: Clip) => {
    if (e.button !== 0 || tool !== 'select') return
    e.stopPropagation()
    const r = (e.currentTarget as HTMLElement).parentElement!.getBoundingClientRect()
    const ids = selected.has(clip.id) ? selected : new Set([clip.id])
    select(ids)
    reshape(e, (_, m) => {
      const volume = Math.round(Math.max(0, Math.min(1, (r.bottom - 15 - m.clientY) / Math.max(1, r.height - 17))) * 100) / 100
      setTip({ x: m.clientX, y: m.clientY, text: volume ? `${(20 * Math.log10(volume)).toFixed(1)} dB` : '-∞ dB' })
      return { ...project, clips: clips.map((c) => (ids.has(c.id) ? { ...c, volume } : c)) }
    })
    addEventListener('pointerup', () => setTip(null), { once: true })
  }

  const removeLayer = (track: Track) => {
    commit(project, { ...project, ...removeTrack(tracks, clips, track) })
  }

  const row = (track: Track) => {
    const audio = track.kind === 'audio'
    const badge = audio ? `A${audios.indexOf(track) + 1}` : `V${videos.length - videos.indexOf(track)}`
    const off = audio ? track.muted : track.hidden
    const mine = clips.filter((c) => c.track === track.id)
    const height = layerHeight(heights, track, isSlim(clips, track))
    const words = !audio && mine.length > 0 && mine.every((c) => c.graphic?.type === 'text')
    // One picture layer stays.
    const last = !audio && videos.length < 2
    const effects = () => (mine.length ? openClip(mine[0].id, audio ? 'Audio' : 'Effects') : undefined)
    return (
      <div className={`row-t ${track.kind}`} key={track.id} data-kind={track.kind} data-track={track.id} style={{ height: height + 4 }}>
        <div className="label">
          <span className="badge" title={track.name} style={audio ? { background: SOUND_TINTS[audios.indexOf(track) % SOUND_TINTS.length], color: '#fff' } : words ? { background: '#0d8b7d', color: '#fff' } : undefined}>{words ? `T${badge.slice(1)}` : badge}</span>
          {!audio && <button className="fx" title={`Effects on ${track.name}`} disabled={!mine.length} onClick={effects}>fx</button>}
          {audio && <button className="solo" title={`Solo ${track.name}: only soloed sound plays`} aria-pressed={!!track.solo} onClick={() => setTrack(track.id, { solo: !track.solo })}>S</button>}
          <button title={`${audio ? 'Mute' : 'Hide'} ${track.name}`} aria-pressed={off} onClick={() => setTrack(track.id, audio ? { muted: !off } : { hidden: !off })}>
            {audio ? (off ? <VolumeX /> : <Volume2 />) : off ? <EyeOff /> : <Eye />}
          </button>
          <button title={`Select everything on ${track.name}`} onClick={() => select(new Set(mine.map((c) => c.id)))}><SquareChevronRight /></button>
          {audio && <button className="fx" title={`Sound effects on ${track.name}`} disabled={!mine.length} onClick={effects}>fx</button>}
          <button title={`Delete ${track.name} and its clips (Ctrl+Z undoes)`} disabled={last} onClick={() => removeLayer(track)}><Trash2 /></button>
          <div className="grip" title="Drag to resize this layer" onPointerDown={(e) => resizeLayer(e, track)} />
        </div>
        <div
          className={`lane${live(tracks, track) ? '' : ' off'}`}
          style={{ width: lane }}
        >
          {clips.filter((c) => c.track === track.id && (c.start + length(c)) * zoom > from && c.start * zoom < to).map((c) => {
            const a = assets.find((x) => x.id === c.assetId)
            const name = c.graphic ? graphicName(c.graphic) : a!.name
            const type = c.graphic?.type
            const flat = type === 'text' || type === 'adjust' || type === 'template'
            const kind = audio ? 'audio' : type === 'text' || type === 'adjust' || type === 'template' ? type : type ? 'shape' : a?.image ? 'image' : 'video'
            const tint = c.color ?? (c.graphic?.type === 'adjust' ? TINT.adjust : kind === 'audio' ? SOUND_TINTS[audios.indexOf(track) % SOUND_TINTS.length] : TINT[kind])
            const enter = !audio && c.fx?.enter
            const exit = !audio && c.fx?.exit
            return (
              <div
                key={c.id}
                data-id={c.id}
                className={`clip ${track.kind} is-${kind}${c.fx?.process?.transition ? ' is-transition' : ''}${c.disabled ? ' disabled' : ''}${c.graphic ? ' graphic' : a?.image ? ' image' : ''}${selected.has(c.id) ? ' selected' : ''}${c.color ? ' labelled' : ''}`}
                style={{ left: c.start * zoom, width: length(c) * zoom, ['--label' as string]: c.color, ['--tint' as string]: tint }}
                title={`${name} (${length(c).toFixed(3)}s)`}
                onPointerDown={(e) => press(e, c, track.kind)}
                onContextMenu={(e) => context(e, c)}
              >
                {audio && a && peaks[a.id] && waves && wave(c, height, tint)}
                {audio && !c.graphic && <s className="level" title="Drag to change the volume" style={{ bottom: `calc(15px + ${c.volume} * (100% - 17px))` }} onPointerDown={(e) => pressLevel(e, c)} />}
                {!audio && !c.graphic && filmstrip(c, height)}
                {c.graphic && !flat && <div className="film drawn" style={{ backgroundImage: `url(${graphicThumb(c.graphic, ...frameSize(project))})` }} />}
                {!!c.fx?.fadeIn && <b className="ramp in" style={{ width: c.fx.fadeIn * zoom }} />}
                {!!c.fx?.fadeOut && <b className="ramp out" style={{ width: c.fx.fadeOut * zoom }} />}
                {enter && <b className="joint in" title="Transition in" style={{ width: Math.min(length(c) / 2, TRANSITION) * zoom }} />}
                {exit && <b className="joint out" title="Transition out" style={{ width: Math.min(length(c) / 2, TRANSITION) * zoom }} />}
                {fxBadge(c)}
                {hearing[c.id] !== undefined && <span className="hearing" role="progressbar" aria-valuenow={Math.floor(hearing[c.id] * 100)}><u style={{ width: `${hearing[c.id] * 100}%` }} /><b>Transcribing {Math.floor(hearing[c.id] * 100)}%</b></span>}
                <span>{type === 'text' ? 'Text: ' : ''}{name}{c.speed && c.speed !== 1 ? ` · ${Math.round(c.speed * 100)}%` : ''}</span>
                {tool === 'select' && length(c) * zoom > 24 && (['fadeIn', 'fadeOut'] as const).map((side) => (
                  <em key={side} className={`fade-grip ${side}`} title={side === 'fadeIn' ? 'Drag to fade in' : 'Drag to fade out'} style={{ [side === 'fadeIn' ? 'left' : 'right']: Math.max(0, (c.fx?.[side] ?? 0) * zoom - 5) }} onPointerDown={(e) => pressFade(e, c, side)} />
                ))}
                <i className="in" onPointerDown={(e) => pressEdge(e, c, 'in')} />
                <i className="out" onPointerDown={(e) => pressEdge(e, c, 'out')} />
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  // What is applied to a clip, and how far a render of it has got.
  const fxBadge = (c: Clip) => {
    const fx = c.fx ?? {}
    const names = [
      busy[c.id] !== undefined && `${busy[c.id].label} · Processing ${Math.round(busy[c.id].done * 100)}%`,
      ...Object.keys(fx.process ?? {}).map((k) => PROCESS_NAMES[k]),
      EFFECTS[fx.effect ?? '']?.name, fx.color && 'Color', fx.mask && 'Mask', fx.sound?.split(',').map((n) => AUDIO_EFFECTS[n]).join(' + '), (fx.enter || fx.exit) && (ANIMATIONS[fx.enter ?? fx.exit!] ?? 'Transition'), ZOOMS[fx.zoom ?? ''],
    ].filter(Boolean) as string[]
    if (!names.length) return null
    return (
      <b className="badge-fx" title={names.join(', ')} onPointerDown={(e) => e.stopPropagation()} onClick={() => openClip(c.id, tracks.find((x) => x.id === c.track)?.kind === 'audio' ? 'Audio' : 'Effects')}>
        <strong>fx</strong> {names[0]}{names.length > 1 ? ` +${names.length - 1}` : ''}<ChevronRight />
        {busy[c.id] !== undefined && <u style={{ width: `${busy[c.id].done * 100}%` }} />}
      </b>
    )
  }

  const newLayer = (kind: Kind) => commit(project, { ...project, tracks: withLayer(tracks, clips, kind) })

  const words = captions(project, true)
  const keyOf = (w: Caption) => `${w.asset}:${w.index}`
  const rowKeys = (r: number) => words.filter((w) => w.row === r).map(keyOf)
  // Adding what is already picked takes it out again.
  const choose = (keys: string[], add: boolean) => {
    select(new Set())
    selectWord(null)
    setPicked((now) => {
      const next = new Set(add ? now : [])
      const all = add && keys.every((k) => now.has(k))
      for (const k of keys) all ? next.delete(k) : next.add(k)
      return next
    })
  }
  const wordContext = (e: React.MouseEvent, keys: string[], row: number, edit?: string) => {
    e.preventDefault()
    e.stopPropagation()
    if (!keys.every((k) => picked.has(k))) choose(keys, false)
    setWordMenu({ x: e.clientX, y: e.clientY, row, edit })
  }
  // Every caption keeps its own block however far out the zoom is; only those in view are built.
  const format = chosenFormat(project)
  // With a word count chosen, one block holds the words that show together.
  const blocks = format ? captionGroups(words, format) : words.map((w) => [w])
  const captionRow = (r: number) => blocks.filter((g) => g[0].row === r && g.at(-1)!.end * zoom > from && g[0].start * zoom < to).map(wordBlock)

  const rows = Array.from({ length: captionRows(project) }, (_, i) => i).reverse()
  const hidden = (r: number) => project.captionsOff || !!project.hiddenRows?.includes(r)

  // A caption can be dragged to another caption layer.
  const pressWord = (e: ReactPointerEvent, group: Caption[]) => {
    const w = group[0]
    const mine = group.map(keyOf)
    if (e.button !== 0 || tool === 'hand') return
    e.stopPropagation()
    // Ctrl adds or removes one caption, Shift takes everything from the last one.
    const key = `${w.asset}:${w.index}`
    if (e.ctrlKey || e.metaKey || e.shiftKey) {
      const next = new Set(picked)
      const from = lastWord.current
      if (e.shiftKey && from) {
        const [a, b] = [Math.min(from.start, w.start), Math.max(from.start, w.start)]
        for (const x of words) if (x.row === w.row && x.start >= a && x.start <= b) next.add(`${x.asset}:${x.index}`)
        for (const k of mine) next.add(k)
      } else if (next.has(key)) for (const k of mine) next.delete(k)
      else for (const k of mine) next.add(k)
      lastWord.current = w
      selectWord(null)
      return setPicked(next)
    }
    lastWord.current = w
    // Pressing one of several picked things keeps them all, so they can be dragged together.
    const both = picked.has(key) && selected.size > 0
    if (!both) select(new Set())
    const all = picked.has(key) && (both || picked.size > mine.length) ? picked : new Set(mine)
    setPicked(all)
    selectWord({ asset: w.asset, index: w.index })
    if (t < w.start || t >= w.end) seek(w.start + 0.001)
    const rects = [...box.current!.querySelectorAll<HTMLElement>('.row-t[data-caption]')].map((el) => [Number(el.dataset.caption), el.getBoundingClientRect()] as const)
    const moving = words.filter((x) => all.has(`${x.asset}:${x.index}`))
    const points = [0, t, ...clips.flatMap((c) => [c.start, end(c)]), ...words.filter((x) => !all.has(`${x.asset}:${x.index}`)).flatMap((x) => [x.start, x.end])]
    const first = Math.min(...moving.map((x) => x.start), ...(both ? clips.filter((c) => selected.has(c.id)).map((c) => c.start) : []))
    const x0 = e.clientX
    let moved = { keys: all, by: 0 }
    reshape(e, (dt, m, down) => {
      const y = m.clientY + down
      const hit = rects.find(([, r]) => y >= r.top && y < r.bottom)
      const row = hit ? hit[0] : y < rects[0][1].top ? Math.min(9, captionRows(project)) : w.row
      // A small sideways wobble while going up or down does not count.
      let by = Math.abs(m.clientX - x0) < 8 ? 0 : dt
      if (by && magnet) {
        let best = PULL / zoom
        for (const x of moving) for (const edge of [x.start, x.end]) for (const p of points)
          if (Math.abs(p - edge - dt) < best) { best = Math.abs(p - edge - dt); by = p - edge }
      }
      by = Math.max(by, -first)
      const next = moveCaptions(project, all, by, row - w.row)
      moved = { keys: next.keys, by }
      return both && by ? { ...next.project, ...move(next.project.clips, next.project.tracks, selected, by, { video: 0, audio: 0 }) } : next.project
    }, () => { setPicked(new Set(mine)); if (both) select(new Set()) })
    addEventListener('pointerup', () => { if (moved.by) { selectWord(null); setPicked(moved.keys) } }, { once: true })
  }

  const wordBlock = (group: Caption[]) => {
    const [w, keys] = [group[0], group.map(keyOf)]
    const id = `${w.asset}:${w.index}:${w.start}`
    const said = group.map((x) => x.text).join(' ')
    const style = { left: w.start * zoom, width: Math.max(3, (group.at(-1)!.end - w.start) * zoom - 1) }
    // Words typed into a block go to its words in order; the last one takes what is left over.
    const save = (value: string) => {
      setEditing('')
      const parts = value.trim().split(/\s+/)
      let next = project
      for (let i = group.length - 1; i >= 0; i--) next = editWord(next, group[i].asset, group[i].index, i === group.length - 1 ? parts.slice(i).join(' ') : parts[i] ?? '')
      if (next !== project) commit(project, next)
    }
    if (editing === id)
      return (
        <input key={id} className="word" autoFocus aria-label="Caption text" defaultValue={said} style={{ ...style, width: Math.max(90, style.width), zIndex: 2 }}
          onPointerDown={(e) => e.stopPropagation()} onFocus={(e) => e.target.select()} onBlur={(e) => save(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = said; e.currentTarget.blur() } }} />
      )
    return (
      <button key={id} data-key={keys[0]} className={`word${keys.some((k) => picked.has(k)) || (word?.asset === w.asset && group.some((x) => x.index === word.index)) ? ' selected' : ''}`}
        onContextMenu={(e) => wordContext(e, keys, w.row, id)} style={style} title={`${said} (double-click to edit, drag to another layer, Del to remove)`}
        onPointerDown={(e) => pressWord(e, group)} onDoubleClick={() => setEditing(id)}>
        {style.width > 8 && said}
      </button>
    )
  }

  return (
    <div className={`scroller tool-${tool}`} ref={box} onPointerDown={background} onScroll={(e) => setLeft(Math.floor(e.currentTarget.scrollLeft / 200) * 200)}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setGhost(null) }}
      onDragOver={(e) => {
        if (!['asset', 'stock'].some((k) => e.dataTransfer.types.includes(k))) return
        e.preventDefault()
        e.stopPropagation()
        hover(e)
        if (!e.dataTransfer.types.includes('asset')) return
        const h = held.current
        if (Math.hypot(e.clientX - h.x, e.clientY - h.y) > 6) Object.assign(h, { x: e.clientX, y: e.clientY, since: performance.now(), armed: false })
        h.armed = performance.now() - h.since > HOLD && !!clipUnder(e.clientX, e.clientY, new Set())
        setTip(h.armed ? { x: e.clientX, y: e.clientY, text: 'Insert inside this clip' } : null)
      }}
      onDrop={drop}>
      <div className="rows" style={{ width: LABEL + lane }}>
        <div className="row-t ruler-row">
          <div className="label timecode" />
          <div className="ruler" style={{ width: lane, ['--tick' as string]: `${(step * zoom) / (step <= 1 / fps ? 1 : Math.min(10, Math.round(step * fps)))}px` }} onPointerDown={(e) => {
            if (annotating && e.button === 0) mark(timeAt(e.clientX))
            scrub(e)
          }}>
            {ticks.map((s) => <span key={s} style={{ left: s * zoom }}>{timecode(s, fps)}</span>)}
            {covered.map(([a, b]) => <em key={a} style={{ left: a * zoom, width: (b - a) * zoom }} />)}
            {marks.map((m, i) => <i key={m.id} className="mark" style={{ left: m.t * zoom }} title={`Note ${i + 1}`}>{i + 1}</i>)}
            <b className="head" style={{ left: t * zoom }} />
          </div>
        </div>
        <div className="row-t space"><div className="label" /></div>
        {rows.map((r) => (
          <div className="row-t small" key={r} data-caption={r} onContextMenu={(e) => { e.preventDefault(); setWordMenu({ x: e.clientX, y: e.clientY, row: r }) }}>
            <div className="label" title="Click to select every caption on this layer; Ctrl+click adds another layer" onClick={(e) => { if (!(e.target as HTMLElement).closest('button')) choose(rowKeys(r), e.ctrlKey || e.metaKey) }}>
              <span className="badge" title={`Caption layer ${r + 1}`}>C{r + 1}</span>
              <button title={`Show or hide C${r + 1}`} aria-pressed={hidden(r)} onClick={() => commit(project, project.captionsOff ? { ...project, captionsOff: false } : hideRow(project, r))}>
                {hidden(r) ? <EyeOff /> : <Eye />}
              </button>
              <button title={`Delete C${r + 1} and its captions (Ctrl+Z undoes)`} onClick={() => { commit(project, removeCaptionRow(project, r)); setPicked(new Set()); selectWord(null) }}><Trash2 /></button>
            </div>
            <div className={`lane${hidden(r) ? ' off' : ''}`} style={{ width: lane }}>
              {captionRow(r)}
            </div>
          </div>
        ))}
        {videos.map(row)}
        <div className="divider" title="Drag up or down to move the layers (Alt+Shift+wheel makes them all bigger or smaller)" onPointerDown={divide} />
        {audios.map(row)}
        <div className="row-t add">
          <div className="label">
            <button title="Add video layer" onClick={() => newLayer('video')}><Plus /><Video /></button>
            <button title="Add audio layer" onClick={() => newLayer('audio')}><Plus /><Music /></button>
            <button title="Add caption layer" onClick={() => commit(project, { ...project, captionRows: captionRows(project) + 1 })}><Plus /><Captions /></button>
          </div>
        </div>
        <div className="row-t space"><div className="label" /></div>
        {caught !== null && <div className="snap-line" style={{ left: LABEL + caught * zoom }} />}
        {ghosts()}
        <div className="playhead" style={{ left: LABEL + t * zoom }} onPointerDown={scrub} />
        {band && <div className="band" style={band} />}
        {wordMenu && (
          <Menu x={wordMenu.x} y={wordMenu.y} onClose={closeWordMenu}>
            {[
              wordMenu.edit && picked.size < 2 ? ['Edit text', () => setEditing(wordMenu.edit!)] as const : null,
              picked.size ? [`Convert selected (${picked.size}) to text layers`, () => { toText(picked); setPicked(new Set()) }] as const : null,
              [`Convert all (${captions(project, true).length}) to text layers`, () => { toText(new Set(captions(project, true).map((w) => `${w.asset}:${w.index}`))); setPicked(new Set()) }] as const,
              [`Select all on C${wordMenu.row + 1}`, () => choose(rowKeys(wordMenu.row), false)] as const,
              ['Select all captions', () => choose(words.map(keyOf), false)] as const,
              [project.captionsOff ? 'Show captions' : 'Hide captions', () => commit(project, { ...project, captionsOff: !project.captionsOff })] as const,
              picked.size ? [`Delete ${picked.size} (Del)`, () => { commit(project, dropCaptions(project, picked)); setPicked(new Set()); selectWord(null) }] as const : null,
            ].flatMap((item) => (item ? [<button key={item[0]} role="menuitem" onClick={() => { item[1](); closeWordMenu() }}>{item[0]}</button>] : []))}
          </Menu>
        )}
        {tip && <output className="tip" style={{ left: tip.x + 12, top: tip.y - 34 }}>{tip.text}</output>}
      </div>
    </div>
  )
}

// Hours, minutes, seconds and frames.
export function timecode(seconds: number, fps = 30) {
  const base = Math.round(fps)
  const frames = Math.round(seconds * base)
  return [Math.floor(frames / (base * 3600)), Math.floor(frames / (base * 60)) % 60, Math.floor(frames / base) % 60, frames % base].map((n) => String(n).padStart(2, '0')).join(':')
}
