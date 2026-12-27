// Timeline buttons for a solid colour layer and an adjustment layer.
import { useCallback, useState } from 'react'
import { Blend, PaintBucket } from 'lucide-react'
import Menu from './Menu'

const SWATCHES = ['#000000', '#ffffff', '#f26b2c', '#e5484d', '#f5c518', '#30a46c', '#3b82f6', '#8b5cf6']

export default function LayerButtons({ solid, adjustment }: { solid(color: string): void; adjustment(): void }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  const [color, setColor] = useState('#3b82f6')
  const close = useCallback(() => setAt(null), [])
  const add = (c: string) => { solid(c); close() }
  return (
    <>
      <button title="Add a solid colour layer" aria-label="Add solid layer" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setAt({ x: r.left, y: r.top - 110 }) }}><PaintBucket /></button>
      <button title="Add an adjustment layer: its effects and colour change everything below" aria-label="Add adjustment layer" onClick={adjustment}><Blend /></button>
      {at && (
        <Menu x={at.x} y={at.y} onClose={close}>
          <div className="swatches">{SWATCHES.map((c) => <button key={c} aria-label={`Solid ${c}`} style={{ background: c }} onClick={() => add(c)} />)}</div>
          <div className="swatch-custom"><input type="color" aria-label="Custom colour" value={color} onChange={(e) => setColor(e.target.value)} /><button onClick={() => add(color)}>Add solid</button></div>
        </Menu>
      )}
    </>
  )
}
