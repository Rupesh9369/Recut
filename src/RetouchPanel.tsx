// The Retouch tab. Controls are stored per clip; a face and body engine is still to come.
import { useState } from 'react'
import { Section } from './Controls'
import { rack, Soon } from './Rack'
import type { Bag } from './audio'

const SKIN = ['Skin smoothing', 'Skin brightening', 'Even skin', 'Plumpness', 'Blemish removal', 'Smile lines', 'Dark circles', 'Clarity']
const SHAPE = ['Slim face', 'Small face', 'Jaw', 'Chin', 'Cheekbones', 'Forehead']
const FEATURES: Record<string, string[]> = {
  Eyes: ['Enlarge eyes', 'Brighten eyes', 'Eye spacing', 'Inner eye corners', 'Eye height', 'Eye tilt'],
  Nose: ['Slim nose', 'Nose length', 'Nose bridge', 'Nose tip'],
  Mouth: ['Mouth size', 'Lip fullness', 'Teeth whitening', 'Mouth height'],
  Eyebrows: ['Brow height', 'Brow thickness', 'Brow spacing', 'Brow tilt'],
}
const MAKEUP = ['Lipstick', 'Blush', 'Eyeshadow', 'Eyeliner', 'Contour', 'Highlighter']
const BODY = ['Smaller head', 'Longer neck', 'Slim arms', 'Square shoulders', 'Shoulder width', 'Slim body', 'Slim waist', 'Longer legs', 'Chest size', 'Hip width']
const BOTH_WAYS = ['Eye spacing', 'Eye height', 'Eye tilt', 'Shoulder width', 'Chest size', 'Hip width', 'Nose length', 'Mouth size', 'Mouth height', 'Brow height', 'Brow tilt', 'Brow spacing']
// What "Smart retouch" fills in at full strength.
const SMART: Record<string, number> = { 'Skin smoothing': 40, 'Even skin': 42, Plumpness: 15, 'Blemish removal': 45, 'Smile lines': 30, 'Dark circles': 33, Clarity: 12, 'Brighten eyes': 25 }

export default function RetouchPanel({ ui, set }: { ui: Bag; set(change: Bag): void }) {
  const [part, setPart] = useState<'Face' | 'Body'>('Face')
  const [feature, setFeature] = useState('Eyes')
  const r = rack(ui, set)
  const rows = (names: string[]) => names.map((n) => r.slide(n, `retouch.${n}`, BOTH_WAYS.includes(n) ? -50 : 0, BOTH_WAYS.includes(n) ? 50 : 100, 0))
  const filled = (strength: number) => Object.fromEntries(Object.entries(SMART).map(([n, v]) => [`retouch.${n}`, Math.round((v * strength) / 100)]))
  const smart = r.val('smart.on', false)
  const presets = r.val('presets', 0)
  return (
    <>
      <div className="inspect-tabs two" role="tablist">{(['Face', 'Body'] as const).map((n) => <button key={n} role="tab" aria-selected={part === n} onClick={() => setPart(n)}>{n}</button>)}</div>
      <div className="adds"><b>Preset</b><Soon /><button onClick={() => set({ presets: presets + 1 })}>+ Save preset{presets ? ` (${presets})` : ''}</button></div>
      <p className="hint">Adjust the look you want, then save it here to reuse it.</p>
      <Section title="Smart retouch" soon on={smart} toggle={() => set({ 'smart.on': !smart, ...(!smart && { 'skin.on': true, 'features.on': true, ...filled(r.val('smart', 60)) }) })}>
        <label className="slide"><span>Strength</span><input type="range" aria-label="Smart retouch strength" min={0} max={100} value={r.val('smart', 60)} onChange={(e) => set({ smart: +e.target.value, ...filled(+e.target.value) })} /><small>{r.val('smart', 60)}</small></label>
      </Section>
      {part === 'Face' ? <>
        {r.sec('Skin', 'skin', rows(SKIN), { soon: true })}
        {r.sec('Face shape', 'shape', rows(SHAPE), { soon: true })}
        {r.sec('Facial features', 'features', <>
          <div className="adds">{Object.keys(FEATURES).map((f) => <button key={f} aria-pressed={feature === f} onClick={() => setFeature(f)}>{f}</button>)}</div>
          {rows(FEATURES[feature])}
        </>, { soon: true })}
        {r.sec('Makeup', 'makeup', rows(MAKEUP), { soon: true })}
      </> : r.sec('Body', 'body', rows(BODY), { soon: true })}
    </>
  )
}
