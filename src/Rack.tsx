// Rows of the Inspector that read and write one flat map of settings.
import type { ReactNode } from 'react'
import { Section, Slider } from './Controls'
import type { Bag } from './audio'

export function rack(bag: Bag, set: (change: Bag) => void) {
  const val = <T extends number | string | boolean>(key: string, base: T) => (bag[key] ?? base) as T
  const slide = (label: string, key: string, min: number, max: number, base: number, unit = '', step = 1) =>
    <Slider key={key} label={label} value={val(key, base)} min={min} max={max} step={step} base={base} unit={unit} set={(v) => set({ [key]: v })} />
  const check = (label: string, key: string, base = false) =>
    <label key={key} className="check"><input type="checkbox" checked={val(key, base)} onChange={(e) => set({ [key]: e.target.checked })} /> {label}</label>
  const pick = (label: string, key: string, options: string[], base = options[0]) => (
    <label key={key} className="slide pick"><span>{label}</span><select value={val(key, base)} onChange={(e) => set({ [key]: e.target.value })}>{options.map((o) => <option key={o}>{o}</option>)}</select></label>
  )
  const seg = (key: string, options: string[], base = options[0]) => (
    <div key={key} className="seg wide-seg">{options.map((o) => <button key={o} aria-pressed={val(key, base) === o} onClick={() => set({ [key]: o })}>{o}</button>)}</div>
  )
  // A section with its own on/off switch; `soon` marks one whose controls do not change the output yet.
  const sec = (title: string, key: string, children: ReactNode, { soon, extra }: { soon?: boolean; extra?: Bag } = {}) => (
    <Section key={key} title={title} soon={soon} on={val(`${key}.on`, false)} toggle={() => set({ ...extra, [`${key}.on`]: !val(`${key}.on`, false) })}
      reset={() => set(Object.fromEntries(Object.keys(bag).filter((k) => k === key || k.startsWith(`${key}.`)).map((k) => [k, undefined as unknown as string])))}>
      {children}
    </Section>
  )
  return { val, slide, check, pick, seg, sec, set }
}
export type Rack = ReturnType<typeof rack>

export const Soon = () => <em className="soon" title="The control is here; it does not change the video or sound yet">soon</em>
