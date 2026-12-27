// Video tab sections for speed, face zoom, eye contact and tracking.
import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Section, Slider } from './Controls'
import { Curve, useDrag, type Point } from './Graphs'
import { rack, Soon } from './Rack'
import type { Bag } from './audio'
import type { Fx } from './timeline'

type Face = NonNullable<Fx['face']>
const CURVES: Record<string, number[]> = { Montage: [1, 3, 0.5, 3, 1], 'Hero time': [2, 2, 0.3, 2, 2], Bullet: [1.5, 0.3, 0.3, 0.3, 1.5], 'Jump cut': [3, 0.8, 0.8, 0.8, 3], 'Flash in': [5, 2, 1, 1, 1], 'Flash out': [1, 1, 1, 2, 5] }
// 0.1x sits at the bottom, 1x in the middle, 10x at the top.
const toY = (speed: number) => (Math.log10(speed) + 1) / 2
const toSpeed = (y: number) => Math.round(10 ** (y * 2 - 1) * 10) / 10

export type Segments = [number, number][] // seconds of the source, speed
// The curve cut into short stretches of one speed each.
export function segmentsOf(points: Point[], seconds: number, count = 40): Segments {
  return Array.from({ length: count }, (_, i) => {
    const x = (i + 0.5) / count
    const n = Math.max(1, points.findIndex((p) => p[0] >= x))
    const [[ax, ay], [bx, by]] = [points[n - 1], points[n] ?? points[n - 1]]
    const y = bx > ax ? ay + ((x - ax) / (bx - ax)) * (by - ay) : by
    return [seconds / count, Math.round(Math.max(0.1, Math.min(10, 10 ** (y * 2 - 1))) * 1000) / 1000]
  })
}

// `ramp(null)` goes back to the take the ramp was made from; `ramped` says there is one.
export function SpeedSection({ ui, set, speed, seconds, setSpeed, ramp, ramped, blocked }: { ui: Bag; set(c: Bag): void; speed: number; seconds: number; setSpeed(v: number): void; ramp?(segments: Segments | null): void; ramped?: boolean; blocked?: string }) {
  const r = rack(ui, set)
  const [picked, setPicked] = useState(0)
  const mode = r.val('speed.mode', 'Constant')
  const points: Point[] = JSON.parse(r.val('speed.curve', JSON.stringify([[0, 0.5], [1, 0.5]])))
  const curve = (p: Point[]) => set({ 'speed.curve': JSON.stringify(p) })
  const at = Math.min(picked, points.length - 1)
  const source = seconds * speed
  const after = segmentsOf(points, source).reduce((sum, [len, v]) => sum + len / v, 0)
  return (
    <Section title="Speed change" reset={() => { setSpeed(1); set({ 'speed.mode': 'Constant', 'speed.curve': undefined as unknown as string }) }}>
      {r.seg('speed.mode', ['Constant', 'Curve'])}
      {mode === 'Constant' ? <>
        <Slider label="Playback rate" value={speed} min={0.25} max={4} step={0.05} unit="x" base={1} set={setSpeed} />
        <div className="slide pick"><span>Duration</span><output>{seconds.toFixed(2)} s</output></div>
      </> : <>
        <div className="adds">{Object.entries(CURVES).map(([name, list]) => <button key={name} aria-pressed={r.val('speed.preset', '') === name} onClick={() => set({ 'speed.preset': name, 'speed.curve': JSON.stringify(list.map((s, i) => [i / (list.length - 1), toY(s)])) })}>{name}</button>)}</div>
        <Curve label="Speed curve" points={points} set={curve} picked={at} pick={setPicked} />
        <div className="adds">
          <span>Selected point speed <b>{toSpeed(points[at][1])}x</b></span>
          <button aria-label="Add point" onClick={() => { const i = Math.max(1, at); const [a, b] = [points[i - 1], points[i]]; curve([...points.slice(0, i), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], ...points.slice(i)]) }}>+</button>
          <button aria-label="Remove point" disabled={at === 0 || at === points.length - 1} onClick={() => curve(points.filter((_, i) => i !== at))}>−</button>
        </div>
        {ramped ? <>
          <p className="hint">The ramp is on this clip. Restore to change it.</p>
          <div className="adds"><button onClick={() => ramp?.(null)}>Restore original speed</button></div>
        </> : <>
          <p className="hint">{blocked || `Duration ${seconds.toFixed(1)}s → ${after.toFixed(1)}s`}</p>
          <div className="adds">{r.check('Ripple (move later clips)', 'speed.ripple', true)}<button className="apply-ramp" disabled={!!blocked || !ramp} onClick={() => ramp?.(segmentsOf(points, source))}>Apply speed ramp</button></div>
        </>}
      </>}
      <div className="slide pick"><span>Direction<Soon /></span>{r.seg('speed.direction', ['Forward', 'Reverse'])}</div>
      <div className="slide pick"><span>Audio pitch<Soon /></span>{r.seg('speed.pitch', ['Preserve', 'Change'])}</div>
    </Section>
  )
}

const NEW_FACE: Face = { mag: 1.5, x: 0.5, y: 0.4, easeIn: 0.3, easeOut: 0.3 }

// Zooms in on one point of the picture. ponytail: the point is picked by hand; following a moving face needs a detector.
export function FaceZoom({ face, set, picture }: { face?: Face; set(face: Face | undefined): void; picture: string }) {
  const { box, drag } = useDrag()
  // Changes wait for Apply.
  const [draft, setDraft] = useState<{ from: string; face: Face }>()
  const from = JSON.stringify(face ?? null)
  const f = draft?.from === from ? draft.face : (face ?? NEW_FACE)
  const change = (c: Partial<Face>) => setDraft({ from, face: { ...f, ...c } })
  const waiting = !face || JSON.stringify(f) !== from
  return (
    <Section title="Face tracking zoom" on={!!face} toggle={() => set(face ? undefined : NEW_FACE)} reset={() => set(undefined)}>
      <p className="hint">Click the face in the picture below. Set the zoom, then press Apply. The zoom stays on that point.</p>
      <div className="focus-pad">
        {picture && <img src={picture} alt="" />}
        <svg ref={box} viewBox="0 0 1 1" preserveAspectRatio="none" role="slider" aria-label="Zoom focus" aria-valuenow={Math.round(f.x * 100)} onPointerDown={(e) => drag(e, (x, y) => change({ x: Math.round(x * 100) / 100, y: Math.round((1 - y) * 100) / 100 }))} />
        <i style={{ left: `${f.x * 100}%`, top: `${f.y * 100}%` }} />
      </div>
      <Slider label="Magnification" value={f.mag} min={1} max={4} base={1.5} set={(mag) => change({ mag })} />
      <Slider label="Focus X" value={f.x} min={0} max={1} show={100} unit="%" base={0.5} set={(x) => change({ x })} />
      <Slider label="Focus Y" value={f.y} min={0} max={1} show={100} unit="%" base={0.4} set={(y) => change({ y })} />
      <label className="slide pick"><span>Styles</span><select value={f.easeIn && f.easeOut ? 'In & Out' : f.easeIn ? 'In' : f.easeOut ? 'Out' : 'Hold'} onChange={(e) => change({ easeIn: /In/.test(e.target.value) ? f.easeIn || 0.3 : 0, easeOut: /Out/.test(e.target.value) ? f.easeOut || 0.3 : 0 })}>{['In & Out', 'In', 'Out', 'Hold'].map((s) => <option key={s}>{s}</option>)}</select></label>
      <Slider label="Ease in duration" value={f.easeIn} min={0} max={2} unit="s" base={0.3} set={(easeIn) => change({ easeIn })} />
      <Slider label="Ease out duration" value={f.easeOut} min={0} max={2} unit="s" base={0.3} set={(easeOut) => change({ easeOut })} />
      <div className="adds">
        <button className="apply-face" disabled={!waiting} onClick={() => set(f)}>{waiting ? 'Apply' : 'Applied'}</button>
        {face && <button onClick={() => set(undefined)}><Trash2 /> Remove</button>}
      </div>
    </Section>
  )
}

// What the Tracking and Eye contact sections can do; App does the work.
export type Follow = { track(clipId: string, options: { scale: boolean; planar: boolean }): void; clear(clipId: string): void; eyes(clipId: string, strength: number): void; restore(clipId: string): void }

export function TrackSection({ ui, set, id, follow, tracked }: { ui: Bag; set(c: Bag): void; id: string; follow: Follow; tracked: boolean }) {
  const r = rack(ui, set)
  const mode = String(r.val('track.mode', 'Object tracking'))
  return <Section title="Tracking">
    {r.pick('Mode', 'track.mode', ['Object tracking', 'Planar tracking'])}
    {r.check('Follow scale', 'track.scale')}
    <div className="adds">
      <button className="start-track" onClick={() => follow.track(id, { scale: !!r.val('track.scale', false), planar: mode === 'Planar tracking' })}>Select in viewer and track</button>
      {tracked && <button onClick={() => follow.clear(id)}>Remove tracking</button>}
    </div>
    <p className="hint">Put this layer above a video, move the playhead to where the object is clear, then drag a box round it. {mode === 'Planar tracking' ? 'Planar follows turning too; use it on flat things.' : ''}</p>
  </Section>
}

export function EyeSection({ ui, set, id, follow, fixed, blocked }: { ui: Bag; set(c: Bag): void; id: string; follow: Follow; fixed: boolean; blocked: boolean }) {
  const r = rack(ui, set)
  const strength = r.val('eyes.strength', 70)
  return <Section title="Eye contact">
    {r.slide('Strength', 'eyes.strength', 0, 100, 70)}
    <div className="adds">
      {fixed ? <button onClick={() => follow.restore(id)}>Remove eye contact</button>
        : <button className="start-eyes" disabled={blocked} onClick={() => follow.eyes(id, strength / 100)}>Mark the eyes and apply</button>}
    </div>
    <p className="hint">{blocked ? 'Restore the original clip first.' : 'Pause on a frame where both eyes are open, then click the middle of one eye and then the other. Works best on small looks away, such as reading a script under the camera.'}</p>
  </Section>
}
