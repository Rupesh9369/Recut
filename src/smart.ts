// One-click edits, used by the buttons and by the AI's tools alike: take out silences and "um"s, keep faces in an
// upright frame, clean the voice and cut shorts out of a long video. The functions here only change the project.
import { captionLookOf } from './captionDraw.ts'
import { clipJob } from './process.ts'
import { addTimeline, frameSize, insert, spoken, type Project } from './project.ts'
import { GRAPHIC_IN, cut, end, linked, live, ms, type Clip } from './timeline.ts'

export type Span = [number, number]
// Where the head is, across the source frame (0 left, 1 right), at a source time; null when nobody is seen.
export type Track = [number, number | null][]

export const RATIOS = ['9:16', '1:1', '16:9']
const PAD = 0.12 // left either side of sound, so words are not clipped

const merge = (list: Span[]): Span[] => [...list].sort((a, b) => a[0] - b[0]).reduce<Span[]>((out, [a, b]) => {
  const last = out.at(-1)
  if (last && a <= last[1] + 0.001) last[1] = Math.max(last[1], b)
  else if (b > a) out.push([a, b])
  return out
}, [])

const without = (from: Span[], take: Span[]): Span[] => merge(from).flatMap(([a, b]) => {
  const left: Span[] = []
  for (const [c, d] of merge(take)) {
    if (d <= a || c >= b) continue
    if (c > a) left.push([a, c])
    a = d
  }
  if (b > a) left.push([a, b])
  return left
})

// Takes stretches of the timeline out on every layer and closes the gaps. Captions follow their footage.
export function cutRanges(p: Project, ranges: Span[]): { project: Project; removed: number } {
  let clips = p.clips
  let removed = 0
  const total = clips.reduce((m, c) => Math.max(m, end(c)), 0)
  const kept = merge(ranges.map(([a, b]): Span => [Math.max(0, a), Math.min(total, b)]).filter(([a, b]) => b - a > 0.02))
  // From the end backwards, so the earlier times stay true.
  for (const [a, b] of kept.reverse()) {
    clips = cut(cut(clips, a, null), b, null)
      .filter((c) => !(c.start >= a - 0.003 && end(c) <= b + 0.003))
      .map((c) => (c.start >= b - 0.003 ? { ...c, start: ms(Math.max(0, c.start - (b - a))) } : c))
    removed += b - a
  }
  return { project: { ...p, clips }, removed: ms(removed) }
}

// The sound that carries the speech: what came with the video, or all sound when there is no video.
export function speechClips(p: Project): Clip[] {
  const heard = p.tracks.filter((t) => t.kind === 'audio' && live(p.tracks, t)).map((t) => t.id)
  const sounding = p.clips.filter((c) => heard.includes(c.track) && !c.disabled && !c.graphic && c.volume > 0) // muted B-roll is not speech
  const filmed = new Set(p.clips.filter((c) => p.tracks.some((t) => t.id === c.track && t.kind === 'video')).map((c) => c.link))
  const withPicture = sounding.filter((c) => filmed.has(c.link))
  return withPicture.length ? withPicture : sounding
}

// The timeline stretches where nothing is said, given each file's own silent stretches.
export function silentRanges(p: Project, silences: Map<string, Span[]>): Span[] {
  const speech = speechClips(p)
  const covered: Span[] = []
  const sound: Span[] = []
  for (const c of speech) {
    const speed = c.speed ?? 1
    covered.push([c.start, end(c)])
    for (const [a, b] of without([[c.in, c.out]], silences.get(c.assetId) ?? [])) {
      sound.push([c.start + (a - c.in) / speed - PAD, c.start + (b - c.in) / speed + PAD])
    }
  }
  return without(covered, sound).filter(([a, b]) => b - a >= 0.25)
}

const HESITATION = /^(u+m+|u+h+|u+h+m+|h+m+|e+r+m*|a+h+|m{2,}|अं+|उम+|हम्म+|अँ+)$/i
// Only sounds that are never words. Repeats and retakes need judgement, so the AI does those with cutRanges.
export const fillerRanges = (p: Project): Span[] => spoken(p)
  .filter((w) => HESITATION.test(w.text.replace(/[^\p{L}\p{M}]/gu, '')))
  .map((w): Span => [w.start, w.end])

// Sets the frame to `ratio` and keeps each speaker inside it, moving only when they really move.
export function reframe(p: Project, ratio: string, faces: Map<string, Track>): Project {
  const next: Project = { ...p, ratio }
  const [W, H] = frameSize(next)
  const picture = new Set(p.tracks.filter((t) => t.kind === 'video').map((t) => t.id))
  let clips = p.clips
  for (const c of p.clips) {
    const a = p.assets.find((x) => x.id === c.assetId)
    // Pictures, logos, cut-outs and anything the user shrank or enlarged stay where they were put.
    if (!picture.has(c.track) || c.graphic || !a?.width || a.kind !== 'video' || a.image || a.cutout || (c.fx?.scale ?? 1) !== 1) continue
    const shown = a.width * Math.max(W / a.width, H / a.height)
    const slack = (shown - W) / (2 * W)
    const place = (face: number) => Math.round(Math.max(0.5 - slack, Math.min(0.5 + slack, 0.5 - (face - 0.5) * shown / W)) * 1000) / 1000
    const seen = (faces.get(a.id) ?? []).filter((s): s is [number, number] => s[1] !== null && s[0] >= c.in && s[0] <= c.out)
    let held = seen[0]?.[1] ?? 0.5
    // [source time the position starts, position]
    const moves: [number, number][] = [[c.in, place(held)]]
    for (let i = 1; i < seen.length; i++) {
      const far = (s: [number, number]) => Math.abs(s[1] - held) > 0.12 * W / shown
      // Two sightings in a row, so one bad guess does not shake the picture.
      if (!far(seen[i]) || !seen[i + 1] || !far(seen[i + 1])) continue
      held = seen[i + 1][1]
      if (place(held) !== moves.at(-1)![1]) moves.push([seen[i][0], place(held)])
    }
    // A clip with a rendered effect is not split: its render covers it as one piece.
    if (clipJob(p, c)) moves.length = 1
    const speed = c.speed ?? 1
    const at = (source: number) => ms(c.start + (source - c.in) / speed)
    const ids = new Set(linked(p.clips, c.id))
    for (const [source] of moves.slice(1)) {
      const t = at(source)
      const before = new Set(clips.map((x) => x.id))
      const inside = new Set(clips.filter((x) => ids.has(x.id) && t > x.start && t < end(x)).map((x) => x.id))
      clips = cut(clips, t, inside)
      for (const x of clips) if (!before.has(x.id)) ids.add(x.id)
    }
    clips = clips.map((x) => {
      if (x.track !== c.track || !ids.has(x.id)) return x
      const x_ = moves.findLast(([source]) => at(source) <= x.start + 0.003)?.[1] ?? moves[0][1]
      return { ...x, fx: { ...x.fx, fit: 'fill' as const, x: x_, y: 0.5 } }
    })
  }
  return { ...next, clips }
}

// The whole timeline's sound: less noise, a fuller voice, an even level.
export const cleanVoice = (p: Project): Project => ({ ...p, audio: { ...p.audio, 'enhance.on': true, 'loud.on': true } })

// The source stretches each video asset on the timeline uses: what face tracking has to look at.
export function toTrack(p: Project): { assetId: string; path: string; start: number; length: number; width: number; height: number }[] {
  const picture = new Set(p.tracks.filter((t) => t.kind === 'video').map((t) => t.id))
  return p.assets.filter((a) => a.kind === 'video' && !a.image && !a.cutout && a.width).flatMap((a) => {
    const used = p.clips.filter((c) => c.assetId === a.id && picture.has(c.track) && !c.graphic && c.in < GRAPHIC_IN)
    if (!used.length) return []
    const start = Math.min(...used.map((c) => c.in))
    return [{ assetId: a.id, path: a.path, start, length: Math.max(...used.map((c) => c.out)) - start, width: a.width, height: a.height }]
  })
}

// A new upright timeline made of these stretches of one video, in this order.
export function shortTimeline(p: Project, assetId: string, ranges: Span[], name: string, look: string): Project {
  const a = p.assets.find((x) => x.id === assetId)
  if (!a || a.kind !== 'video' || a.image) throw new Error('make_short needs a video.')
  const wanted = ranges.map(([from, to]): Span => [Math.max(0, from), Math.min(a.duration, to)]).filter(([from, to]) => to - from >= 0.2)
  if (!wanted.length) throw new Error('No usable ranges: give [start, end] pairs in the video\'s own seconds.')
  let next: Project = { ...addTimeline(p, name), ratio: '9:16', captionLook: captionLookOf(look) ? look : 'v-tag', captionsOff: false }
  let at = 0
  for (const [from, to] of wanted) {
    const added = insert(next, a, undefined, at)
    next = { ...next, clips: added.clips.map((c) => (added.ids.has(c.id) ? { ...c, in: from, out: to, noCaptions: undefined } : c)) }
    at = ms(at + to - from)
  }
  return next
}
