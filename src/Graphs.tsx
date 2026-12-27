// Small draggable graphs: equaliser, compressor and curves.
import { useRef, type PointerEvent as ReactPointerEvent } from 'react'

export type Point = [number, number] // both 0 to 1, y upwards

// Follows the pointer from a press until it is let go, in 0..1 of the graph.
export function useDrag() {
  const box = useRef<SVGSVGElement>(null)
  return { box, drag: (e: ReactPointerEvent, move: (x: number, y: number) => void) => {
    e.preventDefault()
    const to = (at: { clientX: number; clientY: number }) => {
      const r = box.current!.getBoundingClientRect()
      move(Math.max(0, Math.min(1, (at.clientX - r.left) / r.width)), Math.max(0, Math.min(1, 1 - (at.clientY - r.top) / r.height)))
    }
    const stop = () => { removeEventListener('pointermove', to); removeEventListener('pointerup', stop) }
    addEventListener('pointermove', to)
    addEventListener('pointerup', stop)
    to(e)
  } }
}

const line = (points: Point[]) => points.map(([x, y]) => `${x * 100},${(1 - y) * 100}`).join(' ')

// Gain of five frequency bands, -12 to +12 dB.
export function Equalizer({ gains, set }: { gains: number[]; set(band: number, gain: number): void }) {
  const { box, drag } = useDrag()
  const at = [60, 250, 1000, 4000, 12000].map((f) => Math.log10(f / 30) / Math.log10(20000 / 30))
  const points: Point[] = gains.map((g, i) => [at[i], 0.5 + g / 28])
  return (
    <div className="graph">
      <svg ref={box} viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Equalizer">
        <line x1="0" x2="100" y1="50" y2="50" className="zero" />
        <polyline points={line([[0, points[0][1]], ...points, [1, points[4][1]]])} />
      </svg>
      {points.map(([x, y], i) => <i key={i} role="slider" aria-label={`Band ${i + 1} gain`} aria-valuenow={gains[i]} style={{ left: `${x * 100}%`, top: `${(1 - y) * 100}%` }} onPointerDown={(e) => drag(e, (_, v) => set(i, Math.round(Math.max(-12, Math.min(12, (v - 0.5) * 28)) * 2) / 2))} />)}
      <small style={{ top: '6%' }}>+12</small><small style={{ top: '46%' }}>0</small><small style={{ top: '86%' }}>-12</small>
    </div>
  )
}

// Output level against input level, -60 to +12 dB. Drag the knee to set the threshold.
export function Compressor({ threshold, ratio, makeup, set }: { threshold: number; ratio: number; makeup: number; set(threshold: number): void }) {
  const { box, drag } = useDrag()
  const x = (db: number) => (db + 60) / 72
  const out = (db: number) => (db <= threshold ? db : threshold + (db - threshold) / ratio) + makeup
  const points: Point[] = [-60, threshold, 12].map((db) => [x(db), x(out(db))])
  return (
    <div className="graph square">
      <svg ref={box} viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Compressor curve">
        <line x1="0" y1="100" x2="100" y2="0" className="zero" />
        <polyline points={line(points)} />
      </svg>
      <i role="slider" aria-label="Threshold" aria-valuenow={threshold} style={{ left: `${points[1][0] * 100}%`, top: `${(1 - points[1][1]) * 100}%` }} onPointerDown={(e) => drag(e, (v) => set(Math.round(Math.max(-60, Math.min(0, v * 72 - 60)))))} />
    </div>
  )
}

// A curve through draggable points. Press on empty space to add one, double-click a point to remove it.
export function Curve({ points, set, label, picked, pick, hue, back }: { back?: string; points: Point[]; set(p: Point[]): void; label: string; picked?: number; pick?(i: number): void; hue?: boolean }) {
  const { box, drag } = useDrag()
  const hold = (e: ReactPointerEvent, list: Point[], i: number) => {
    pick?.(i)
    drag(e, (x, y) => {
      const at = i === 0 ? 0 : i === list.length - 1 ? 1 : Math.max(list[i - 1][0] + 0.01, Math.min(list[i + 1][0] - 0.01, x))
      set(list.map((p, k) => (k === i ? [at, y] : p)))
    })
  }
  const add = (e: ReactPointerEvent) => {
    const r = box.current!.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width
    const i = points.findIndex((p) => p[0] > x)
    if (i > 0) hold(e, [...points.slice(0, i), [x, 1 - (e.clientY - r.top) / r.height], ...points.slice(i)], i)
  }
  return (
    <div className={hue ? 'graph curve hue' : 'graph curve'}>
      <svg ref={box} viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={label} onPointerDown={add}>
        {back && <path className="histogram" d={back} />}
        <line x1="0" x2="100" y1="50" y2="50" className="zero" />
        <polyline points={line(points)} />
      </svg>
      {points.map(([x, y], i) => <i key={i} data-on={picked === i || undefined} style={{ left: `${x * 100}%`, top: `${(1 - y) * 100}%` }} onPointerDown={(e) => hold(e, points, i)} onDoubleClick={() => i && i < points.length - 1 && set(points.filter((_, k) => k !== i))} />)}
    </div>
  )
}
