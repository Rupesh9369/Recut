// Clipboard, enable, freeze and reverse: what the menus and the MCP tools both do to a project.
import { type Clip, type Kind, MIN, addTrack, copies, cut, end, linked, newId, newTrack, overwrite, ms } from './timeline.ts'
import type { Asset, Project } from './project.ts'
import { remapKeys } from './anim.ts'

export type Copied = { clip: Clip; kind: Kind }
const kindOf = (p: Project, c: Clip) => p.tracks.find((t) => t.id === c.track)!.kind

export const copy = (p: Project, ids: Set<string>): Copied[] => p.clips.filter((c) => ids.has(c.id)).map((clip) => ({ clip, kind: kindOf(p, clip) }))

// Pasted clips land at `at`, on their own layer if it is still there. `push` moves later clips along instead of covering them.
export function paste(p: Project, from: Copied[], at: number, push = false): { project: Project; ids: Set<string> } {
  const usable = from.filter((c) => c.clip.graphic || p.assets.some((a) => a.id === c.clip.assetId))
  if (!usable.length) return { project: p, ids: new Set() }
  const first = Math.min(...usable.map((c) => c.clip.start))
  const span = Math.max(...usable.map((c) => end(c.clip))) - first
  const added = copies(usable.map((c) => c.clip), new Set(usable.map((c) => c.clip.id))).map((c, i) => ({
    ...c, start: ms(at + c.start - first),
    track: (p.tracks.find((t) => t.id === c.track && t.kind === usable[i].kind) ?? p.tracks.findLast((t) => t.kind === usable[i].kind)!).id,
  }))
  const ids = new Set(added.map((c) => c.id))
  const before = push ? cut(p.clips, at, null).map((c) => (c.start >= at - MIN ? { ...c, start: ms(c.start + span) } : c)) : p.clips
  return { project: { ...p, clips: overwrite([...before, ...added], ids) }, ids }
}

// Gives the chosen clips the effects, or the colour, of a copied clip of the same kind.
export function pasteLook(p: Project, ids: Set<string>, from: Copied[], what: 'effects' | 'color'): Project {
  return { ...p, clips: p.clips.map((c) => {
    const source = ids.has(c.id) && !c.graphic ? from.find((f) => f.kind === kindOf(p, c)) : undefined
    if (!source) return c
    const { color, ...rest } = source.clip.fx ?? {}
    return { ...c, fx: what === 'color' ? { ...c.fx, color } : { ...rest, color: c.fx?.color } }
  }) }
}

export const patchClips = (p: Project, ids: Set<string>, change: Partial<Clip>): Project => ({ ...p, clips: p.clips.map((c) => (ids.has(c.id) ? { ...c, ...change } : c)) })

// Holds the frame at `at` for `seconds`: the clip is split there and everything after makes room.
export function freeze(p: Project, clipId: string, at: number, image: Asset, seconds = 2): { project: Project; id: string } {
  const clip = p.clips.find((c) => c.id === clipId)!
  const split = cut(p.clips, at, new Set(linked(p.clips, clipId))).map((c) => (c.start >= at - MIN ? { ...c, start: ms(c.start + seconds) } : c))
  const id = newId()
  const still: Clip = { id, link: newId(), assetId: image.id, track: clip.track, start: ms(at), in: 0, out: seconds, volume: 1, fx: clip.fx }
  return { project: { ...p, assets: [...p.assets, image], clips: overwrite([...split, still], new Set([id])) }, id }
}

// A reversed copy of the stretch in use takes the clip's place; the way back is kept on the clip.
export const reverseWith = (p: Project, ids: Set<string>, made: Asset): Project => ({
  ...p, assets: [...p.assets, made],
  clips: p.clips.map((c) => (ids.has(c.id) ? { ...c, assetId: made.id, in: 0, out: c.out - c.in, forward: { assetId: c.assetId, in: c.in, out: c.out } } : c)),
})
export const restoreForward = (p: Project, ids: Set<string>): Project => ({
  ...p,
  clips: p.clips.map((c) => {
    if (!ids.has(c.id) || !c.forward) return c
    // A retouched copy runs alongside the original, moment for moment.
    if (c.forward.same) {
      const { assetId, in: from } = c.forward
      const { forward: _, ...rest } = c
      return { ...rest, assetId, in: from + c.in, out: from + c.out, fx: c.fx && { ...c.fx, keys: remapKeys(c.fx.keys, (s) => s + from) } }
    }
    // A speed ramp goes back to the whole stretch it was made from; its keys go back to where they were.
    if (c.forward.ramp) {
      const { assetId, in: from, out: to, ramp } = c.forward
      const { forward: _, ...rest } = c
      return { ...rest, assetId, in: from, out: to, fx: c.fx && { ...c.fx, keys: remapKeys(c.fx.keys, (s) => from + unramped(ramp, s)) } }
    }
    // Trims made while reversed count from the other end.
    const { assetId, in: from, out: to } = c.forward
    const { forward: _, ...rest } = c
    return { ...rest, assetId, in: Math.max(from, to - c.out), out: Math.min(to, to - c.in) }
  }),
})

// Speed ramps: `segments` are [seconds of the source, speed]. These say where a moment ends up, and where it came from.
export const ramped = (segments: [number, number][], s: number) => {
  let [a, out] = [0, 0]
  for (const [len, speed] of segments) { out += Math.max(0, Math.min(len, s - a)) / speed; a += len }
  return out
}
export const unramped = (segments: [number, number][], out: number) => {
  let [a, at] = [0, 0]
  for (const [len, speed] of segments) {
    if (out <= at + len / speed) return a + (out - at) * speed
    a += len
    at += len / speed
  }
  return a
}

// The ramped copy takes the clip's place. `ripple` moves what comes later by as much as the clip grew or shrank.
export function rampWith(p: Project, ids: Set<string>, made: Asset, segments: [number, number][], ripple: boolean): Project {
  const picked = p.clips.filter((c) => ids.has(c.id))
  const stop = Math.max(...picked.map(end))
  const from = picked[0].in
  const long = ramped(segments, Infinity)
  const grew = picked[0].start + long - stop
  const clips = p.clips.map((c) => (ids.has(c.id)
    ? { ...c, assetId: made.id, in: 0, out: ms(long), speed: 1, forward: { assetId: c.assetId, in: c.in, out: c.out, ramp: segments }, ...(c.fx?.keys && { fx: { ...c.fx, keys: remapKeys(c.fx.keys, (s) => ramped(segments, s - from)) } }) }
    : ripple && c.start >= stop - MIN ? { ...c, start: ms(c.start + grew) } : c))
  return { ...p, assets: [...p.assets, made], clips: ripple ? clips : overwrite(clips, ids) }
}

// What goes into a nest: the chosen clips moved to start at zero, on the layers they are on.
export function nestOf(p: Project, ids: Set<string>) {
  const all = new Set([...ids].flatMap((id) => linked(p.clips, id)))
  const picked = p.clips.filter((c) => all.has(c.id))
  const start = Math.min(...picked.map((c) => c.start))
  const tracks = p.tracks.filter((t) => picked.some((c) => c.track === t.id))
  return { ids: all, start, length: ms(Math.max(...picked.map(end)) - start), tracks, clips: picked.map((c) => ({ ...c, start: ms(c.start - start) })), picture: picked.some((c) => p.tracks.find((t) => t.id === c.track)?.kind === 'video') }
}

// The rendered nest takes the clips' place, on the top layers they used.
export function nestWith(p: Project, part: ReturnType<typeof nestOf>, made: Asset): { project: Project; ids: Set<string> } {
  const rest = p.clips.filter((c) => !part.ids.has(c.id))
  let tracks = p.tracks
  const lane = (kind: Kind) => {
    const free = part.tracks.findLast((t) => t.kind === kind && !rest.some((c) => c.track === t.id && c.start < part.start + part.length - MIN && end(c) > part.start + MIN))
    if (free) return free.id
    const fresh = newTrack(tracks, kind)
    tracks = addTrack(tracks, fresh)
    return fresh.id
  }
  const link = newId()
  const one = (kind: Kind): Clip => ({ id: newId(), assetId: made.id, track: lane(kind), start: ms(part.start), in: 0, out: part.length, link, volume: 1 })
  const added = [...(part.picture ? [one('video')] : []), ...(made.hasAudio ? [one('audio')] : [])]
  return { project: { ...p, tracks, assets: [...p.assets, made], clips: [...rest, ...added] }, ids: new Set(added.map((c) => c.id)) }
}

// A nest opened up again: its clips come back where the nest stands, cut to the part of it in use.
export function unnest(p: Project, id: string): { project: Project; ids: Set<string> } | null {
  const all = new Set(linked(p.clips, id))
  const picked = p.clips.filter((c) => all.has(c.id))
  const outer = picked.find((c) => p.assets.find((a) => a.id === c.assetId)?.nest)
  const inside = p.assets.find((a) => a.id === outer?.assetId)?.nest
  if (!outer || !inside) return null
  const rate = outer.speed ?? 1
  const kept = inside.clips.filter((c) => (c.graphic || p.assets.some((a) => a.id === c.assetId)) && c.start < outer.out - MIN && end(c) > outer.in + MIN)
  const moved = copies(kept, new Set(kept.map((c) => c.id))).map((c, i) => {
    const was = kept[i]
    const speed = was.speed ?? 1
    const skip = Math.max(0, outer.in - was.start)
    const length = Math.min(end(was), outer.out) - Math.max(was.start, outer.in)
    return { ...c, start: ms(outer.start + Math.max(0, was.start - outer.in) / rate), in: ms(was.in + skip * speed), out: ms(was.in + (skip + length) * speed), ...(speed * rate !== 1 && { speed: speed * rate }), from: was.track }
  })
  const rest = p.clips.filter((c) => !all.has(c.id))
  let tracks = [...p.tracks]
  const place = new Map<string, string>()
  const stop = outer.start + (outer.out - outer.in) / rate
  const free = (track: string) => !rest.some((c) => c.track === track && c.start < stop - MIN && end(c) > outer.start + MIN)
  // Picture layers go back in their order: the lowest onto the nest's own layer, the others just above it.
  const layers = inside.tracks.filter((t) => t.kind === 'video' && moved.some((c) => c.from === t.id)).reverse()
  let under = picked.find((c) => p.tracks.find((t) => t.id === c.track)?.kind === 'video')?.track
  layers.forEach((t, i) => {
    if (i === 0 && under) return void place.set(t.id, under)
    // The layer just above is used when nothing is in the way there.
    const next = under ? tracks[tracks.findIndex((x) => x.id === under) - 1] : undefined
    if (next?.kind === 'video' && free(next.id)) return void place.set(t.id, (under = next.id))
    const fresh = newTrack(tracks, 'video')
    const at = under ? tracks.findIndex((x) => x.id === under) : 0
    tracks = [...tracks.slice(0, Math.max(0, at)), fresh, ...tracks.slice(Math.max(0, at))]
    place.set(t.id, (under = fresh.id))
  })
  for (const t of inside.tracks.filter((t) => t.kind === 'audio')) {
    let spot = tracks.find((x) => x.kind === 'audio' && free(x.id) && ![...place.values()].includes(x.id))?.id
    if (!spot) {
      const fresh = newTrack(tracks, 'audio')
      tracks = addTrack(tracks, fresh)
      spot = fresh.id
    }
    place.set(t.id, spot)
  }
  const clips = moved.map(({ from, ...c }) => ({ ...c, track: place.get(from)! }))
  return { project: { ...p, tracks, clips: [...rest, ...clips] }, ids: new Set(clips.map((c) => c.id)) }
}

// A retouched copy of the stretch in use takes the clip's place.
export const retouchWith = (p: Project, ids: Set<string>, made: Asset): Project => ({
  ...p, assets: [...p.assets, made],
  clips: p.clips.map((c) => (ids.has(c.id) ? { ...c, assetId: made.id, in: 0, out: c.out - c.in, forward: { assetId: c.assetId, in: c.in, out: c.out, same: true }, ...(c.fx?.keys && { fx: { ...c.fx, keys: remapKeys(c.fx.keys, (s) => s - c.in) } }) } : c)),
})
