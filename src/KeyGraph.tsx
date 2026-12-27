// The keyframe buttons and the graph editor of the Inspector.
import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { bezierOf, keyAt, nextKey, put, sourceTime, timelineTime, toggleKey, valueAt, withKeys, type Ease, type Key, type Prop } from './anim'
import type { Keying } from './Controls'
import { useDrag } from './Graphs'
import { length, type Clip } from './timeline'

type Edit = (clip: Clip, tag: string) => void

export const keying = (clip: Clip, prop: Prop, t: number, edit: Edit, seek: (t: number) => void): Keying => {
  const [before, after] = [nextKey(clip, prop, t, -1), nextKey(clip, prop, t, 1)]
  return {
    on: !!keyAt(clip, prop, t), animated: !!clip.fx?.keys?.[prop]?.length,
    toggle: () => edit(toggleKey(clip, prop, t), `key-${prop}`),
    prev: before === null ? undefined : () => seek(before),
    next: after === null ? undefined : () => seek(after),
  }
}

const NAMES: Record<Prop, string> = { x: 'Position X', y: 'Position Y', z: 'Position Z', scale: 'Scale', rotation: 'Rotation', rx: 'Tilt X', ry: 'Tilt Y', opacity: 'Opacity', volume: 'Volume' }
// The least a graph spans from bottom to top, so a small move does not fill it.
const SPAN: Record<Prop, number> = { x: 0.2, y: 0.2, z: 0.2, scale: 0.5, rotation: 20, rx: 20, ry: 20, opacity: 1, volume: 1 }

export function KeyGraph({ clip, props, t, seek, edit }: { clip: Clip; props: Prop[]; t: number; seek(t: number): void; edit: Edit }) {
  const animated = props.filter((p) => clip.fx?.keys?.[p]?.length)
  const [picked, setPicked] = useState<Prop>('x')
  const [at, setAt] = useState(0)
  const [big, setBig] = useState(false)
  const held = useRef<[number, number] | null>(null) // the range stays still while a point is dragged
  const { box, drag } = useDrag()
  const prop = animated.includes(picked) ? picked : animated[0]
  if (!prop) return <p className="hint">Press the diamond beside a value to animate it. Move the playhead, then change the value.</p>
  const keys = clip.fx!.keys![prop]!
  const k = Math.min(at, keys.length - 1)
  const long = length(clip)
  const values = keys.map((key) => key.v)
  const spare = Math.max(SPAN[prop], (Math.max(...values) - Math.min(...values)) * 1.6)
  const middle = (Math.max(...values) + Math.min(...values)) / 2
  const [lo, hi] = held.current ?? [middle - spare / 2, middle + spare / 2]
  const xOf = (s: number) => ((timelineTime(clip, s) - clip.start) / long) * 100
  const yOf = (v: number) => ((hi - v) / (hi - lo)) * 100
  const value = (y: number) => Math.round((lo + y * (hi - lo)) * 1000) / 1000
  const source = (x: number) => Math.round(sourceTime(clip, clip.start + x * long) * 1000) / 1000
  const save = (list: Key[], tag: string) => edit(withKeys(clip, prop, list), `graph-${prop}-${tag}`)
  const hold = (e: ReactPointerEvent, move: (x: number, y: number) => void) => {
    e.stopPropagation()
    held.current = [lo, hi]
    drag(e, move)
    addEventListener('pointerup', () => (held.current = null), { once: true })
  }
  const point = (e: ReactPointerEvent, i: number) => {
    setAt(i)
    hold(e, (x, y) => {
      const from = i ? keys[i - 1].t + 0.02 : -Infinity
      const to = i < keys.length - 1 ? keys[i + 1].t - 0.02 : Infinity
      save(keys.map((key, n) => (n === i ? { ...key, t: Math.max(from, Math.min(to, source(x))), v: value(y) } : key)), `point-${i}`)
    })
  }
  const [a, b] = [keys[k], keys[k + 1]]
  const shape = b && a.e !== 'hold' ? bezierOf(a.e) : null
  // A bezier handle sits in the stretch after the chosen key.
  const handles = shape && b ? ([0, 2] as const).map((n) => ({
    from: n ? b : a, s: a.t + shape[n] * (b.t - a.t), v: a.v + shape[n + 1] * (b.v - a.v),
    move: (x: number, y: number) => {
      const next = [...shape] as [number, number, number, number]
      next[n] = Math.round(Math.max(0, Math.min(1, (source(x) - a.t) / (b.t - a.t))) * 100) / 100
      if (Math.abs(b.v - a.v) > 1e-6) next[n + 1] = Math.round(((value(y) - a.v) / (b.v - a.v)) * 100) / 100
      save(keys.map((key, i) => (i === k ? { ...key, e: next } : key)), `handle-${k}`)
    },
  })) : []
  const line = Array.from({ length: 161 }, (_, i) => `${i / 1.6},${yOf(valueAt(keys, source(i / 160)))}`).join(' ')
  return (
    <div className="key-graph">
      <div className="adds">
        {animated.map((p) => <button key={p} aria-pressed={p === prop} onClick={() => { setPicked(p); setAt(0) }}>{NAMES[p]}</button>)}
        <button onClick={() => setBig(!big)}>{big ? 'Smaller' : 'Bigger'}</button>
      </div>
      <div className={big ? 'graph keys big' : 'graph keys'}>
        <svg ref={box} viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`${NAMES[prop]} graph`}
          onPointerDown={(e) => drag(e, (x) => seek(clip.start + x * long))}
          onDoubleClick={(e) => {
            const r = box.current!.getBoundingClientRect()
            const [x, y] = [(e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height]
            edit(put(clip, prop, value(y), clip.start + x * long, true), `graph-${prop}-add`)
          }}>
          <line className="zero" x1={((t - clip.start) / long) * 100} x2={((t - clip.start) / long) * 100} y1="0" y2="100" />
          <polyline points={line} />
          {handles.map((h, i) => <line key={i} className="stem" x1={xOf(h.from.t)} y1={yOf(h.from.v)} x2={xOf(h.s)} y2={yOf(h.v)} />)}
        </svg>
        {handles.map((h, i) => <i key={`h${i}`} className="handle" style={{ left: `${xOf(h.s)}%`, top: `${yOf(h.v)}%` }} onPointerDown={(e) => hold(e, h.move)} />)}
        {keys.map((key, i) => <i key={i} data-on={i === k || undefined} style={{ left: `${xOf(key.t)}%`, top: `${yOf(key.v)}%` }} onPointerDown={(e) => point(e, i)} onDoubleClick={() => edit(toggleKey(clip, prop, timelineTime(clip, key.t)), `graph-${prop}-remove`)} />)}
      </div>
      <div className="adds">
        <span>Key {k + 1} of {keys.length}</span>
        <select aria-label="Easing to the next key" value={Array.isArray(a.e) ? 'custom' : a.e ?? 'linear'} onChange={(e) => e.target.value !== 'custom' && save(keys.map((key, i) => (i === k ? { ...key, e: e.target.value as Ease } : key)), `ease-${k}`)}>
          {[['linear', 'Linear'], ['ease', 'Ease in & out'], ['in', 'Ease in'], ['out', 'Ease out'], ['hold', 'Hold'], ['custom', 'Custom (drag handles)']].map(([v, n]) => <option key={v} value={v}>{n}</option>)}
        </select>
        <button onClick={() => edit(toggleKey(clip, prop, timelineTime(clip, a.t)), `graph-${prop}-remove`)}>Delete key</button>
      </div>
    </div>
  )
}
