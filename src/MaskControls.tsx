// The handles of a mask on the video: move, resize, feather, turn a gradient and draw with the pen.
import type { PointerEvent as ReactPointerEvent } from 'react'
import { curves, maskDefaults, toFrame, type Mask, type Placed } from './look'

type Make = (u: number, v: number) => Mask
type Props = {
  placed: Placed; mask: Mask; W: number; H: number; dot: number; node: number; setNode(n: number): void
  drag(e: ReactPointerEvent, make: Make): void
  add(e: ReactPointerEvent): [number, number]; change(mask: Mask): void
}

const clamp = (v: number) => Math.max(0, Math.min(1, v))

export default function MaskControls({ placed: p, mask, W, H, dot, node, setNode, drag, add, change }: Props) {
  const [pw, ph] = [p.w, p.h]
  const m = { ...maskDefaults(mask.shape, pw / ph), ...mask }
  const at = (u: number, v: number) => toFrame(p, u, v)
  const d = (list: [number, number][]) => list.map(([u, v], i) => `${i ? 'L' : 'M'}${at(u, v).join(' ')}`).join(' ')
  const handle = (key: string, u: number, v: number, make: Make, title: string, diamond?: boolean) => {
    const [x, y] = at(u, v)
    const props = { className: 'knob', onPointerDown: (e: ReactPointerEvent) => drag(e, make) }
    return diamond
      ? <rect key={key} {...props} x={x - dot * 0.8} y={y - dot * 0.8} width={dot * 1.6} height={dot * 1.6} transform={`rotate(45 ${x} ${y})`}><title>{title}</title></rect>
      : <circle key={key} {...props} cx={x} cy={y} r={dot}><title>{title}</title></circle>
  }
  const move = handle('move', m.x, m.y, (u, v) => ({ ...mask, x: u, y: v }), 'Drag to move the mask')
  const soft = m.feather * Math.min(pw, ph) * 0.25

  const body = () => {
    if (m.shape === 'linear') {
      const a = (m.angle! * Math.PI) / 180
      const half = (m.len! * ph) / 2
      const ends = [-1, 1].map((s): [number, number] => [m.x - (s * Math.sin(a) * half) / pw, m.y + (s * Math.cos(a) * half) / ph])
      const pull = (i: number): Make => (u, v) => {
        const other = ends[1 - i]
        const sign = i ? 1 : -1
        const [dx, dy] = [(u - other[0]) * pw * sign, (v - other[1]) * ph * sign]
        return { ...mask, x: (u + other[0]) / 2, y: (v + other[1]) / 2, angle: Math.round((Math.atan2(-dx, dy) * 180) / Math.PI), len: Math.max(0.02, Math.hypot(dx, dy) / ph) }
      }
      return <><path className="line" d={d(ends)} />{move}{ends.map(([u, v], i) => handle(`end${i}`, u, v, pull(i), 'Drag to turn and stretch the fade'))}</>
    }
    if (m.shape === 'pen') {
      const points = m.points ?? []
      const path = points.length
        ? `M${at(points[0][0], points[0][1]).join(' ')} ${curves(points, !!m.closed).map((c) => `C${at(c[0], c[1])} ${at(c[2], c[3])} ${at(c[4], c[5])}`).join(' ')}${m.closed ? ' Z' : ''}`
        : ''
      return (
        <>
          {!m.closed && <rect className="draw" x={0} y={0} width={W} height={H} onPointerDown={(e) => { const [u, v] = add(e); change({ ...mask, points: [...points, [u, v]] }); setNode(points.length) }} />}
          <path className="line" d={path} />
          {points.map(([u, v, smooth], i) => {
            const [x, y] = at(u, v)
            return <circle key={i} className={node === i ? 'knob on' : 'knob'} cx={x} cy={y} r={dot} onPointerDown={(e) => {
              setNode(i)
              if (!m.closed && i === 0 && points.length > 2) { e.stopPropagation(); e.preventDefault(); return change({ ...mask, closed: true }) }
              drag(e, (u2, v2) => ({ ...mask, points: points.map((q, j) => (j === i ? [u2, v2, smooth] : q)) }))
            }} />
          })}
        </>
      )
    }
    const [hw, hh] = [(m.w ?? 0.5) / 2, m.h! / 2]
    const wide = (u: number) => Math.max(0.01, Math.abs(u - m.x) * 2)
    const tall = (v: number) => Math.max(0.01, Math.abs(v - m.y) * 2)
    if (m.shape === 'text') return <>{move}{handle('size', m.x, m.y + hh, (_u, v) => ({ ...mask, h: tall(v) }), 'Drag to size the text')}</>
    const circle = m.shape === 'circle'
    const ring = (grow: number) => {
      const [rx, ry] = [hw + grow / pw, hh + grow / ph]
      if (!circle) return d([[m.x - rx, m.y - ry], [m.x + rx, m.y - ry], [m.x + rx, m.y + ry], [m.x - rx, m.y + ry], [m.x - rx, m.y - ry]])
      return d(Array.from({ length: 65 }, (_, i): [number, number] => [m.x + rx * Math.cos((i * Math.PI) / 32), m.y + ry * Math.sin((i * Math.PI) / 32)]))
    }
    const k = circle ? Math.SQRT1_2 : 1
    const featherAt: [number, number] = [m.x + hw * k + soft / pw, m.y - hh * (circle ? k : 0.5)]
    const feather: Make = (u, v) => {
      const out = circle ? (Math.hypot((u - m.x) / hw, (v - m.y) / hh) - 1) * hw : Math.abs(u - m.x) - hw
      return { ...mask, feather: clamp((out * pw) / (Math.min(pw, ph) * 0.25)) }
    }
    return (
      <>
        <path className="line" d={ring(0)} />
        {soft > 0 && <path className="line soft" d={ring(soft)} />}
        {move}
        {[-1, 1].map((s) => handle(`w${s}`, m.x + s * hw, m.y, (u) => ({ ...mask, w: wide(u) }), 'Drag to change the width'))}
        {[-1, 1].map((s) => handle(`h${s}`, m.x, m.y + s * hh, (_u, v) => ({ ...mask, h: tall(v) }), 'Drag to change the height'))}
        {!circle && [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => handle(`c${a}${b}`, m.x + a * hw, m.y + b * hh, (u, v) => ({ ...mask, w: wide(u), h: tall(v) }), 'Drag to resize'))}
        {handle('feather', ...featherAt, feather, 'Drag outwards to feather the edge', true)}
      </>
    )
  }
  return <svg className="mask-controls" viewBox={`0 0 ${W} ${H}`}>{body()}</svg>
}
