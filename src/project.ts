import { BUNDLED } from './font-list.ts'
import { captionLookOf } from './captionDraw.ts'
import { groups, shownAs, type CaptionFormat } from './captionFormat.ts'
import { active, keyRow } from './look.ts'
import { clipJob, jobKey, rendered, type Job } from './process.ts'
import { audioStack } from './audio.ts'
import { animated, corners, fxAt, sourceTime, thin, valueAt } from './anim.ts'
import { motion } from './fx.ts'
import { heard, move, type Clip, type Graphic, type Kind, type Track, GRAPHIC_IN, addTrack, clipAt, end, length, live, ms, newId, newTrack } from './timeline.ts'
export { addTrack, newTrack }

export type Asset = {
  id: string; path: string; url: string; name: string; kind: Kind
  thumb: string; hasAudio: boolean; duration: number; width: number; height: number; folder?: string; image?: boolean
  from?: { path: string; start: number; length: number } // where a cut-out was cut from
  cutout?: boolean // background removed, see-through where it was
  alpha?: boolean // a see-through video, such as a rendered graphic
  template?: { id: string; props: Record<string, unknown> } // rendered from a motion graphic template
  nest?: { tracks: Track[]; clips: Clip[] } // what a nest was made from, so it can be opened up again
  trimIn?: number // only while being placed: the part marked in the source viewer starts here
}
export type Word = { gone?: boolean; text: string; start: number; end: number; row?: number; style?: CaptionText } // row: caption layer, 0 is lowest
// How one caption (or all of them) is changed from the look and its layer. `width` is the outline, in pixels at 1080.
export type CaptionText = Partial<Place> & { font?: string; color?: string; outline?: string; width?: number; look?: string; accentFont?: string; accentColor?: string; anim?: string; labels?: string }
export type Place = { x: number; y: number; size: number } // centre as fractions of the frame; size of the shorter side
export type Sequence = { id: string; name: string; tracks: Track[]; clips: Clip[]; ratio: string; fps?: number; rate?: number }
export type Project = {
  audio?: import('./audio').Bag // the timeline's main bus
  assets: Asset[]; folders: { id: string; name: string }[]
  words: Record<string, Word[]>; captionsOff: boolean; hiddenRows?: number[]
  // The open timeline lives in `tracks`, `clips` and `ratio`; its entry in `timelines` is refreshed on switching.
  tracks: Track[]; clips: Clip[]; ratio: string; fps?: number; rate?: number
  captionRows?: number; captionStyle?: Record<number, Place>; captionLook?: string; captionFormat?: CaptionFormat; captionText?: CaptionText
  timelines: Sequence[]; active: string
  scaling?: 'fit' | 'fill'; colour?: 'rec709' | 'srgb'
  dir?: string // where the files made for this project are kept
  // Imported subtitle files. Their lines live in `words` under the same id; `on` is the timeline they are placed on.
  subs?: Sub[]
}
export type Sub = { id: string; name: string; path: string; at: number; on: string; folder?: string; lines?: Word[] }

// Reads the cues of an .srt file; tags and line breaks are dropped.
export function parseSrt(text: string): Word[] {
  const time = (s: string) => { const [h, m, rest] = s.split(':'); return +h * 3600 + +m * 60 + Number(rest?.replace(',', '.')) }
  return text.replace(/\r/g, '').split(/\n\s*\n/).flatMap((block) => {
    const lines = block.split('\n')
    const i = lines.findIndex((l) => l.includes('-->'))
    if (i < 0) return []
    const [start, end] = lines[i].split('-->').map((s) => time(s.trim().split(' ')[0]))
    const said = lines.slice(i + 1).join(' ').replace(/<[^>]*>|\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim()
    return said && end > start ? [{ text: said, start: ms(start), end: ms(end) }] : []
  })
}

// Puts a subtitle file on the open timeline, on a caption layer of its own if captions are already there.
export function placeSub(p: Project, sub: Omit<Sub, 'on'>, lines: Word[]): Project {
  const row = captions(p, true).some((c) => c.asset !== sub.id) ? captionRows(p) : 0
  const style = p.captionStyle?.[row] ?? { x: 0.5, y: 0.86, size: 0.045 }
  return {
    ...p, subs: [...(p.subs ?? []).filter((s) => s.id !== sub.id), { ...sub, on: p.active }],
    words: { ...p.words, [sub.id]: lines.map((w) => ({ ...w, gone: false, row })) },
    captionStyle: { ...p.captionStyle, [row]: style },
  }
}

const track = (id: string, kind: Kind, name: string): Track => ({ id, kind, name, muted: false, hidden: false })
const startTracks = () => [track('v1', 'video', 'Video'), track('a1', 'audio', 'Audio'), track('a2', 'audio', 'Music')]

export const empty: Project = {
  assets: [], folders: [], words: {}, captionsOff: false, clips: [], ratio: 'auto', tracks: startTracks(),
  timelines: [{ id: 't1', name: 'Timeline 1', tracks: [], clips: [], ratio: 'auto' }], active: 't1',
}

// The timelines with the open one written back.
const stored = (p: Project) => p.timelines.map((s) => (s.id === p.active ? { ...s, tracks: p.tracks, clips: p.clips, ratio: p.ratio, fps: p.fps, rate: p.rate } : s))

export function openTimeline(p: Project, id: string): Project {
  const next = p.timelines.find((s) => s.id === id)
  if (!next || id === p.active) return p
  return { ...p, timelines: stored(p), active: id, tracks: next.tracks, clips: next.clips, ratio: next.ratio, fps: next.fps, rate: next.rate }
}

export function addTimeline(p: Project, name?: string): Project {
  const s: Sequence = { id: newId(), name: name || `Timeline ${p.timelines.length + 1}`, tracks: startTracks(), clips: [], ratio: p.ratio, fps: p.fps, rate: p.rate }
  return openTimeline({ ...p, timelines: [...stored(p), s] }, s.id)
}

export function deleteTimeline(p: Project, id: string): Project {
  if (p.timelines.length < 2) return p
  const base = id === p.active ? openTimeline(p, p.timelines.find((s) => s.id !== id)!.id) : p
  return { ...base, timelines: base.timelines.filter((s) => s.id !== id) }
}

export function removeAssets(p: Project, ids: Set<string>): Project {
  const keep = (c: Clip) => !ids.has(c.assetId)
  return {
    ...p, assets: p.assets.filter((a) => !ids.has(a.id)), clips: p.clips.filter(keep),
    subs: p.subs?.filter((x) => !ids.has(x.id)), words: Object.fromEntries(Object.entries(p.words).filter(([id]) => !p.subs?.some((x) => x.id === id && ids.has(id)))),
    timelines: p.timelines.map((s) => ({ ...s, clips: s.clips.filter(keep) })),
  }
}

// Put an asset on a track at `start` (end of the track if omitted). A video brings its sound as a linked clip.
export function insert(p: Project, a: Asset, trackId?: string, start?: number): { clips: Clip[]; ids: Set<string> } {
  const base = p.tracks.filter((t) => t.kind === a.kind)
  const target = base.find((t) => t.id === trackId)?.id ?? (a.kind === 'video' ? base.at(-1)!.id : (base[1] ?? base[0]).id)
  const sound = a.kind === 'video' && a.hasAudio ? p.tracks.find((t) => t.kind === 'audio')!.id : null
  const lanes = sound ? [target, sound] : [target]
  const at = ms(start ?? p.clips.filter((c) => lanes.includes(c.track)).reduce((m, c) => Math.max(m, end(c)), 0))
  const link = newId()
  const from = a.image ? GRAPHIC_IN : a.trimIn ?? 0 // a still picture can be stretched both ways
  const added = lanes.map((lane) => ({ id: newId(), assetId: a.id, track: lane, start: at, in: from, out: ms(from + a.duration), link, volume: 1, ...(p.words[a.id]?.length && { noCaptions: true }) }))
  return { clips: [...p.clips, ...added], ids: new Set(added.map((c) => c.id)) }
}

// Files dragged onto the timeline. On a layer of their own kind they go there and win over what is under them;
// anywhere else they take a free layer, so nothing is cut.
export function dropAt(p: Project, list: Asset[], at: number, trackId?: string): Project {
  let next = p
  let start = Math.max(0, at)
  for (const a of list) {
    if (next.tracks.some((t) => t.id === trackId && t.kind === a.kind)) {
      const added = insert(next, a, trackId, start)
      next = { ...next, ...move(added.clips, next.tracks, added.ids, 0, { video: 0, audio: 0 }) }
    } else next = placeAt(next, a, start)
    start += a.duration
  }
  return next
}

export type Caption = Word & { asset: string; index: number; row: number }

export const captionStyle = (p: Project, row: number): Place => p.captionStyle?.[row] ?? { x: 0.5, y: Math.max(0.08, 0.8 - row * 0.1), size: 0.075 }
export const wordStyle = (p: Project, w: { row: number; style?: CaptionText }) => {
  const id = w.style?.look ?? p.captionText?.look ?? p.captionLook
  const look = captionLookOf(id)
  // A poster look has its own place on the frame until the user gives the caption one.
  const made = { ...captionStyle(p, w.row), ...(look && 'place' in look && (look.place as { x: number; y: number })), ...p.captionText, ...w.style, look: id }
  if (!look && made.font && BUNDLED.includes(made.font)) made.look = 'plain'
  return made
}
export const captionRows = (p: Project) =>
  captions(p, true).reduce((n, c) => Math.max(n, c.row + 1), p.captionRows ?? 0) // words no longer showing hold no layer

export function setWordRow(p: Project, asset: string, index: number, row: number): Project {
  const list = p.words[asset]
  if (!list?.[index] || (list[index].row ?? 0) === row) return p
  return { ...p, captionRows: captionRows(p), words: { ...p.words, [asset]: list.map((w, i) => (i === index ? { ...w, row } : w)) } }
}

// Several captions change layer together, each by the same number of layers.
export function shiftWordRows(p: Project, keys: Set<string>, by: number): Project {
  let next = p
  for (const key of keys) {
    const cut = key.lastIndexOf(':')
    const [asset, index] = [key.slice(0, cut), Number(key.slice(cut + 1))]
    const w = p.words[asset]?.[index]
    if (w) next = setWordRow(next, asset, index, Math.max(0, Math.min(9, (w.row ?? 0) + by)))
  }
  return next
}

// Gives these captions times of their own on the timeline, apart from any clip. `keys` maps old "asset:index" to new.
// With `hide`, the words they came from stop showing.
export function detachCaptions(p: Project, list: Caption[], hide = false): { project: Project; keys: Map<string, string> } {
  const words = { ...p.words }
  let subs = p.subs ?? []
  const keys = new Map<string, string>()
  for (const w of list) {
    const old = `${w.asset}:${w.index}`
    if (keys.has(old) || subs.some((s) => s.id === w.asset && s.on === p.active)) { if (!keys.has(old)) keys.set(old, old); continue }
    const id = `free-${p.active}-${w.asset}`
    let sub = subs.find((s) => s.id === id)
    if (!sub) {
      const name = p.assets.find((a) => a.id === w.asset)?.name.replace(/\.[^.]+$/, '') ?? 'Captions'
      subs = [...subs, (sub = { id, name: `${name} captions`, path: '', at: 0, on: p.active })]
    }
    keys.set(old, `${id}:${words[id]?.length ?? 0}`)
    words[id] = [...(words[id] ?? []), { text: w.text, start: ms(w.start - sub.at), end: ms(w.end - sub.at), row: w.row, ...(w.style && { style: w.style }) }]
    if (hide) words[w.asset] = words[w.asset].map((x, i) => (i === w.index ? { ...x, gone: true } : x))
  }
  return { project: { ...p, words, subs }, keys }
}

// Captions stay where they are when the clips they were heard through are taken away.
export function keepCaptions(p: Project, removed: (c: Clip) => boolean): Project {
  const id = (w: Caption) => `${w.asset}:${w.index}:${w.start}`
  const left = new Set(captions({ ...p, clips: p.clips.filter((c) => !removed(c)) }, true).map(id))
  return detachCaptions(p, captions(p, true).filter((w) => !left.has(id(w)))).project
}

// Picked captions slide `by` seconds along the timeline and `rows` layers up.
export function moveCaptions(p: Project, keys: Set<string>, by: number, rows: number): { project: Project; keys: Set<string> } {
  let next = p
  if (by) {
    const free = detachCaptions(p, captions(p, true).filter((w) => keys.has(`${w.asset}:${w.index}`)), true)
    keys = new Set(free.keys.values())
    const words = { ...free.project.words }
    for (const key of keys) {
      const cut = key.lastIndexOf(':')
      const [asset, index] = [key.slice(0, cut), Number(key.slice(cut + 1))]
      words[asset] = words[asset].map((w, i) => (i === index ? { ...w, start: ms(w.start + by), end: ms(w.end + by) } : w))
    }
    next = { ...free.project, words }
  }
  return { project: rows ? shiftWordRows(next, keys, rows) : next, keys }
}

// Transcript words of the sounds you can hear, moved to where their clips sit now.
let kept: { words: unknown; clips: unknown; tracks: unknown; subs: unknown; on: string; list: Caption[] } | null = null
export function captions(p: Project, evenIfOff = false): Caption[] {
  if (p.captionsOff && !evenIfOff) return []
  // A long transcript is costly to place, and nearly every render asks for the same one.
  if (kept?.words !== p.words || kept.clips !== p.clips || kept.tracks !== p.tracks || kept.subs !== p.subs || kept.on !== p.active) kept = { words: p.words, clips: p.clips, tracks: p.tracks, subs: p.subs, on: p.active, list: place(p) }
  // A hidden caption layer is left out of the picture and every file, but the timeline (evenIfOff) still shows it.
  return !evenIfOff && p.hiddenRows?.length ? kept.list.filter((c) => !p.hiddenRows!.includes(c.row)) : kept.list
}
// The words of the layers that are not hidden, whether or not captions are switched on.
export const spoken = (p: Project) => captions(p, true).filter((c) => !p.hiddenRows?.includes(c.row))
export const hideRow = (p: Project, row: number): Project =>
  ({ ...p, hiddenRows: p.hiddenRows?.includes(row) ? p.hiddenRows.filter((r) => r !== row) : [...(p.hiddenRows ?? []), row] })

// The captions said again on a new layer on top, cut as `format` says. The layers they came from are hidden, not lost.
export function captionLayer(p: Project, format: CaptionFormat): Project {
  const source = spoken(p)
  const row = captionRows(p)
  if (!source.length || row > 9) return p
  const words = { ...p.words }
  const done = new Set<string>() // a file used twice still gets its words once
  for (const c of source) {
    const key = `${c.asset}:${c.index}`
    if (done.has(key)) continue
    done.add(key)
    words[c.asset] = [...words[c.asset], { ...p.words[c.asset][c.index], row }]
  }
  return {
    ...p, words, captionRows: row + 1, captionsOff: false, captionFormat: { ...format, exact: true },
    captionStyle: { ...p.captionStyle, [row]: captionStyle(p, source[0].row) },
    hiddenRows: [...new Set([...(p.hiddenRows ?? []), ...source.map((c) => c.row)])],
  }
}
function place(p: Project): Caption[] {
  const audible = new Set(p.tracks.filter((t) => t.kind === 'audio' && live(p.tracks, t)).map((t) => t.id))
  const heard = p.clips.filter((c) => audible.has(c.track) && !c.disabled && !c.noCaptions)
  // Where a cut file carries straight on, a word on the cut is still said whole.
  const follows = (a: Clip, b: Clip) => a.assetId === b.assetId && Math.abs(end(a) - b.start) < 0.002 && Math.abs(a.out - b.in) < 0.002
  const all = heard.flatMap((c) => {
    const low = heard.some((o) => follows(o, c)) ? -Infinity : c.in
    const high = heard.some((o) => follows(c, o)) ? Infinity : c.out
    return (p.words[c.assetId] ?? []).flatMap((w, index) => {
      const mid = (w.start + w.end) / 2
      if (w.gone || mid < c.in || mid >= c.out) return []
      const at = (source: number) => ms(c.start + (Math.max(low, Math.min(high, source)) - c.in) / (c.speed ?? 1))
      return [{ text: w.text, start: at(w.start), end: at(w.end), asset: c.assetId, index, row: w.row ?? 0, ...(w.style && { style: w.style }) }]
    })
  })
  for (const s of p.subs ?? []) if (s.on === p.active) (p.words[s.id] ?? []).forEach((w, index) => {
    if (!w.gone) all.push({ text: w.text, start: ms(s.at + w.start), end: ms(s.at + w.end), asset: s.id, index, row: w.row ?? 0, ...(w.style && { style: w.style }) })
  })
  all.sort((a, b) => a.start - b.start)
  // One word at a time on each caption layer.
  const next = new Map<number, number>() // row -> start of the word after this one
  for (let i = all.length - 1; i >= 0; i--) {
    const w = all[i]
    w.end = Math.min(w.end, next.get(w.row) ?? w.end)
    next.set(w.row, w.start)
  }
  return all.filter((w) => w.end > w.start)
}

// A text style from the Library, put on texts that are already there: their words, place and size stay.
export function restyle(p: Project, ids: Set<string>, style: Partial<Graphic>): Project {
  const { color, font, bold, italic, underline, caps, tracking, leading, stroke, shadow, background } = style
  const look = { color: color ?? '#ffffff', font, bold, italic, underline, caps, tracking, leading, stroke, shadow, background }
  return { ...p, clips: p.clips.map((c) => (ids.has(c.id) && c.graphic?.type === 'text' ? { ...c, graphic: { ...c.graphic, ...look } } : c)) }
}

// The count the user picked, if any: it cuts the captions, the transcript and the timeline alike.
export const chosenFormat = (p: Project) => (p.captionFormat?.exact && p.captionFormat.mode !== 'auto' ? p.captionFormat : undefined)
export const captionGroups = (list: Caption[], f: CaptionFormat) =>
  [...new Set(list.map((w) => w.row))].flatMap((row) => groups(list.filter((w) => w.row === row), f)).sort((a, b) => a[0].start - b[0].start)

// Turns the chosen captions ("asset:word") into text clips on video layers that look the same.
// The words stay in the transcript, only hidden from the caption layer.
export function captionsToText(p: Project, keys: Set<string>): { project: Project; ids: Set<string> } {
  const ids = new Set<string>()
  let project = p
  // One text for each block the timeline shows, so as many come out as were picked.
  const format = chosenFormat(p)
  const all = captions(p, true)
  const chosen = (format ? captionGroups(all, format) : all.map((w) => [w]))
    .map((g) => ({ ...g[0], end: g.at(-1)!.end, text: g.map((w) => w.text).join(' '), keys: g.map((w) => `${w.asset}:${w.index}`) }))
    .filter((w) => w.keys.some((k) => keys.has(k)))
  // One new layer for each caption layer picked from, on top like the captions were.
  const lanes = new Map<number, string>()
  for (const row of [...new Set(chosen.map((w) => w.row))].sort((a, b) => a - b)) {
    const lane = newTrack(project.tracks, 'video')
    project = { ...project, tracks: addTrack(project.tracks, lane) }
    lanes.set(row, lane.id)
  }
  for (const [n, w] of chosen.entries()) {
    const s = wordStyle(p, w)
    // The caption style goes with it.
    const style = w.style?.look ?? p.captionText?.look ?? p.captionLook
    const made = addGraphic(project, { type: 'text', ...(style && { look: style }), text: w.text, x: s.x, y: s.y, w: 0.8, h: 0.1, size: s.size, font: s.font, color: s.color ?? '#ffffff', bold: true, stroke: { color: s.outline ?? '#000000', width: s.width === undefined ? 0.07 : s.width / 1080 / s.size } }, w.start, ms(Math.max(0.05, Math.min(w.end, chosen.slice(n + 1).find((x) => x.row === w.row)?.start ?? Infinity) - w.start)), lanes.get(w.row))
    // Text made from captions gets its own colour, so it stands apart on the timeline.
    project = { ...made.project, clips: made.project.clips.map((c) => (c.id === made.id ? { ...c, color: '#0d8b7d' } : c)) }
    ids.add(made.id)
  }
  if (!ids.size) return { project: p, ids }
  return { project: dropCaptions(project, new Set(chosen.flatMap((w) => w.keys))), ids }
}

// A text wearing a caption style, as words for the caption painter, timed from the clip's start: the whole text is
// one page, and its words come in one after another. It is painted in its own layer, so what is above covers it.
export function saidOf(c: Clip) {
  const g = c.graphic!
  const words = (g.text ?? '').split(/\s+/).filter(Boolean)
  const step = Math.min(0.25, (length(c) * 0.5) / Math.max(1, words.length))
  const style = { x: g.x, y: g.y, size: g.size * (g.scale ?? 1), look: g.look!, ...g.tuned }
  return words.map((text, i) => ({ text, start: ms(i * step), end: ms(i < words.length - 1 ? (i + 1) * step : length(c)), row: 0, one: true, style }))
}

// How much room a text takes: its centre's offset from the text's point, and its size, as fractions of the frame.
export type Measure = (g: Graphic) => { x: number; y: number; w: number; h: number }

// Texts that are on screen together, one under the other from upper left to lower right, so none covers another.
// They are made smaller together when they would not fit.
function stepped(flight: Clip[], measure: Measure): Clip[] {
  const n = flight.length
  const boxes = flight.map((c) => measure(c.graphic!))
  const gap = 0.035
  const k = Math.min(1, (0.84 - gap * (n - 1)) / boxes.reduce((sum, b) => sum + b.h, 0), 0.9 / Math.max(...boxes.map((b) => b.w)))
  const widest = k * Math.max(...boxes.map((b) => b.w))
  const span = Math.min(0.9, widest + 0.13 * (n - 1))
  const total = k * boxes.reduce((sum, b) => sum + b.h, 0) + gap * (n - 1)
  const middle = flight.reduce((sum, c) => sum + c.graphic!.y, 0) / n
  let top = Math.max(0.08, Math.min(0.92 - total, middle - total / 2))
  return flight.map((c, i) => {
    const b = boxes[i]
    const x = 0.5 - span / 2 + widest / 2 + (n > 1 ? i / (n - 1) : 0.5) * (span - widest) - b.x * k
    const y = top + (b.h * k) / 2 - b.y * k
    top += b.h * k + gap
    return { ...c, graphic: { ...c.graphic!, x, y, size: c.graphic!.size * k } }
  })
}

// Text clips set out as stairs of `count` steps, each coming at its own time and staying until the last step
// has had its turn. A silence starts a new flight.
export function staircase(p: Project, ids: Set<string>, count: number, measure: Measure): { project: Project; ids: Set<string> } {
  const texts = p.clips.filter((c) => ids.has(c.id) && c.graphic?.type === 'text').sort((a, b) => a.start - b.start)
  // A single text is stepped by its words.
  const only = texts.length === 1 ? (texts[0].graphic!.text ?? '').split(/\s+/).filter(Boolean) : []
  const parts = Math.min(count, only.length)
  const steps = parts > 1
    ? Array.from({ length: parts }, (_, i) => {
        const each = length(texts[0]) / parts
        const text = only.slice(Math.round((i * only.length) / parts), Math.round(((i + 1) * only.length) / parts)).join(' ')
        return { ...texts[0], id: i ? newId() : texts[0].id, link: newId(), start: ms(texts[0].start + i * each), out: ms(texts[0].in + each), graphic: { ...texts[0].graphic!, text } }
      })
    : texts
  if (steps.length < 2) return { project: p, ids: new Set() }
  const flights = steps.reduce<Clip[][]>((out, c) => {
    const last = out.at(-1)
    if (last && last.length < count && c.start - end(last.at(-1)!) <= 1) last.push(c)
    else out.push([c])
    return out
  }, [])
  let tracks = p.tracks
  const lanes = Array.from({ length: Math.max(...flights.map((f) => f.length)) }, () => {
    const lane = newTrack(tracks, 'video')
    tracks = addTrack(tracks, lane)
    return lane.id
  })
  const made = flights.flatMap((flight, f) => {
    // Never into the next flight's time, so two flights cannot be on screen together.
    const until = Math.min(Math.max(...flight.map(end)), flights[f + 1]?.[0].start ?? Infinity)
    return stepped(flight, measure).map((c, i) => ({ ...c, track: lanes[i], out: ms(c.in + Math.max(0.1, until - c.start)) }))
  })
  const gone = new Set(texts.map((c) => c.id))
  const clips = [...p.clips.filter((c) => !gone.has(c.id)), ...made]
  // Layers that held only these texts are not left behind empty.
  const left = new Set(clips.map((c) => c.track))
  const had = new Set(texts.map((c) => c.track))
  return { project: { ...p, clips, tracks: tracks.filter((t) => left.has(t.id) || !had.has(t.id) || ['v1', 'a1', 'a2'].includes(t.id)) }, ids: new Set(made.map((c) => c.id)) }
}

// After a style changes their size, texts that share the screen and now cover each other are spread out again.
export function unoverlap(p: Project, ids: Set<string>, measure: Measure): Project {
  const texts = p.clips.filter((c) => ids.has(c.id) && c.graphic?.type === 'text').sort((a, b) => a.start - b.start || a.graphic!.y - b.graphic!.y)
  const groups: Clip[][] = []
  let until = -Infinity
  for (const c of texts) {
    if (c.start < until - 0.01) groups.at(-1)!.push(c)
    else groups.push([c])
    until = Math.max(until, end(c))
  }
  const covers = (a: Clip, b: Clip) => {
    if (a.start >= end(b) - 0.01 || b.start >= end(a) - 0.01) return false
    const [m, n] = [measure(a.graphic!), measure(b.graphic!)]
    return Math.abs(a.graphic!.x + m.x - b.graphic!.x - n.x) * 2 < m.w + n.w && Math.abs(a.graphic!.y + m.y - b.graphic!.y - n.y) * 2 < m.h + n.h
  }
  const moved = new Map(groups.filter((g) => g.some((a, i) => g.slice(i + 1).some((b) => covers(a, b)))).flatMap((g) => stepped(g, measure)).map((c) => [c.id, c]))
  return moved.size ? { ...p, clips: p.clips.map((c) => moved.get(c.id) ?? c) } : p
}

// Hides captions from the caption layers; undo brings them back.
export function dropCaptions(p: Project, keys: Set<string>): Project {
  const words = Object.fromEntries(Object.entries(p.words).map(([asset, list]) => [asset, list.map((w, i) => (keys.has(`${asset}:${i}`) ? { ...w, gone: true } : w))]))
  return { ...p, words }
}

// Takes a caption layer away with the captions showing on it; the layers above come down one.
export function removeCaptionRow(p: Project, row: number): Project {
  const shown = new Set(captions(p, true).filter((w) => w.row === row).map((w) => `${w.asset}:${w.index}`))
  const gone = dropCaptions(p, shown)
  const words = Object.fromEntries(Object.entries(gone.words).map(([asset, list]) => [asset, list.map((w) => ((w.row ?? 0) < row ? w : { ...w, row: w.row! > row ? w.row! - 1 : 0 }))]))
  const places = Object.fromEntries(Object.entries(p.captionStyle ?? {}).flatMap(([k, v]) => (Number(k) === row ? [] : [[Number(k) > row ? Number(k) - 1 : Number(k), v]])))
  const hiddenRows = p.hiddenRows?.filter((r) => r !== row).map((r) => (r > row ? r - 1 : r))
  return { ...gone, words, captionStyle: places, captionRows: captionRows(p) - 1, hiddenRows }
}

// Change one word's text; an empty text removes it.
export function editWord(p: Project, asset: string, index: number, text: string): Project {
  const list = p.words[asset]
  if (!list?.[index] || list[index].text === text.trim()) return p
  const next = text.trim() ? list.map((w, i) => (i === index ? { ...w, text: text.trim() } : w)) : list.filter((_, i) => i !== index)
  return { ...p, words: { ...p.words, [asset]: next } }
}

// Put a graphic on the layer just above everything showing at that time, or on a new top layer.
export function addGraphic(p: Project, graphic: Graphic, start: number, duration = 5, onto?: string): { project: Project; id: string } {
  const videos = p.tracks.filter((t) => t.kind === 'video') // top first
  const highest = videos.findIndex((t) => p.clips.some((c) => c.track === t.id && c.start < start + duration && end(c) > start))
  let lane = videos.find((t) => t.id === onto) ?? (highest < 0 ? videos.at(-2) : videos[highest - 1])
  let tracks = p.tracks
  if (!lane) tracks = addTrack(tracks, (lane = newTrack(tracks, 'video')))
  const clip: Clip = { id: newId(), assetId: '', track: lane.id, start: ms(start), in: GRAPHIC_IN, out: ms(GRAPHIC_IN + duration), link: newId(), volume: 1, graphic }
  return { project: { ...p, tracks, clips: [...p.clips, clip] }, id: clip.id }
}

// An adjustment layer for sound: its effects are heard on everything while it lasts.
export function addSoundLayer(p: Project, start: number, duration = 5): { project: Project; id: string } {
  const free = p.tracks.find((t) => t.kind === 'audio' && !p.clips.some((c) => c.track === t.id && c.start < start + duration && end(c) > start))
  const lane = free ?? newTrack(p.tracks, 'audio')
  const clip: Clip = { id: newId(), assetId: '', track: lane.id, start: ms(start), in: GRAPHIC_IN, out: ms(GRAPHIC_IN + duration), link: newId(), volume: 1, graphic: ADJUSTMENT }
  return { project: { ...p, tracks: free ? p.tracks : addTrack(p.tracks, lane), clips: [...p.clips, clip] }, id: clip.id }
}

// A cut-out goes on a new layer right above the clip it was cut from, so every other layer stays where it is.
export function addCutout(p: Project, clipId: string, asset: Asset): { project: Project; id: string } {
  const project = { ...p, assets: [...p.assets, asset] }
  const source = p.clips.find((c) => c.id === clipId)
  if (!source) return { project, id: '' }
  const lane = newTrack(p.tracks, 'video')
  const tracks = [...p.tracks]
  tracks.splice(tracks.findIndex((t) => t.id === source.track), 0, lane)
  const from = asset.image ? GRAPHIC_IN : 0
  const clip: Clip = {
    id: newId(), assetId: asset.id, track: lane.id, start: source.start, in: from, out: ms(from + source.out - source.in),
    link: newId(), volume: 1, ...(source.speed && { speed: source.speed }), ...(source.fx && { fx: source.fx }),
  }
  return { project: { ...project, tracks, clips: [...p.clips, clip] }, id: clip.id }
}

export type PremiereClip = { path: string; start: number; end: number; in: number; speed: number }
export type Premiere = { name: string; skipped: number; sequences: { name: string; width: number; height: number; fps: number; video: PremiereClip[][]; audio: PremiereClip[][] }[] }

// A Premiere project as ours: one timeline per sequence. Clips whose file could not be opened are left out.
export function fromPremiere(data: Premiere, assets: Asset[]): Project {
  const byPath = new Map(assets.map((a) => [a.path, a]))
  const timelines: Sequence[] = data.sequences.map((s) => {
    const clips: Clip[] = []
    const links = new Map<string, string>() // picture and sound cut alike stay together
    const layers = (kind: Kind, lists: PremiereClip[][]) => (lists.length ? lists : [[]]).map((list, i) => {
      const layer = track(newId(), kind, `${kind === 'video' ? 'Video' : 'Audio'} ${i + 1}`)
      for (const c of list) {
        const a = byPath.get(c.path)
        if (!a) continue
        const same = `${c.path}|${ms(c.start)}|${ms(c.end)}`
        const link = links.get(same) ?? newId()
        links.set(same, link)
        const from = a.image ? GRAPHIC_IN : ms(c.in)
        const speed = a.image ? 1 : c.speed
        clips.push({ id: newId(), assetId: a.id, track: layer.id, start: ms(c.start), in: from, out: ms(from + (c.end - c.start) * speed), link, volume: 1, ...(speed !== 1 && { speed }) })
      }
      return layer
    })
    // Our video layers are listed top first.
    const tracks = [...layers('video', s.video).reverse(), ...layers('audio', s.audio)]
    return { id: newId(), name: s.name, tracks, clips, ratio: `${s.width}x${s.height}`, fps: s.fps }
  })
  // Open the busiest timeline.
  const first = [...timelines].sort((a, b) => b.clips.length - a.clips.length)[0]
  if (!first) throw new Error('That project has no clips to import.')
  return { ...empty, assets, timelines, active: first.id, tracks: first.tracks, clips: first.clips, ratio: first.ratio, fps: first.fps }
}

export const graphicName = (g: Graphic) => (g.type === 'template' ? g.text || 'Motion graphic' : g.type === 'adjust' ? 'Adjustment layer' : g.type === 'rect' && g.w >= 1 && g.h >= 1 ? 'Solid' : g.type === 'text' ? g.text || 'Text' : g.type === 'path' ? 'Drawing' : g.type[0].toUpperCase() + g.type.slice(1))
export const ADJUSTMENT: Graphic = { type: 'adjust', x: 0.5, y: 0.5, w: 1, h: 1, color: '#000000', size: 0 }

// The frame size of the preview and the export.
export function frameSize(p: Project): [number, number] {
  const custom = /^(\d+)x(\d+)$/.exec(p.ratio)
  if (custom) return [+custom[1], +custom[2]]
  if (p.ratio === '9:16') return [1080, 1920]
  if (p.ratio === '16:9') return [1920, 1080]
  if (p.ratio === '1:1') return [1080, 1080]
  const bottom = p.tracks.filter((t) => t.kind === 'video').reverse()
  const first = [...p.clips].sort((a, b) => a.start - b.start).find((c) => c.track === bottom[0].id)
    ?? p.clips.find((c) => clipAt(p.clips, c.track, c.start) && bottom.some((t) => t.id === c.track))
  const a = p.assets.find((x) => x.id === first?.assetId)
  return a?.width ? [a.width - (a.width % 2), a.height - (a.height % 2)] : [1920, 1080]
}

// Keyframes and depth are worked out here, frame by frame, into where the four corners go; export.cjs only follows them.
function moves(c: Clip, clip: Clip, W: number, H: number, size?: [number, number], scaling?: 'fit' | 'fill') {
  if (!animated(clip.fx)) return c.fx && { fx: c.fx }
  // `clip` is as on the timeline, `c` may be trimmed for a layer render.
  const fx = c.fx!
  const [from, to] = c.whole ?? [c.start, end(c)]
  const [aw, ah] = size ?? [W, H]
  const mode = size ? (fx.fit ?? scaling ?? 'fit') : 'none'
  const fit = mode === 'none' ? 1 : (mode === 'fill' ? Math.max : Math.min)(W / aw, H / ah)
  const [w, h] = [aw * fit, ah * fit * (size ? (fx.stretch ?? 1) : 1)]
  const { l = 0, t = 0, r = 0, b = 0 } = (size && fx.crop) || {}
  let box = { left: (l - 0.5) * w, right: (0.5 - r) * w, top: (t - 0.5) * h, bottom: (0.5 - b) * h }
  if (size && fx.flipX) box = { ...box, left: -box.right, right: -box.left }
  if (size && fx.flipY) box = { ...box, top: -box.bottom, bottom: -box.top }
  const step = 1 / 60
  const path: number[][] = []
  const alpha: number[][] = []
  for (let at = c.start; ; at += step) {
    const x = Math.min(at, end(c))
    const now = fxAt(c, x)!
    const m = motion(now, x - from, to - from)
    path.push([ms(x), ...corners(box, W, H, { x: (now.x ?? 0.5) + m.dx, y: (now.y ?? 0.5) + m.dy, z: now.z ?? 0, sx: (now.scale ?? 1) * m.scale, sy: (now.scale ?? 1) * m.scale, rz: now.rotation ?? 0, rx: now.rx ?? 0, ry: now.ry ?? 0 })])
    alpha.push([ms(x), Math.round((now.opacity ?? 1) * m.alpha * 1000) / 1000])
    if (x >= end(c)) break
  }
  // What the corners and the fading already hold is taken out, so it is not done twice.
  const { keys: _, z: __, rx: ___, ry: ____, x: _x, y: _y, scale: _s, rotation: _r, opacity: _o, zoom: _z, face: _f, fadeIn: _i, fadeOut: _u, enter, exit, ...rest } = fx
  return { fx: { ...rest, ...(enter === 'flash' && { enter }), ...(exit === 'flash' && { exit }) }, quad: thin(path, 0.4), ...(alpha.some((a) => a[1] < 1) && { alphas: thin(alpha, 0.004) }) }
}

// Volume keyframes, in seconds from the start of the clip.
function loudness(c: Clip) {
  const keys = c.fx?.keys?.volume
  if (!keys?.length) return null
  const rows: number[][] = []
  for (let u = 0; ; u += 0.05) {
    const x = Math.min(u, length(c))
    rows.push([ms(x), Math.round(valueAt(keys, sourceTime(c, c.start + x)) * 1000) / 1000])
    if (x >= length(c)) break
  }
  return { volumes: thin(rows, 0.005) }
}

// Everything the export needs, honouring hidden, muted and solo layers.
export function renderPlan(p: Project) {
  const [width, height] = frameSize(p)
  const source = (kind: Kind) => (clip: Clip) => {
    const c = { ...clip, fx: active(clip.fx) }
    // An adjustment layer draws nothing; its effect and colour work on the picture under it.
    const whole = c.whole && { whole: c.whole }
    if (c.graphic?.type === 'adjust') {
      const layer = { adjust: true, start: c.start, end: ms(c.start + length(c)), fx: c.fx ?? {}, size: [width, height], ...whole }
      const job = layerJob(p, clip)
      if (!job) return layer
      const made = rendered.get(jobKey(job))
      if (!made) throw new Error('The adjustment layer is still processing. Wait for its progress bar to finish.')
      // The rendered stretch covers what is under it; the layer's own effect and colour still go on top.
      return [{ path: made.path, in: 0, out: ms(length(c)), start: c.start, volume: 0, speed: 1 }, ...(c.fx?.effect || c.fx?.color ? [layer] : [])]
    }
    if (c.graphic) return { ...(c.graphic.type === 'text' && c.graphic.look && { said: saidOf(c) }), graphic: c.graphic, start: c.start, end: ms(c.start + length(c)), lead: ms(c.in - GRAPHIC_IN), ...whole, ...moves(c, clip, width, height) }
    const a = p.assets.find((x) => x.id === c.assetId)!
    // Effects that need a render play the finished copy; sound always comes from the original.
    const job = kind === 'video' ? clipJob(p, c) : null
    const made = job && rendered.get(jobKey(job))
    if (job && !made) throw new Error(`${a.name} is still processing. Wait for its progress bar to finish.`)
    // A rendered cut-out starts at its own zero, like the cut-out itself.
    const stack = kind === 'audio' ? audioStack(p, c) : null
    return {
      ...(stack && { stack }),
      ...whole, path: made?.path ?? a.path, in: c.in - (made?.from ?? 0), out: c.out - (made?.from ?? 0), start: c.start, volume: c.volume, speed: c.speed ?? 1,
      ...(a.image && { image: true }), ...((a.cutout || a.alpha || job?.options.chroma) && !a.image && { alpha: true }),
      ...(c.fx && { size: [a.width, a.height], key: keyRow(c.fx.key) }), ...(kind === 'video' ? moves(c, clip, width, height, [a.width, a.height], p.scaling) : { ...(c.fx && { fx: c.fx }), ...loudness(clip) }),
    }
  }
  const on = (kind: Kind) => p.tracks.filter((t) => t.kind === kind && live(p.tracks, t))
  const of = (tracks: Track[]) => tracks.flatMap((t) => p.clips.filter((c) => c.track === t.id && !c.disabled).flatMap((c) => [source(t.kind)(c)].flat()))
  return {
    width, height, duration: ms(p.clips.reduce((m, c) => Math.max(m, end(c)), 0)),
    video: of(on('video').reverse()), audio: on('audio').flatMap((t) => heard(p).clips.filter((c) => c.track === t.id && !c.disabled).flatMap((c) => [source('audio')(c)].flat())), fps: p.fps || 30, rate: p.rate || 48000, colour: p.colour ?? 'rec709', scaling: p.scaling ?? 'fit',
    captions: exported(p), captionLook: p.captionLook, captionFormat: p.captionFormat,
  }
}

// A look cuts the words into pages itself when it draws; plain captions arrive already cut.
function exported(p: Project) {
  const all = captions(p).map((c) => ({ ...c, style: wordStyle(p, c) }))
  const drawn = all.filter((c) => captionLookOf(c.style.look))
  return [...drawn, ...shownAs(all.filter((c) => !captionLookOf(c.style.look)), p.captionFormat)].map((c) => ({ ...c, ...c.style }))
}

const OLD_KEY = 'vid-editor-project'
const KEY = 'vid-editor-project-2'

function loadLegacy(): Project {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)!)
    if (saved) return { ...empty, ...saved }
    // The first version kept one gapless video list and one music list.
    const old = JSON.parse(localStorage.getItem(OLD_KEY)!)
    if (old) {
      let p: Project = { ...empty, assets: old.assets }
      for (const c of [...old.tl.video, ...old.tl.music]) {
        const a = p.assets.find((x) => x.id === c.assetId)
        if (!a) continue
        const next = insert(p, a)
        p = { ...p, clips: next.clips.map((x) => (next.ids.has(x.id) ? { ...x, in: c.in, out: c.out } : x)) }
      }
      return p
    }
  } catch { /* unreadable save: start empty */ }
  return empty
}

export type Entry = { id: string; name: string; updated: number; thumb?: string; file?: string; dirty?: boolean } // dirty: changed since its .recut file was last written
const INDEX = 'vid-editor-projects'
const at = (id: string) => `vid-editor-p:${id}`
const writeIndex = (list: Entry[]) => localStorage.setItem(INDEX, JSON.stringify(list))

// The project list; the single project of earlier versions becomes the first entry (its old key is left alone).
export function projects(): Entry[] {
  const raw = localStorage.getItem(INDEX)
  if (raw) return JSON.parse(raw)
  const old = loadLegacy()
  if (!old.assets.length && !old.clips.length) return []
  const entry = { id: newId(), name: 'Project 1', updated: Date.now() }
  localStorage.setItem(at(entry.id), JSON.stringify(old))
  writeIndex([entry])
  return [entry]
}

export function createProject(name: string, settings: Partial<Project>): string {
  const id = newId()
  localStorage.setItem(at(id), JSON.stringify({ ...empty, ...settings }))
  writeIndex([{ id, name, updated: Date.now() }, ...projects()])
  return id
}

// Asks where the project's files should live, then makes it; nothing is made when the user cancels.
export async function makeProject(name: string, settings: Partial<Project>): Promise<string | undefined> {
  const dir = await window.api.projectFolder(name)
  return dir ? createProject(name, { ...settings, dir }) : undefined
}

export function load(id: string): Project {
  try {
    return { ...empty, ...JSON.parse(localStorage.getItem(at(id))!) }
  } catch {
    return empty
  }
}

// ponytail: localStorage holds a few MB in all; move projects to files in userData if saving starts failing.
export function save(id: string, p: Project) {
  // A late autosave must not bring back a deleted project.
  if (!projects().some((e) => e.id === id)) return
  const changed = JSON.stringify(load(id)) !== JSON.stringify(p)
  localStorage.setItem(at(id), JSON.stringify(p))
  writeIndex(projects().map((e) => (e.id === id ? { ...e, updated: Date.now(), thumb: p.assets.find((a) => a.thumb)?.thumb, ...(changed && { dirty: true }) } : e)))
}

// The .recut file of this project is now up to date (or the question about it was answered).
export const markFile = (id: string, file?: string) => writeIndex(projects().map((e) => {
  if (e.id === id) return { ...e, dirty: false, ...(file && { file }) }
  // One file belongs to one project, so two never write over each other.
  return file && e.file === file ? { ...e, file: undefined } : e
}))
export const unsaved = (id: string) => {
  const p = load(id)
  return !!projects().find((e) => e.id === id)?.dirty && !!(p.clips.length || p.assets.length)
}
export const packProject = (id: string) => JSON.stringify({ recut: 1, name: projects().find((e) => e.id === id)!.name, project: load(id) })

export const renameProject = (id: string, name: string) => writeIndex(projects().map((e) => (e.id === id && e.name !== name ? { ...e, name, dirty: true } : e)))

export function deleteProject(id: string) {
  writeIndex(projects().filter((e) => e.id !== id))
  localStorage.removeItem(at(id))
  localStorage.removeItem(`versions-${id}`)
}

// Puts an asset at `start` without covering anything: a layer that is taken there gets a free or new one instead.
export function placeAt(p: Project, a: Asset, start: number, trackId?: string): Project {
  const made = insert(p, a, trackId, start)
  let { tracks } = p
  const clips = made.clips.map((c) => {
    if (!made.ids.has(c.id)) return c
    const busy = (id: string) => p.clips.some((o) => o.track === id && o.start < start + a.duration && end(o) > start)
    if (!busy(c.track)) return c
    const kind = tracks.find((t) => t.id === c.track)!.kind
    let lane = tracks.filter((t) => t.kind === kind).reverse().find((t) => !busy(t.id))
    if (!lane) tracks = addTrack(tracks, (lane = newTrack(tracks, kind)))
    return { ...c, track: lane.id }
  })
  return { ...p, tracks, clips }
}

// An adjustment layer with a shader or a transition is rendered: everything under it for its stretch of time, then
// the effect. A change to anything under it renders it again, so the transition stays wherever the layer is.
export function layerJob(p: Project, clip: Clip): Job | null {
  const o = clip.graphic?.type === 'adjust' ? clip.fx?.process : undefined
  if (!o?.shader && !o?.transition) return null
  const [from, to] = [clip.start, ms(clip.start + length(clip))]
  const tracks = p.tracks.slice(p.tracks.findIndex((t) => t.id === clip.track) + 1).filter((t) => t.kind === 'video')
  const under = new Set(tracks.map((t) => t.id))
  const clips = p.clips.filter((c) => under.has(c.track) && c.start < to - 0.001 && end(c) > from + 0.001).map((c) => {
    const speed = c.speed ?? 1
    const skip = Math.max(0, from - c.start) * speed
    return { ...c, start: ms(Math.max(0, c.start - from)), in: ms(c.in + skip), out: ms(Math.min(c.out, c.in + (to - c.start) * speed)), whole: [ms(c.start - from), ms(end(c) - from)] as [number, number] }
  })
  const [width, height] = frameSize(p)
  const fps = p.fps || 30
  try {
    const plan = { ...renderPlan({ ...p, tracks, clips, captionsOff: true, ratio: `${width}x${height}` }), duration: ms(to - from) }
    const { shader, transition } = o
    return { input: '', plan, image: false, fps, width, height, range: { from: 0, length: ms(to - from) },
      options: { ...(shader && { shader }), ...(transition && { transition: { ...transition, seconds: ms(to - from) } }) } }
  } catch {
    return null // something under it is still processing
  }
}
export const anyJob = (p: Project, c: Clip) => (c.graphic ? layerJob(p, c) : clipJob(p, c))

// The words that show together with this one: what counts as "one caption".
export function captionKeys(p: Project, key: string): string[] {
  const [asset, index] = [key.slice(0, key.lastIndexOf(':')), +key.slice(key.lastIndexOf(':') + 1)]
  const look = captionLookOf(p.words[asset]?.[index]?.style?.look ?? p.captionLook)
  const format = chosenFormat(p) ?? (look ? undefined : p.captionFormat) ?? (look && { mode: 'count' as const, words: look.wordsPerPage ?? (look.wholeLine ? 8 : 4), chars: 32 })
  return shownAs(captions(p, true), format).find((w) => w.keys.includes(key))?.keys ?? [key]
}

export function setCaptionLook(p: Project, look: string | undefined, keys: Set<string>): Project {
  const each = (change: (s: CaptionText | undefined, key: string) => CaptionText | undefined) =>
    Object.fromEntries(Object.entries(p.words).map(([id, list]) => [id, list.map((w, i) => ({ ...w, style: change(w.style, `${id}:${i}`) }))]))
  // A new look starts from its own fonts, colours and place.
  if (keys.size) return { ...p, words: each((s, key) => (keys.has(key) ? { look: look ?? '' } : s)) }
  const { look: _, ...text } = p.captionText ?? {}
  return { ...p, captionLook: look, captionText: look && 'accent' in (captionLookOf(look) ?? {}) ? undefined : text, words: each((s) => { if (!s) return s; const { look: _, ...rest } = s; return rest }) }
}
