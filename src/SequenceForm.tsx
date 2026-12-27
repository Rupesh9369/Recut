import { useEffect, useRef, useState } from 'react'

export type Sequence = { name: string; width: number; height: number; fps: number; rate: number }

const PRESETS: [string, number, number][] = [['Full HD 16:9', 1920, 1080], ['Reel / Short 9:16', 1080, 1920], ['Square 1:1', 1080, 1080], ['4K 16:9', 3840, 2160], ['HD 16:9', 1280, 720]]
const even = (v: number) => Math.max(16, Math.min(7680, Math.round(v) || 16)) & ~1

// Sequence settings, for a new project (with a name) or the open timeline.
export default function SequenceForm({ title, initial, withName, onSave, onClose }: { title: string; initial: Sequence; withName?: boolean; onSave(s: Sequence): void; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [s, set] = useState(initial)
  useEffect(() => dialog.current!.showModal(), [])
  const preset = PRESETS.findIndex(([, w, h]) => w === s.width && h === s.height)
  return (
    <dialog ref={dialog} className="sequence" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); onSave({ ...s, name: s.name.trim() || initial.name, width: even(s.width), height: even(s.height) }) }}>
        <h2>{title}</h2>
        {withName && <label>Name<input autoFocus value={s.name} onChange={(e) => set({ ...s, name: e.target.value })} onFocus={(e) => e.target.select()} /></label>}
        <label>Preset
          <select value={preset} onChange={(e) => { const p = PRESETS[+e.target.value]; if (p) set({ ...s, width: p[1], height: p[2] }) }}>
            {PRESETS.map(([n], i) => <option key={n} value={i}>{n}</option>)}
            <option value={-1}>Custom</option>
          </select>
        </label>
        <label>Frame size
          <span>
            <input type="number" aria-label="Width" min={16} max={7680} value={s.width} onChange={(e) => set({ ...s, width: +e.target.value })} /> ×
            <input type="number" aria-label="Height" min={16} max={7680} value={s.height} onChange={(e) => set({ ...s, height: +e.target.value })} />
          </span>
        </label>
        <label>Timebase
          <select value={s.fps} onChange={(e) => set({ ...s, fps: +e.target.value })}>
            {[24, 25, 30, 50, 60].map((f) => <option key={f} value={f}>{f} frames/second</option>)}
          </select>
        </label>
        <label>Audio sample rate
          <select value={s.rate} onChange={(e) => set({ ...s, rate: +e.target.value })}>
            <option value={44100}>44100 Hz</option>
            <option value={48000}>48000 Hz</option>
          </select>
        </label>
        <footer><button type="button" onClick={onClose}>Cancel</button><button className="ok">{withName ? 'Create' : 'OK'}</button></footer>
      </form>
    </dialog>
  )
}
