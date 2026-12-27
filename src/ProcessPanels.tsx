// Inspector sections for effects that render a copy of the file: cutout, chroma key, stabilisation and the rest.
import type { ReactNode } from 'react'
import { Section, Slider } from './Controls'
import { Brush, Eraser, Pipette, Trash2 } from 'lucide-react'
import { rack, Soon } from './Rack'
import type { Bag } from './audio'
import type { Process } from './process'

type Props = { process: Process; set(change: Process): void }
type CutProps = Props & { cut: boolean; busy?: { done: number }; auto(on: boolean): void; ui: Bag; setUi(change: Bag): void; write(process: Process, ui: Bag): void }

const Choice = ({ label, value, options, set }: { label: string; value: string; options: [string, string][]; set(v: string): void }) => (
  <label className="slide pick"><span>{label}</span><select value={value} onChange={(e) => set(e.target.value)}>{options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select></label>
)
const Check = ({ label, on, set, children }: { label: string; on: boolean; set(v: boolean): void; children?: ReactNode }) => (
  <div className={on ? 'cut-card on' : 'cut-card'}>
    <label className="check"><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} /> <b>{label}</b></label>
    {on && children}
  </div>
)
// Swatch, hex code and, where the browser has one, an eyedropper that takes a colour from anywhere on screen.
type Dropper = new () => { open(): Promise<{ sRGBHex: string }> }
const Colour = ({ label, value, set }: { label: string; value: string; set(v: string): void }) => {
  const Eye = (window as { EyeDropper?: Dropper }).EyeDropper
  return (
    <div className="slide pick"><span>{label}</span><div className="colour-row">
      <input type="color" aria-label={label} value={value} onChange={(e) => set(e.target.value)} />
      <input type="text" aria-label={`${label} hex`} key={value} defaultValue={value} onChange={(e) => /^#[0-9a-f]{6}$/i.test(e.target.value) && set(e.target.value.toLowerCase())} />
      {Eye && <button title="Pick a colour from the screen" aria-label={`Pick ${label} from the screen`} onClick={() => void new Eye().open().then((c) => set(c.sRGBHex), () => {})}><Pipette /></button>}
    </div></div>
  )
}

export function CutoutPanel({ process: p, set, cut, busy, auto, ui, setUi, write }: CutProps) {
  const r = rack(ui, setUi)
  const object = r.val('object.on', false)
  const edge = p.edge ?? { feather: 0, shrink: 0 }
  const chroma = p.chroma
  const stroke = p.stroke
  const key = (change: Partial<NonNullable<Process['chroma']>>) => set({ chroma: { ...chroma!, ...change } })
  const edges = (
    <>
      <Slider label="Feather" value={edge.feather} min={0} max={100} step={1} base={0} set={(feather) => set({ edge: { ...edge, feather } })} />
      <Slider label="Shrink/Expand" value={edge.shrink} min={-50} max={50} step={1} base={0} set={(shrink) => set({ edge: { ...edge, shrink } })} />
      <label className="check"><input type="checkbox" checked={!!edge.invert} onChange={(e) => set({ edge: { ...edge, invert: e.target.checked } })} /> Invert</label>
    </>
  )
  const active = cut || !!busy || object || !!chroma || !!stroke || !!p.edge
  // One write each way: several in a row would undo each other. Removing an auto cut-out takes its layer, so nothing else is left to keep.
  const toggle = () => {
    if (cut) return auto(false)
    const { chroma: c, edge: e, stroke: k, ...rest } = p
    if (active) return write(rest, { ...ui, 'object.on': false, 'object.editing': false, stash: JSON.stringify({ object, chroma: c, edge: e, stroke: k }) })
    const was = JSON.parse(String(r.val('stash', '{}')))
    if (!(was.chroma || was.edge || was.stroke || was.object)) return auto(true)
    write({ ...p, chroma: was.chroma, edge: was.edge, stroke: was.stroke }, { ...ui, 'object.on': !!was.object })
  }
  return (
    <Section title="Cutout" on={active} toggle={toggle} reset={() => set({ chroma: undefined, edge: undefined, stroke: undefined })}>
      <Check label="Auto Cutout" on={cut || !!busy} set={auto}>
        {busy ? <div className="progress"><u style={{ width: `${busy.done * 100}%` }} /><span>Processing {Math.round(busy.done * 100)}%</span></div> : edges}
      </Check>
      <Check label="Object Cutout" on={object} set={(on) => setUi({ 'object.on': on })}>
        <div className="adds">Object <Soon /><button aria-pressed={r.val('object.editing', false)} onClick={() => setUi({ 'object.editing': !r.val('object.editing', false) })}>Editing</button></div>
        {r.val('object.editing', false) && <div className="adds"><button>Use current frame</button>{r.seg('object.tool', ['Add', 'Remove'])}<button onClick={() => setUi({ 'object.editing': false })}>Cancel</button><button onClick={() => setUi({ 'object.editing': false })}>Done</button></div>}
        {r.slide('Feather', 'object.feather', 0, 100, 0)}{r.slide('Shrink/Expand', 'object.shrink', -50, 50, 0)}
        {r.check('Invert', 'object.invert')}
        <p className="hint">Select objects to start processing.</p>
      </Check>
      <Check label="Chroma Key" on={!!chroma} set={(on) => set({ chroma: on ? { color: '#00ff00', strength: 0.25, soften: 0, spill: 0.3 } : undefined })}>
        {chroma && <>
          <Colour label="Colour to remove" value={chroma.color} set={(color) => key({ color })} />
          <p className="hint">The picker's eyedropper takes a colour straight from the video.</p>
          <Slider label="Strength" value={chroma.strength} min={0} max={1} base={0.25} set={(strength) => key({ strength })} />
          <Slider label="Soften" value={chroma.soften} min={0} max={1} base={0} set={(soften) => key({ soften })} />
          <Slider label="Spill level" value={chroma.spill} min={0} max={1} base={0.3} set={(spill) => key({ spill })} />
          {!cut && edges}
        </>}
      </Check>
      {(cut || chroma || object || stroke) && <div className="cut-head"><button title="Remove all cutout settings" aria-label="Remove cutout" onClick={() => { if (cut) auto(false); setUi({ 'object.on': false, refine: '' }); set({ chroma: undefined, stroke: undefined, edge: undefined }) }}><Trash2 /></button></div>}
      <div className="adds">Manual Refine <Soon />{['Brush', 'Eraser'].map((t) => <button key={t} aria-pressed={r.val('refine', '') === t} onClick={() => setUi({ refine: r.val('refine', '') === t ? '' : t })}>{t === 'Brush' ? <Brush /> : <Eraser />} {t}</button>)}</div>
      {(cut || chroma || object) && <>
        <Choice label="Cutout stroke" value={stroke?.style ?? ''} options={[['', 'None'], ['solid', 'Solid'], ['dashed', 'Dashed']]}
          set={(style) => set({ stroke: style ? { color: '#ffffff', width: 4, place: 4, ...stroke, style: style as 'solid' } : undefined })} />
        {stroke && <>
          <Colour label="Stroke colour" value={stroke.color} set={(color) => set({ stroke: { ...stroke, color } })} />
          <Slider label="Width" value={stroke.width} min={1} max={30} step={1} base={4} set={(width) => set({ stroke: { ...stroke, width } })} />
          <Slider label="Placement" value={stroke.place} min={-20} max={20} step={1} base={4} set={(place) => set({ stroke: { ...stroke, place } })} />
        </>}
      </>}
    </Section>
  )
}

export function VideoPanels({ process: p, set, fps, after }: Props & { fps: number; after: ReactNode }) {
  const { stabilize, deflicker, interpolate, blur } = p
  const section = (title: string, on: boolean, toggle: () => void, body: ReactNode) => <Section title={title} on={on} toggle={toggle}>{body}</Section>
  return (
    <>
      {section('Stabilization', !!stabilize, () => set({ stabilize: stabilize ? undefined : { level: 'rec', crop: true } }), stabilize && <>
        <Choice label="Level" value={stabilize.level} options={[['min', 'Minimum crop'], ['rec', 'Recommended'], ['max', 'Most stable']]} set={(level) => set({ stabilize: { ...stabilize, level: level as 'rec' } })} />
        <Choice label="Crop" value={stabilize.crop ? 'auto' : 'edges'} options={[['auto', 'Auto'], ['edges', 'Transparent edges']]} set={(v) => set({ stabilize: { ...stabilize, crop: v === 'auto' } })} />
      </>)}
      {after}
      {section('Deflicker', !!deflicker, () => set({ deflicker: deflicker ? undefined : { mode: 'fluorescent', strength: 5 } }), deflicker && <>
        <Choice label="Mode" value={deflicker.mode} options={[['fluorescent', 'Fluorescent light'], ['timelapse', 'Time-lapse']]} set={(mode) => set({ deflicker: { ...deflicker, mode: mode as 'timelapse' } })} />
        <Choice label="Strength" value={String(deflicker.strength)} options={[['3', 'Light'], ['5', 'Recommended'], ['9', 'Strong']]} set={(v) => set({ deflicker: { ...deflicker, strength: +v } })} />
      </>)}
      {section('Frame interpolation', !!interpolate, () => set({ interpolate: interpolate ? undefined : { fps: 4 * fps } }), interpolate && <>
        <Slider label="Frame multiplier" value={Math.round(interpolate.fps / fps)} min={2} max={8} step={1} base={4} set={(m) => set({ interpolate: { fps: m * fps } })} />
        <p className="hint">Makes slowed-down video smooth. It takes a while to process.</p>
      </>)}
      {section('Motion blur', !!blur, () => set({ blur: blur ? undefined : { amount: 50, blend: 0, direction: 'both' } }), blur && <>
        <Slider label="Blur" value={blur.amount} min={0} max={100} step={1} base={50} set={(amount) => set({ blur: { ...blur, amount } })} />
        <Slider label="Blend" value={blur.blend} min={0} max={100} step={1} base={0} set={(blend) => set({ blur: { ...blur, blend } })} />
        <Choice label="Direction" value={blur.direction} options={[['both', 'Both'], ['forward', 'Forward'], ['backward', 'Backward']]} set={(direction) => set({ blur: { ...blur, direction: direction as 'both' } })} />
      </>)}
    </>
  )
}
