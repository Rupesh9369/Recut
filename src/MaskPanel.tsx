// The Mask section of the Inspector.
import { useEffect } from 'react'
import { ArrowLeftRight, Circle, Minus, PenTool, Plus, RectangleHorizontal, Trash2, Type, Blend as Fade } from 'lucide-react'
import { maskDefaults, type Mask } from './look'
import { Section, Slider } from './Controls'

// `local`: the mask of that local colour adjustment, not the clip's own.
export type MaskEdit = { id: string; node: number; local?: number } | null
type Props = { id: string; mask?: Mask; aspect: number; on: boolean; toggle(): void; set(mask: Mask | undefined): void; edit: MaskEdit; setEdit(v: MaskEdit): void }

const SHAPES = [['linear', 'Linear', Fade], ['circle', 'Circle', Circle], ['rect', 'Rectangle', RectangleHorizontal], ['text', 'Text', Type], ['pen', 'Pen', PenTool]] as const

export default function MaskPanel({ id, mask, aspect, on, toggle, set, edit, setEdit }: Props) {
  // The handles on the video go when this panel does.
  useEffect(() => () => setEdit(null), [])
  const node = edit?.id === id ? edit.node : -1
  const show = () => setEdit({ id, node: -1 })
  const m = mask && { ...maskDefaults(mask.shape, aspect), ...mask }
  const change = (part: Partial<Mask>) => set({ ...mask!, ...part })
  const [, label, Icon] = SHAPES.find(([s]) => s === m?.shape) ?? SHAPES[0]
  const percent = (name: string, key: 'x' | 'y' | 'w' | 'h' | 'feather' | 'round', min: number, max: number, base: number) =>
    <Slider label={name} value={m![key] ?? base} min={min} max={max} show={100} unit="%" base={base} set={(v) => change({ [key]: v })} />
  const basic = m && maskDefaults(m.shape, aspect)
  const stops = m?.stops ?? []
  const stop = (i: number, part: 0 | 1, value: number) =>
    Number.isFinite(value) && change({ stops: stops.map((s, j) => (j === i ? (part ? [s[0], value] : [value, s[1]]) : s) as [number, number]) })
  const points = m?.points ?? []
  return (
    <Section title="Mask" on={on} toggle={toggle} reset={() => { set(undefined); setEdit(null) }} onToggle={(open) => (open ? show() : setEdit(null))}>
      <div className="shapes">
        {SHAPES.map(([shape, name, ShapeIcon]) =>
          <button key={shape} aria-pressed={m?.shape === shape} onClick={() => { if (m?.shape !== shape) set({ ...maskDefaults(shape, aspect), stroke: mask?.stroke }); show() }}><ShapeIcon />{name}</button>)}
      </div>
      {m && (
        <div className="mask-card">
          <header>
            <Icon /><b>{label}</b>
            <button aria-pressed={!!m.invert} onClick={() => change({ invert: !m.invert })}>Invert</button>
            <button title="Delete the mask" aria-label="Delete mask" onClick={() => { set(undefined); setEdit(null) }}><Trash2 /></button>
          </header>
          {m.shape === 'linear' && <>
            <Slider label="Direction" value={m.angle!} min={-180} max={180} step={1} unit="°" base={0} set={(v) => change({ angle: v })} />
            <div className="ramp" style={{ background: `linear-gradient(90deg, ${[...stops].sort((a, b) => a[0] - b[0]).map(([at, o]) => `rgba(255,255,255,${o}) ${at * 100}%`).join(', ')})` }} />
            <div className="stops">
              <span>Position</span><span>Opacity</span>
              <button title="Reverse the fade" aria-label="Reverse the fade" onClick={() => change({ stops: stops.map(([at, o]): [number, number] => [1 - at, o]) })}><ArrowLeftRight /></button>
              {stops.map(([at, o], i) => [
                <input key={`p${i}`} type="number" aria-label={`Stop ${i + 1} position`} min={0} max={100} value={Math.round(at * 100)} onChange={(e) => stop(i, 0, Math.max(0, Math.min(1, +e.target.value / 100)))} />,
                <input key={`o${i}`} type="number" aria-label={`Stop ${i + 1} opacity`} min={0} max={100} value={Math.round(o * 100)} onChange={(e) => stop(i, 1, Math.max(0, Math.min(1, +e.target.value / 100)))} />,
                <button key={`r${i}`} title="Remove this stop" aria-label={`Remove stop ${i + 1}`} disabled={stops.length <= 2} onClick={() => change({ stops: stops.filter((_, j) => j !== i) })}><Minus /></button>,
              ])}
              <button className="wide" onClick={() => change({ stops: [...stops, [0.5, 0.5]] })}><Plus /> Add stop</button>
            </div>
            <small>100% keeps the picture, 0% shows the layers below.</small>
          </>}
          {(m.shape === 'circle' || m.shape === 'rect') && <>
            {percent('Center X', 'x', 0, 1, 0.5)}{percent('Center Y', 'y', 0, 1, 0.5)}
            {percent('Width', 'w', 0.01, 2, basic!.w!)}{percent('Height', 'h', 0.01, 2, basic!.h!)}
            {m.shape === 'rect' && percent('Round corners', 'round', 0, 0.5, 0)}
            {percent('Feather', 'feather', 0, 1, basic!.feather)}
          </>}
          {m.shape === 'text' && <>
            <input className="mask-text" aria-label="Mask text" value={m.text} maxLength={60} onChange={(e) => change({ text: e.target.value })} />
            {percent('Center X', 'x', 0, 1, 0.5)}{percent('Center Y', 'y', 0, 1, 0.5)}{percent('Size', 'h', 0.03, 1, 0.3)}{percent('Feather', 'feather', 0, 1, 0)}
          </>}
          {m.shape === 'pen' && <>
            <p>{m.closed ? 'Drag the points on the video to change the shape.' : points.length > 2 ? 'Click the first point to close the shape.' : 'Click on the video to place points.'}</p>
            <button className="wide" onClick={() => { set({ ...mask!, points: [], closed: false }); show() }}>Redraw</button>
            <div className="nodes">
              <button disabled={!points[node]} onClick={() => change({ points: points.map((p, i) => (i === node ? [p[0], p[1], p[2] ? 0 : 1] : p)) })}>{points[node]?.[2] ? 'Sharp point' : 'Smooth point'}</button>
              <button disabled={!points[node]} onClick={() => { const left = points.filter((_, i) => i !== node); change({ points: left, closed: m.closed && left.length > 2 }); show() }}>Delete point</button>
            </div>
            {percent('Feather', 'feather', 0, 1, 0)}
          </>}
        </div>
      )}
      {m && m.shape !== 'linear' && <>
        <label className="slide pick"><span>Stroke</span><select value={m.stroke ? 'solid' : ''} onChange={(e) => change({ stroke: e.target.value ? { color: '#ffffff', width: 0.01 } : undefined })}><option value="">None</option><option value="solid">Solid</option></select></label>
        {m.stroke && <>
          <label className="slide pick"><span>Stroke colour</span><input type="color" aria-label="Stroke colour" value={m.stroke.color} onChange={(e) => change({ stroke: { ...m.stroke!, color: e.target.value } })} /></label>
          <Slider label="Stroke width" value={m.stroke.width} min={0.002} max={0.08} step={0.002} show={1000} base={0.01} set={(v) => change({ stroke: { ...m.stroke!, width: v } })} />
        </>}
      </>}
    </Section>
  )
}
