// What floats over the viewer: the selected clip's buttons, cropping, and picking an object to cut out.
import { useState, type PointerEvent as ReactPointerEvent } from 'react'
import { ArrowDownToLine, ArrowUpToLine, AudioLines, Check, CircleMinus, CirclePlus, Copy, Crop, Lock, RotateCcw, SlidersHorizontal, Sparkles, Target, Trash2, Unlock, X } from 'lucide-react'
import { drag } from './drag'

export type Act = { enhanced: boolean; aiEdit(): void; crop(): void; enhance(): void; reset(): void; duplicate(): void; remove(): void; up(): void; down(): void; settings(): void }
export type Cut = { l: number; t: number; r: number; b: number }
export type Box = { left: number; top: number; width: number; height: number; angle: number; flipX: boolean; flipY: boolean }

export function ClipBar({ act, media }: { act: Act; media: boolean }) {
  const button = (label: string, Icon: typeof Crop, run: () => void, disabled = false, pressed?: boolean) =>
    <button title={label} aria-label={label} aria-pressed={pressed} disabled={disabled} onClick={run}><Icon /></button>
  return (
    <div className="clip-bar" role="toolbar" aria-label="Selected clip" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <button title="Point the AI at this moment" onClick={act.aiEdit}><Sparkles /> AI Edit</button>
      {button('Crop', Crop, act.crop, !media)}
      {button('Voice enhancement', AudioLines, act.enhance, !media, act.enhanced)}
      {button('Reset position', Target, act.reset)}
      {button('Duplicate', Copy, act.duplicate)}
      {button('Delete', Trash2, act.remove)}
      {button('Bring up a layer', ArrowUpToLine, act.up)}
      {button('Send down a layer', ArrowDownToLine, act.down)}
      {button('Settings', SlidersHorizontal, act.settings)}
    </div>
  )
}

const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
const clamp = (v: number, other: number) => Math.max(0, Math.min(0.9 - other, v))

// Drag the edges over the whole picture; nothing changes until the tick.
export function Cropper({ box, start, done, cancel }: { box: Box; start: Cut; done(c: Cut): void; cancel(): void }) {
  const [cut, setCut] = useState(start)
  const [lock, setLock] = useState(false)
  // A flipped picture shows its right side on the left.
  const flip = (c: Cut): Cut => ({ l: box.flipX ? c.r : c.l, r: box.flipX ? c.l : c.r, t: box.flipY ? c.b : c.t, b: box.flipY ? c.t : c.b })
  const seen = flip(cut)
  const press = (e: ReactPointerEvent, handle: string) => {
    e.preventDefault()
    e.stopPropagation()
    const [x0, y0, from] = [e.clientX, e.clientY, seen]
    const frame = (e.currentTarget as HTMLElement).closest('.cropper')!.getBoundingClientRect()
    const scale = frame.width && box.width ? (e.currentTarget as HTMLElement).closest<HTMLElement>('.cropper')!.offsetWidth : 1
    const full = { w: scale, h: (e.currentTarget as HTMLElement).closest<HTMLElement>('.cropper')!.offsetHeight }
    const a = (box.angle * Math.PI) / 180
    drag((m) => {
      const [mx, my] = [m.clientX - x0, m.clientY - y0]
      // How far the pointer went along the picture's own sides.
      const dx = (mx * Math.cos(a) + my * Math.sin(a)) / full.w
      const dy = (-mx * Math.sin(a) + my * Math.cos(a)) / full.h
      const next = { ...from }
      let inward = 0
      if (handle.includes('w')) next.l = clamp(from.l + (inward = dx), from.r)
      if (handle.includes('e')) next.r = clamp(from.r + (inward = -dx), from.l)
      if (handle.includes('n')) next.t = clamp(from.t + (inward = dy), from.b)
      if (handle.includes('s')) next.b = clamp(from.b + (inward = -dy), from.t)
      // Locked: the same share comes off both directions, which keeps the shape.
      if (lock) {
        if (handle.length === 2) {
          const d = handle.includes('w') ? dx : -dx
          next.l = handle.includes('w') ? clamp(from.l + d, from.r) : from.l
          next.r = handle.includes('e') ? clamp(from.r + d, from.l) : from.r
          if (handle.includes('n')) next.t = clamp(from.t + d, from.b)
          else next.b = clamp(from.b + d, from.t)
        } else if (handle === 'w' || handle === 'e') [next.t, next.b] = [clamp(from.t + inward / 2, from.b), clamp(from.b + inward / 2, from.t)]
        else [next.l, next.r] = [clamp(from.l + inward / 2, from.r), clamp(from.r + inward / 2, from.l)]
      }
      setCut(flip(next))
    })
  }
  return (
    <>
      <div className="cropper" style={{ left: `${box.left}%`, top: `${box.top}%`, width: `${box.width}%`, height: `${box.height}%`, rotate: `${box.angle}deg` }} onPointerDown={(e) => e.stopPropagation()}>
        <div className="crop-rect" style={{ left: `${seen.l * 100}%`, top: `${seen.t * 100}%`, right: `${seen.r * 100}%`, bottom: `${seen.b * 100}%` }}>
          {HANDLES.map((h) => <i key={h} className={h} onPointerDown={(e) => press(e, h)} />)}
        </div>
      </div>
      <div className="clip-bar crop-bar" role="toolbar" aria-label="Crop" onPointerDown={(e) => e.stopPropagation()}>
        <button title="Apply crop" aria-label="Apply crop" onClick={() => done(cut)}><Check /></button>
        <button title="Cancel" aria-label="Cancel crop" onClick={cancel}><X /></button>
        <button title="Reset crop" aria-label="Reset crop" onClick={() => setCut({ l: 0, t: 0, r: 0, b: 0 })}><RotateCcw /></button>
        <button title="Keep the picture's shape" aria-label="Lock aspect" aria-pressed={lock} onClick={() => setLock(!lock)}>{lock ? <Lock /> : <Unlock />}</button>
      </div>
    </>
  )
}

export function ObjectBar({ tool, points, pick, useFrame, cancel, done }: { tool: string; points: number; pick(tool: string): void; useFrame(): void; cancel(): void; done(): void }) {
  return (
    <div className="object-bar" role="toolbar" aria-label="Object cutout" onPointerDown={(e) => e.stopPropagation()}>
      <b>Click or paint the object</b>
      <button onClick={useFrame}>Use current frame</button>
      <button aria-pressed={tool === 'Add'} onClick={() => pick('Add')}><CirclePlus /> Add</button>
      <button aria-pressed={tool === 'Remove'} onClick={() => pick('Remove')}><CircleMinus /> Remove</button>
      <button className="cancel" onClick={cancel}>Cancel</button>
      <button className="ok" disabled={!points} onClick={done}>Done</button>
    </div>
  )
}
