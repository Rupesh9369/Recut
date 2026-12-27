// The slider rows and folding sections of the Inspector.
import type { ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Diamond, RotateCcw } from 'lucide-react'

export type Keying = { on: boolean; animated: boolean; toggle(): void; prev?(): void; next?(): void }

export function Slider({ label, value, set, min, max, step = 0.01, base, unit = '', show = 1, add = 0, digits, tone, keyed }: { add?: number; digits?: number; tone?: string; keyed?: Keying; label: string; value: number; set(v: number): void; min: number; max: number; step?: number; base: number; unit?: string; show?: number }) {
  const shown = digits === undefined ? Math.round((value * show + add) * 1000) / 1000 : (value * show + add).toFixed(digits)
  const to = (v: number) => Number.isFinite(v) && set(Math.max(min, Math.min(max, v)))
  return (
    <div className={`slide${keyed ? ' keyed' : ''}${tone ? ` tone-${tone}` : ''}`}>
      <span>{label}</span>
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={(e) => to(+e.target.value)} onDoubleClick={() => set(base)} />
      <label><input type="number" aria-label={`${label} value`} step={step * Math.abs(show)} value={shown} onChange={(e) => e.target.value !== '' && to((+e.target.value - add) / show)} /><small>{unit}</small></label>
      {keyed && <span className="keys-at">
        <button title="Previous keyframe" aria-label={`Previous ${label} keyframe`} disabled={!keyed.prev} onClick={keyed.prev}><ChevronLeft /></button>
        <button title={keyed.on ? 'Remove the keyframe here' : 'Add a keyframe here'} aria-label={`Keyframe ${label}`} aria-pressed={keyed.on} data-animated={keyed.animated || undefined} onClick={keyed.toggle}><Diamond /></button>
        <button title="Next keyframe" aria-label={`Next ${label} keyframe`} disabled={!keyed.next} onClick={keyed.next}><ChevronRight /></button>
      </span>}
      <button title={`Reset ${label}`} aria-label={`Reset ${label}`} disabled={value === base} onClick={() => set(base)}><RotateCcw /></button>
    </div>
  )
}

export function Section({ title, on, toggle, reset, open, onToggle, soon, children }: { soon?: boolean; title: string; on?: boolean; toggle?(): void; reset?(): void; open?: boolean; onToggle?(open: boolean): void; children: ReactNode }) {
  return (
    <details open={open} className="section" onToggle={onToggle && ((e) => onToggle(e.currentTarget.open))}>
      <summary>
        {toggle && <input type="checkbox" role="switch" aria-label={`${title} on`} checked={on} onClick={(e) => e.stopPropagation()} onChange={toggle} />}
        <span>{title}{soon && <em className="soon" title="The control is here; it does not change the video or sound yet">soon</em>}</span>
        {reset && <button title={`Reset ${title}`} aria-label={`Reset ${title}`} onClick={(e) => { e.preventDefault(); reset() }}><RotateCcw /></button>}
      </summary>
      <div className={on === false ? 'bypassed' : undefined}>{children}</div>
    </details>
  )
}
