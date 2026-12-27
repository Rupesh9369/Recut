// Every clip sits at its own `start` on one track. Times are seconds, kept to the millisecond.
export type Kind = 'video' | 'audio'
export type Track = { audio?: import('./audio').Bag; added?: boolean; id: string; kind: Kind; name: string; muted: boolean; hidden: boolean; solo?: boolean }
// A drawing or text on the picture. Positions and sizes are fractions of the frame, so any frame size works.
export type Graphic = {
  template?: { id: string; props: Record<string, unknown> } // of a 'template' graphic; `text` holds its name
  type: 'template' | 'adjust' | 'text' | 'rect' | 'ellipse' | 'polygon' | 'triangle' | 'star' | 'path'
  x: number; y: number; w: number; h: number // centre and size
  color: string; size: number // text height or line width, as a fraction of the shorter side
  text?: string; vertical?: boolean; points?: [number, number][]
  look?: string; tuned?: { font?: string; color?: string } // a caption style on a text, and what was changed after
  box?: boolean // text wraps inside w
  font?: string; bold?: boolean; italic?: boolean; underline?: boolean; caps?: boolean
  align?: 'left' | 'center' | 'right'; tracking?: number; leading?: number
  stroke?: { color: string; width: number } | null; background?: string | null; shadow?: string | null
  scale?: number; rotation?: number; opacity?: number
}
// How a picture sits in the frame: centre as fractions of the frame, crop as fractions of the picture.
export type Fx = { keys?: import('./anim').Keys; z?: number; rx?: number; ry?: number; ui?: import('./audio').Bag; audio?: import('./audio').Bag; face?: { mag: number; x: number; y: number; easeIn: number; easeOut: number }; process?: import('./process').Process; off?: string[]; color?: import('./look').Colour; key?: { color: 'green' | 'blue'; strength: number }; mask?: import('./look').Mask; radius?: number; blend?: Blend; fit?: 'fit' | 'fill' | 'none'; stretch?: number; flipX?: boolean; flipY?: boolean; effect?: string; enter?: string; exit?: string; zoom?: string; sound?: string; fadeIn?: number; fadeOut?: number; curve?: string; x?: number; y?: number; scale?: number; rotation?: number; opacity?: number; crop?: { l: number; t: number; r: number; b: number } }
// `whole`: where a clip trimmed for a layer render really starts and ends, so its motion stays the same.
export type Clip = { whole?: [number, number]; id: string; assetId: string; track: string; start: number; in: number; out: number; link: string; volume: number; color?: string; speed?: number; graphic?: Graphic; fx?: Fx; noCaptions?: boolean; disabled?: boolean; forward?: { assetId: string; in: number; out: number; ramp?: [number, number][]; same?: boolean } }
// Graphics have no source file; they start this far in so both edges can be dragged outwards.
export const GRAPHIC_IN = 3600

export const MIN = 0.001
export const newId = () => crypto.randomUUID()
export const ms = (x: number) => Math.round(x * 1000) / 1000
const rate = (c: Clip) => c.speed ?? 1
// Time on the timeline; `in` and `out` are times in the source file.
export const length = (c: Clip) => (c.out - c.in) / rate(c)
export const end = (c: Clip) => c.start + length(c)
export const duration = (clips: Clip[]) => ms(clips.reduce((m, c) => Math.max(m, end(c)), 0))
export const clipAt = (clips: Clip[], track: string, t: number) =>
  clips.find((c) => c.track === track && !c.disabled && t >= c.start - 1e-6 && t < end(c) - 1e-6)

export const newTrack = (tracks: Track[], kind: Kind): Track => {
  const n = tracks.filter((t) => t.kind === kind).length + 1
  return { id: newId(), kind, name: `${kind === 'video' ? 'Video' : 'Audio'} ${n}`, muted: false, hidden: false }
}
// Display order: video layers first (top row covers the ones below), then audio.
export const addTrack = (tracks: Track[], t: Track) => (t.kind === 'video' ? [t, ...tracks] : [...tracks, t])

// Is this layer seen or heard? Solo on any layer of a kind silences the rest of that kind.
export function live(tracks: Track[], t: Track) {
  if (tracks.some((x) => x.kind === t.kind && x.solo)) return !!t.solo
  return !(t.kind === 'audio' ? t.muted : t.hidden)
}

// A video and its sound share a `link`.
export function linked(clips: Clip[], id: string): string[] {
  const link = clips.find((c) => c.id === id)?.link
  return link ? clips.filter((c) => c.link === link).map((c) => c.id) : []
}

// New link ids for pieces that stop belonging to the originals, still paired with each other.
function relinker() {
  const map = new Map<string, string>()
  return (link: string) => map.get(link) ?? map.set(link, newId()).get(link)!
}

// The part of `c` between two timeline times.
const piece = (c: Clip, from: number, to: number): Clip => ({
  ...c, start: ms(from), in: ms(c.in + (from - c.start) * rate(c)), out: ms(c.in + (to - c.start) * rate(c)),
})

// The clips named in `ids` win: whatever they cover on their own track is cut away.
export function overwrite(clips: Clip[], ids: Set<string>): Clip[] {
  const tail = relinker()
  let rest = clips.filter((c) => !ids.has(c.id))
  const winners = clips.filter((c) => ids.has(c.id))
  for (const w of winners) {
    rest = rest.flatMap((c) => {
      if (c.track !== w.track || end(c) <= w.start + MIN / 2 || c.start >= end(w) - MIN / 2) return [c]
      const out: Clip[] = []
      if (w.start - c.start >= MIN) out.push(piece(c, c.start, w.start))
      if (end(c) - end(w) >= MIN) {
        const right = piece(c, end(w), end(c))
        out.push(out.length ? { ...right, id: newId(), link: tail(c.link) } : right)
      }
      return out
    })
  }
  return [...rest, ...winners]
}

// Cut at time t: every clip under it, or only those in `ids`. `keep` drops one side.
export function cut(clips: Clip[], t: number, ids: Set<string> | null, keep: 'both' | 'left' | 'right' = 'both'): Clip[] {
  const right = relinker()
  let changed = false
  const next = clips.flatMap((c) => {
    if ((ids && !ids.has(c.id)) || t - c.start < MIN || end(c) - t < MIN) return [c]
    changed = true
    // Split in two, the fade in stays with the first part and the fade out with the second.
    const without = (x: Clip, fade: 'fadeIn' | 'fadeOut') => (keep === 'both' && x.fx?.[fade] ? { ...x, fx: { ...x.fx, [fade]: undefined } } : x)
    const a = without(piece(c, c.start, t), 'fadeOut')
    const b = without(piece(c, t, end(c)), 'fadeIn')
    if (keep === 'left') return [a]
    if (keep === 'right') return [b]
    return [a, { ...b, id: newId(), link: right(c.link) }]
  })
  return changed ? next : clips
}

// Opens room for the moving clips at `at` on every layer, cutting what is there, and puts them in it.
export function insertInside(clips: Clip[], moving: Clip[], at: number, lane: (c: Clip) => string): Clip[] {
  const from = Math.min(...moving.map((c) => c.start))
  const span = Math.max(...moving.map(end)) - from
  const ids = new Set(moving.map((c) => c.id))
  const rest = cut(clips.filter((c) => !ids.has(c.id)), at, null).map((c) => (c.start >= at - MIN ? { ...c, start: ms(c.start + span) } : c))
  return [...rest, ...moving.map((c) => ({ ...c, track: lane(c), start: ms(at + c.start - from) }))]
}

export function copies(clips: Clip[], ids: Set<string>): Clip[] {
  const link = relinker()
  return clips.filter((c) => ids.has(c.id)).map((c) => ({ ...c, id: newId(), link: link(c.link) }))
}

// Move by `dt`, and each kind of clip by its own number of rows (negative is up).
// Running off the top of the video layers, or the bottom of the audio ones, makes new layers.
export function move(clips: Clip[], tracks: Track[], ids: Set<string>, dt: number, rows: Record<Kind, number>) {
  const moving = clips.filter((c) => ids.has(c.id))
  const shift = Math.max(dt, -Math.min(...moving.map((c) => c.start)))
  let layers = tracks
  const target = new Map<string, string>()
  for (const kind of ['video', 'audio'] as const) {
    // Rows are counted as they are seen: unused spare layers are not on screen.
    let lanes = layers.filter((t) => t.kind === kind && inUse(tracks, clips, t)).map((t) => t.id)
    // A spare layer just past the edge is used before a new one is made.
    const grow = () => {
      const order = layers.filter((t) => t.kind === kind).map((t) => t.id)
      let next = kind === 'video' ? order[order.indexOf(lanes[0]) - 1] : order[order.indexOf(lanes[lanes.length - 1]) + 1]
      if (!next) {
        const made = newTrack(layers, kind)
        layers = addTrack(layers, made)
        next = made.id
      }
      lanes = kind === 'video' ? [next, ...lanes] : [...lanes, next]
    }
    const mine = moving.filter((c) => lanes.includes(c.track))
    if (!mine.length || !rows[kind]) continue
    const at = mine.map((c) => lanes.indexOf(c.track))
    let row = rows[kind]
    if (kind === 'video') {
      row = Math.min(row, lanes.length - 1 - Math.max(...at))
      for (let n = -(Math.min(...at) + row); n > 0; n--) grow()
    } else {
      row = Math.max(row, -Math.min(...at))
      for (let n = Math.max(...at) + row - (lanes.length - 1); n > 0; n--) grow()
    }
    // Indexes come from the grown list, so layers added above are already counted.
    for (const c of mine) target.set(c.id, lanes[lanes.indexOf(c.track) + row])
  }
  const next = clips.map((c) => (ids.has(c.id) ? { ...c, start: ms(c.start + shift), track: target.get(c.id) ?? c.track } : c))
  // Text and shapes never cut a picture away: where they would land on one, they go up a layer.
  for (const c of next) {
    if (!ids.has(c.id) || !c.graphic) continue
    const covers = (track: string) => next.some((o) => !ids.has(o.id) && !o.graphic && o.track === track && o.start < end(c) - MIN && end(o) > c.start + MIN)
    if (!covers(c.track)) continue
    const lanes = layers.filter((t) => t.kind === 'video')
    let i = lanes.findIndex((t) => t.id === c.track) - 1
    while (i >= 0 && covers(lanes[i].id)) i--
    if (i >= 0) c.track = lanes[i].id
    else {
      const made = newTrack(layers, 'video')
      layers = addTrack(layers, made)
      c.track = made.id
    }
  }
  return { clips: overwrite(next, ids), tracks: layers }
}

type SourceLength = (c: Clip) => number
const within = (x: number, low: number, high: number) => Math.max(low, Math.min(high, x))

// How far one edge of every clip in `moving` can travel.
function edgeRange(moving: Clip[], edge: 'in' | 'out', sourceLength: SourceLength, rippling = false) {
  return {
    low: Math.max(...moving.map((c) => (edge === 'in' ? -Math.min(c.in / rate(c), rippling ? Infinity : c.start) : MIN - length(c)))),
    high: Math.min(...moving.map((c) => (edge === 'in' ? length(c) - MIN : (sourceLength(c) - c.out) / rate(c)))),
  }
}
const stretch = (c: Clip, edge: 'in' | 'out', d: number): Clip =>
  edge === 'in' ? { ...c, start: ms(c.start + d), in: ms(c.in + d * rate(c)) } : { ...c, out: ms(c.out + d * rate(c)) }

// Drag one edge of all `ids` together, within what every source file allows.
export function trim(clips: Clip[], ids: Set<string>, edge: 'in' | 'out', delta: number, sourceLength: SourceLength): Clip[] {
  const { low, high } = edgeRange(clips.filter((c) => ids.has(c.id)), edge, sourceLength)
  const d = ms(within(delta, low, high))
  return overwrite(clips.map((c) => (ids.has(c.id) ? stretch(c, edge, d) : c)), ids)
}

// Trim, and slide everything later on those tracks so no hole or overlap appears.
export function ripple(clips: Clip[], ids: Set<string>, edge: 'in' | 'out', delta: number, sourceLength: SourceLength): Clip[] {
  const moving = clips.filter((c) => ids.has(c.id))
  const { low, high } = edgeRange(moving, edge, sourceLength, true)
  const d = ms(within(delta, low, high))
  const grow = edge === 'out' ? d : -d
  return clips.map((c) => {
    if (ids.has(c.id)) return edge === 'out' ? stretch(c, 'out', d) : { ...c, in: ms(c.in + d * rate(c)) }
    const later = moving.some((m) => m.track === c.track && c.start >= end(m) - MIN)
    return later ? { ...c, start: ms(c.start + grow) } : c
  })
}

// The clip touching `c` on the given side of its own track.
const neighbour = (clips: Clip[], c: Clip, side: 'before' | 'after') =>
  clips.find((o) => o.track === c.track && o.id !== c.id && Math.abs(side === 'before' ? end(o) - c.start : o.start - end(c)) < 0.002)

// Move the cut between two touching clips; their total length stays the same.
export function roll(clips: Clip[], ids: Set<string>, edge: 'in' | 'out', delta: number, sourceLength: SourceLength): Clip[] {
  const pairs = clips.filter((c) => ids.has(c.id)).flatMap((c) => {
    const other = neighbour(clips, c, edge === 'in' ? 'before' : 'after')
    return other ? [edge === 'in' ? [other, c] : [c, other]] : []
  })
  if (!pairs.length) return clips
  const d = ms(within(delta,
    Math.max(...pairs.map(([l, r]) => Math.max(MIN - length(l), -r.in / rate(r)))),
    Math.min(...pairs.map(([l, r]) => Math.min((sourceLength(l) - l.out) / rate(l), length(r) - MIN)))))
  return clips.map((c) => (pairs.some(([l]) => l.id === c.id) ? stretch(c, 'out', d) : pairs.some(([, r]) => r.id === c.id) ? stretch(c, 'in', d) : c))
}

// Keep the clip where it is but show an earlier or later part of its file.
export function slip(clips: Clip[], ids: Set<string>, delta: number, sourceLength: SourceLength): Clip[] {
  const moving = clips.filter((c) => ids.has(c.id))
  const d = ms(within(delta, Math.max(...moving.map((c) => -c.in / rate(c))), Math.min(...moving.map((c) => (sourceLength(c) - c.out) / rate(c)))))
  return clips.map((c) => (ids.has(c.id) ? { ...c, in: ms(c.in + d * rate(c)), out: ms(c.out + d * rate(c)) } : c))
}

// Move the clip between its neighbours, which give up or take back the time.
export function slide(clips: Clip[], ids: Set<string>, delta: number, sourceLength: SourceLength): Clip[] {
  const moving = clips.filter((c) => ids.has(c.id))
  const before = moving.flatMap((c) => neighbour(clips, c, 'before') ?? [])
  const after = moving.flatMap((c) => neighbour(clips, c, 'after') ?? [])
  const d = ms(within(delta,
    Math.max(-Math.min(...moving.map((c) => c.start)), ...before.map((c) => MIN - length(c)), ...after.map((c) => -c.in / rate(c))),
    Math.min(...before.map((c) => (sourceLength(c) - c.out) / rate(c)), ...after.map((c) => length(c) - MIN))))
  const next = clips.map((c) => {
    if (ids.has(c.id)) return { ...c, start: ms(c.start + d) }
    if (before.some((x) => x.id === c.id)) return stretch(c, 'out', d)
    return after.some((x) => x.id === c.id) ? stretch(c, 'in', d) : c
  })
  return overwrite(next, ids)
}

export const clampSpeed = (s: number) => Math.round(within(s, 0.25, 4) * 1000) / 1000
export const setSpeed = (clips: Clip[], ids: Set<string>, speed: number) =>
  overwrite(clips.map((c) => (ids.has(c.id) && !c.graphic ? { ...c, speed: clampSpeed(speed) } : c)), ids)

// Everything from a clip onwards (or up to it), on every layer.
export function trackSelect(clips: Clip[], id: string, direction: 'forward' | 'backward'): Set<string> {
  const from = clips.find((c) => c.id === id)!.start
  return new Set(clips.filter((c) => (direction === 'forward' ? c.start >= from - MIN : c.start <= from + MIN)).map((c) => c.id))
}

// Delete; with `ripple`, later clips on the same track slide left to close the hole.
export function remove(clips: Clip[], ids: Set<string>, ripple: boolean): Clip[] {
  const gone = clips.filter((c) => ids.has(c.id))
  const rest = clips.filter((c) => !ids.has(c.id))
  if (!ripple) return rest
  return rest.map((c) => {
    const shift = gone.filter((g) => g.track === c.track && end(g) <= c.start + MIN).reduce((s, g) => s + length(g), 0)
    return shift ? { ...c, start: ms(c.start - shift) } : c
  })
}

// Layers are shown up to the furthest one in use (empty ones in between stay, so a clip can go on down or up),
// plus the main video layer and ones the user added.
export const inUse = (tracks: Track[], clips: Clip[], x: Track) => {
  if (x === tracks.findLast((y) => y.kind === 'video') || x.added) return true
  const same = tracks.filter((y) => y.kind === x.kind) // video lists the furthest first, audio last
  const further = x.kind === 'video' ? same.slice(0, same.indexOf(x) + 1) : same.slice(same.indexOf(x))
  return further.some((y) => clips.some((c) => c.track === y.id))
}

// Adding a layer brings back one that is only out of sight before making a new one.
export function withLayer(tracks: Track[], clips: Clip[], kind: Kind): Track[] {
  const spare = tracks.find((x) => x.kind === kind && !inUse(tracks, clips, x))
  return spare ? tracks.map((x) => (x === spare ? { ...x, added: true } : x)) : addTrack(tracks, { ...newTrack(tracks, kind), added: true })
}

// Deleting the bottom picture layer lets the next one with something on it take its place.
export function removeTrack(tracks: Track[], clips: Clip[], t: Track) {
  const left = clips.filter((c) => c.track !== t.id)
  const bottom = t === tracks.findLast((y) => y.kind === 'video')
  if (!bottom && ['v1', 'a1', 'a2'].includes(t.id)) return { tracks: tracks.map((x) => (x === t ? { ...x, added: false } : x)), clips: left }
  const kept = tracks.filter((x) => x !== t)
  const empty = (x: Track) => !left.some((c) => c.track === x.id)
  if (bottom) for (let low = kept.findLast((y) => y.kind === 'video'); low && empty(low) && kept.some((y) => y.kind === 'video' && !empty(y)); low = kept.findLast((y) => y.kind === 'video')) kept.splice(kept.indexOf(low), 1)
  return { tracks: kept, clips: left }
}

export type Blend = 'screen' | 'multiply' | 'overlay' | 'darken' | 'lighten' | 'color-dodge' | 'color-burn' | 'hard-light' | 'soft-light' | 'difference' | 'exclusion'

// The sound clips as they are heard: cut where a sound adjustment layer begins and ends, and given its effects.
// ponytail: a clip's own fade longer than the first or last piece is cut short there.
export function heard<P extends { tracks: Track[]; clips: Clip[] }>(p: P): P {
  const sound = new Set(p.tracks.filter((t) => t.kind === 'audio').map((t) => t.id))
  const layers = p.clips.filter((c) => c.graphic?.type === 'adjust' && sound.has(c.track))
  if (!layers.length) return p
  const on = layers.filter((c) => !c.disabled && c.fx?.sound && live(p.tracks, p.tracks.find((t) => t.id === c.track)!))
  const clips = p.clips.filter((c) => !layers.includes(c)).flatMap((c) => {
    if (!sound.has(c.track)) return [c]
    const marks = [...new Set([c.start, end(c), ...on.flatMap((l) => [l.start, end(l)]).filter((x) => x > c.start + 0.001 && x < end(c) - 0.001)])].sort((a, b) => a - b)
    return marks.slice(1).map((to, i) => {
      const from = marks[i]
      const over = on.filter((l) => l.start <= from + 0.001 && end(l) >= to - 0.001)
      const names = [...new Set([c, ...over].flatMap((x) => x.fx?.sound?.split(',') ?? []))].join(',')
      const speed = c.speed ?? 1
      return {
        ...c, id: i ? `${c.id}~${i}` : c.id, start: from, in: c.in + (from - c.start) * speed, out: c.in + (to - c.start) * speed,
        fx: { ...c.fx, sound: names || undefined, fadeIn: i ? undefined : c.fx?.fadeIn, fadeOut: i < marks.length - 2 ? undefined : c.fx?.fadeOut },
      }
    })
  })
  return { ...p, clips }
}
