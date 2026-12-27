// The thin level bar beside the timeline.
import { useRef } from 'react'
import { fadeGain } from './fx'
import type { Project } from './project'
import { clipAt, length, live } from './timeline'
import { PEAKS } from './TimelineView'

// ponytail: read from the waveform data, so it is relative to each file's loudest point and ignores audio effects.
// Tapping the real output with Web Audio risks silencing file:// media.
const sides = new Map<string, number[]>() // "file:channel" -> loudness
export default function Meter({ project, t, playing, peaks }: { project: Project; t: number; playing: boolean; peaks: Record<string, number[]> }) {
  const level = [0, 0]
  for (const a of project.assets) if (a.hasAudio) for (const side of [0, 1]) {
    const key = `${a.path}:${side}`
    if (sides.has(key)) continue
    sides.set(key, [])
    window.api.peaks(a.path, PEAKS, side).then((p) => sides.set(key, p), () => sides.delete(key))
  }
  if (playing) for (const track of project.tracks) {
    if (track.kind !== 'audio' || !live(project.tracks, track)) continue
    const c = clipAt(project.clips, track.id, t)
    const a = c && project.assets.find((x) => x.id === c.assetId)
    if (!c || !a) continue
    const at = Math.floor((c.in + (t - c.start) * (c.speed ?? 1)) * PEAKS)
    for (const side of [0, 1]) {
      // Until its two sides are read, the joined loudness stands for both.
      const data = sides.get(`${a.path}:${side}`)?.length ? sides.get(`${a.path}:${side}`)! : peaks[a.id]
      level[side] += ((data?.[at] ?? 0) / 255) * c.volume * fadeGain(c.fx, t - c.start, length(c))
    }
  }
  const db = level.map((l) => Math.round(20 * Math.log10(Math.max(0.001, Math.min(1, l)))))
  // The loudest of late stays as a line that sinks slowly.
  const held = useRef([-60, -60])
  held.current = playing ? db.map((d, i) => Math.max(d, held.current[i] - 0.4)) : [-60, -60]
  return (
    <div className="meter" role="meter" aria-label="Audio level" aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.max(...db)} title="Audio level (left, right)">
      {db.map((d, i) => <i key={i} style={{ clipPath: `inset(${100 - ((d + 60) / 60) * 100}% 0 0 0)` }} />)}
      {held.current.map((d, i) => d > -59 && <b key={i} style={{ top: `${(-d / 60) * 100}%` }} />)}
      {[0, 6, 12, 24, 36, 48].map((v) => <span key={v} style={{ top: `${(v / 60) * 100}%` }}>{v}</span>)}
    </div>
  )
}
