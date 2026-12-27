// The Color tab: Primary, Local and Look. Every control feeds src/grade.ts, so preview and export show the same.
import { useEffect, useRef, useState } from 'react'
import { Columns2, Eye, EyeOff, Pipette, Plus, RotateCcw, SlidersHorizontal, Target, Trash2, Activity } from 'lucide-react'
import { Section, Slider } from './Controls'
import { Curve, useDrag, type Point } from './Graphs'
import MaskPanel from './MaskPanel'
import { BANDS, CREATIVE, matchOf, toHsl, type Colour, type Local } from './grade'
import { LOOKS } from './look'
import { INPUT_LUTS } from './cubes'

type Props = {
  colour: Colour; setColour(c: Colour, key: string): void; picture: string; clear(): void
  section(name: string): { on: boolean; toggle(): void }
  maskId: string; aspect: number; maskEdit: { id: string; node: number; local?: number } | null; setMaskEdit(v: { id: string; node: number; local?: number } | null): void
}

type Bar = [label: string, key: string, min: number, max: number, base: number, more?: { step?: number; show?: number; add?: number; unit?: string; tone?: string; digits?: number }]
const BASIC: Bar[] = [
  ['Exposure', 'exposure', -2, 2, 0, { digits: 2 }], ['Brightness', 'brightness', -0.5, 0.5, 0, { digits: 2 }], ['Contrast', 'contrast', 0, 2, 1, { step: 0.001, digits: 3 }],
  ['Pivot', 'pivot', 0, 1, 0.435, { step: 0.001, digits: 3 }], ['Lum Mix', 'lumMix', 0, 100, 100, { step: 1, digits: 2 }],
  ['White Balance', 'temperature', -1, 1, 0, { show: 4500, add: 6500, unit: 'K', digits: 0, tone: 'warmth' }], ['Tint', 'tint', -1, 1, 0, { show: 100, digits: 0, tone: 'tint' }],
  ['Saturation', 'saturation', 0, 2, 1, { digits: 2, tone: 'sat' }], ['Highlights', 'highlights', -1, 1, 0, { digits: 2 }], ['Shadows', 'shadows', -1, 1, 0, { digits: 2 }],
  ['Clarity', 'clarity', -1, 1, 0, { digits: 2 }], ['Fade', 'fade', 0, 1, 0, { step: 0.001, digits: 3 }],
]
const ADVANCED: Bar[] = [
  ['Adjustment blend', 'adjBlend', 0, 1, 1, { digits: 2 }], ['Subtractive Sat', 'subSat', 0, 2, 1, { digits: 2, tone: 'sat' }], ['Richness', 'richness', -1, 1, 0, { digits: 2, tone: 'sat' }],
  ['Skin Bias', 'skinBias', -1, 1, 0, { digits: 2 }], ['Bleach Bypass', 'bleach', 0, 1, 0, { digits: 2 }], ['Fade Rolloff', 'rolloff', 0, 1, 0.5, { digits: 2 }],
]
const WHEELS = ['lift', 'gamma', 'gain', 'offset'] as const
const CURVES = ['RGB', 'Red', 'Green', 'Blue', 'Luminance', 'Hue vs Hue', 'Hue vs Sat', 'Hue vs Lum']
const FIVE = [0, 0.25, 0.5, 0.75, 1]
const round = (v: number) => Math.round(v * 1000) / 1000
const num = (c: Colour, k: string, or = 0) => (typeof c[k] === 'number' ? (c[k] as number) : or)
const without = (c: Colour, test: (k: string) => boolean) => Object.fromEntries(Object.entries(c).filter(([k]) => !test(k))) as Colour

// Where a wheel's puck is: the angle is the hue, the distance from the middle the strength.
const channel = (hue: number, k: number) => { const x = (k + hue / 60) % 6; return Math.round(255 * (1 - Math.max(0, Math.min(x, 4 - x, 1)))) }
const hueHex = (hue: number) => '#' + [5, 3, 1].map((k) => channel(hue, k).toString(16).padStart(2, '0')).join('')

function Box({ label, value, show, set }: { label: string; value: number; show(v: number): string; set(text: number): void }) {
  const [typed, setTyped] = useState<string | null>(null)
  return <input type="text" inputMode="decimal" aria-label={label} value={typed ?? show(value)} onFocus={(e) => e.target.select()} onChange={(e) => setTyped(e.target.value)}
    onBlur={() => { if (typed !== null && Number.isFinite(+typed) && typed.trim()) set(+typed); setTyped(null) }}
    onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setTyped(null) }} />
}

function Wheel({ name, k, c, change }: { name: string; k: (typeof WHEELS)[number]; c: Colour; change(part: Colour): void }) {
  const { box, drag } = useDrag()
  const hex = String(c[`${k}`] ?? '#808080')
  const level = num(c, `${k}Level`)
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const angle = Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b)
  const master = num(c, `${k}Y`)
  // Gain reads 1.00 when untouched and offset 25.0, as colour tools show them.
  const [base, scale, digits] = k === 'gain' ? [1, 1, 2] : k === 'offset' ? [25, 100, 1] : [0, 1, 2]
  const rows = k === 'offset' ? ['R', 'G', 'B'] : ['Y', 'R', 'G', 'B']
  const reset = () => change(Object.fromEntries(['', 'Level', 'Y', 'R', 'G', 'B'].map((s) => [`${k}${s}`, undefined])) as Colour)
  return (
    <div className="wheel">
      <header><b>{name}</b><button aria-label={`Reset ${name}`} title={`Reset ${name}`} disabled={!level && !master && !['R', 'G', 'B'].some((s) => num(c, k + s))} onClick={reset}><RotateCcw /></button></header>
      <div className="ring" style={{ '--turn': `${180 + master * 360}deg` } as React.CSSProperties}>
        <div className="disc">
          <svg ref={box} viewBox="0 0 2 2" role="slider" aria-label={`${name} colour wheel`} aria-valuenow={level} onDoubleClick={() => change({ [k]: undefined, [`${k}Level`]: undefined })} onPointerDown={(e) => drag(e, (x, y) => {
            const [dx, dy] = [x * 2 - 1, y * 2 - 1]
            change({ [k]: hueHex(((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360), [`${k}Level`]: round(Math.min(1, Math.hypot(dx, dy)) * 0.5) })
          })} />
          <i style={{ left: `${50 + Math.cos(angle) * Math.min(1, level * 2) * 46}%`, top: `${50 - (level ? Math.sin(angle) : 0) * Math.min(1, level * 2) * 46}%` }} />
        </div>
      </div>
      <div className={`values n${rows.length}`}>
        {rows.map((s) => <span key={s} className={s}><Box label={`${name} ${s}`} value={num(c, k + s)} show={(v) => (base + v * scale).toFixed(digits)} set={(v) => change({ [k + s]: round((v - base) / scale) })} /></span>)}
      </div>
      <input className="jog" type="range" aria-label={`${name} master`} min={-0.5} max={0.5} step={0.005} value={master} onChange={(e) => change({ [`${k}Y`]: +e.target.value })} onDoubleClick={() => change({ [`${k}Y`]: undefined })} />
    </div>
  )
}

function Mixer({ c, change }: { c: Colour; change(part: Colour): void }) {
  const [part, setPart] = useState('All')
  const [target, setTarget] = useState('')
  const host = useRef<HTMLDivElement>(null)
  const parts = part === 'All' ? ['Hue', 'Saturation', 'Luminance'] : [part]
  const Picker = (window as { EyeDropper?: new () => { open(): Promise<{ sRGBHex: string }> } }).EyeDropper
  // Click a colour on the picture and its band's slider is brought up.
  const pick = (channel: string) => void new Picker!().open().then(({ sRGBHex }) => {
    const [h] = toHsl(...([1, 3, 5].map((i) => parseInt(sRGBHex.slice(i, i + 2), 16) / 255) as [number, number, number]))
    const [band] = [...BANDS].sort((a, b) => Math.abs(((h - a[1] + 540) % 360) - 180) - Math.abs(((h - b[1] + 540) % 360) - 180)).reverse()
    setPart('All'); setTarget(`${channel}.${band}`)
    requestAnimationFrame(() => host.current?.querySelector<HTMLInputElement>(`[data-band="${channel}.${band}"] input[type=range]`)?.focus())
  }, () => {})
  return (
    <div ref={host}>
      <div className="underline-tabs">{['Hue', 'Saturation', 'Luminance', 'All'].map((p) => <button key={p} aria-pressed={part === p} onClick={() => setPart(p)}>{p}</button>)}</div>
      {Picker && <><small>Targeted adjustment channel</small><div className="targets">{['Hue', 'Saturation', 'Luminance'].map((p) => <button key={p} aria-pressed={target.startsWith(p)} onClick={() => pick(p)}><Target />{p}</button>)}</div></>}
      {parts.map((p) => (
        <div key={p}>
          <header className="band-head"><b>{p}</b><button aria-label={`Reset ${p}`} onClick={() => change(Object.fromEntries(BANDS.map(([b]) => [`mix.${p}.${b}`, undefined])) as Colour)}><RotateCcw /></button></header>
          {BANDS.map(([b, hue]) => (
            <div key={b} data-band={`${p}.${b}`} className="mix-band" style={{ '--band': `hsl(${hue} 60% 55%)`, '--from': p === 'Hue' ? `hsl(${hue - 35} 60% 50%)` : p === 'Saturation' ? '#888' : '#111', '--to': p === 'Hue' ? `hsl(${hue + 35} 60% 50%)` : p === 'Saturation' ? `hsl(${hue} 80% 55%)` : '#eee' } as React.CSSProperties}>
              <Slider label={b} value={num(c, `mix.${p}.${b}`)} min={-100} max={100} step={1} base={0} digits={0} set={(v) => change({ [`mix.${p}.${b}`]: v })} />
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

// How much of the picture sits at each brightness, drawn behind the curve and in the scopes.
function useHistogram(picture: string) {
  const [path, setPath] = useState('')
  useEffect(() => {
    if (!picture) return
    const img = new Image()
    img.onload = () => {
      const g = Object.assign(document.createElement('canvas'), { width: 96, height: 54 }).getContext('2d')!
      g.drawImage(img, 0, 0, 96, 54)
      const px = g.getImageData(0, 0, 96, 54).data
      const bins = new Array<number>(32).fill(0)
      for (let i = 0; i < px.length; i += 4) bins[Math.floor((0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 8)]++
      const top = Math.max(...bins)
      setPath(`M0 100 ${bins.map((n, i) => `L${(i / 31) * 100} ${100 - Math.sqrt(n / top) * 90}`).join(' ')} L100 100Z`)
    }
    img.src = picture
  }, [picture])
  return path
}

function Curves({ c, change, histogram }: { c: Colour; change(part: Colour): void; histogram: string }) {
  const [pick, setPick] = useState('RGB')
  const hue = pick.startsWith('Hue')
  const stored = c[`curve.${pick}`]
  // RGB is five fixed points; the others take as many as are put on them.
  const points: Point[] = pick === 'RGB' ? FIVE.map((x, i) => [x, x + num(c, `c${i}`)]) : typeof stored === 'string' ? JSON.parse(stored) : hue ? [[0, 0.5], [1, 0.5]] : [[0, 0], [1, 1]]
  const set = (p: Point[]) => {
    if (pick !== 'RGB') return change({ [`curve.${pick}`]: JSON.stringify(p) })
    if (p.length === 5) change(Object.fromEntries(p.map(([, y], i) => [`c${i}`, round(Math.max(-0.3, Math.min(0.3, y - FIVE[i])))])) as Colour)
  }
  return (
    <div className="curves">
      <div>{CURVES.map((n) => <button key={n} aria-pressed={pick === n} onClick={() => setPick(n)}>{n}</button>)}</div>
      <div><b>{pick}</b><Curve back={histogram} label={`${pick} curve`} hue={hue} points={points} set={set} /></div>
    </div>
  )
}

// Everything that can be set on one grade: the whole picture, or one local adjustment.
function Grade({ c, change, clear, section, histogram }: { c: Colour; change(part: Colour): void; clear(test: (k: string) => boolean): void; section: Props['section']; histogram: string }) {
  const bar = ([label, key, min, max, base, more = {}]: Bar) =>
    <Slider key={key} label={label} value={num(c, key, base)} min={min} max={max} base={base} {...more} set={(v) => change({ [key]: v })} />
  const basicKeys = [...BASIC, ...ADVANCED].map((b) => b[1])
  return (
    <>
      <Section title="Basic Settings" open {...section('basic')} reset={() => clear((k) => basicKeys.includes(k) || k.startsWith('split'))}>
        {BASIC.map(bar)}
        <details className="advanced"><summary>Advanced</summary>
          {ADVANCED.map(bar)}
          <details className="advanced split">
            <summary><input type="checkbox" aria-label="Split tone on" checked={!!c.split} onClick={(e) => e.stopPropagation()} onChange={(e) => change({ split: e.target.checked ? 1 : undefined })} />Split Tone</summary>
            {([['Shadows colour', 'splitShadow', '#2a6a8a'], ['Highlights colour', 'splitHighlight', '#d99a5b']] as const).map(([label, key, start]) =>
              <label key={key} className="slide pick"><span>{label}</span><input type="color" aria-label={label} value={String(c[key] ?? start)} onChange={(e) => change({ split: 1, [key]: e.target.value })} /></label>)}
            <Slider label="Amount" value={num(c, 'splitAmount', 0.3)} min={0} max={1} base={0.3} digits={2} set={(v) => change({ split: 1, splitAmount: v })} />
            <Slider label="Balance" value={num(c, 'splitBalance')} min={-1} max={1} base={0} digits={2} set={(v) => change({ split: 1, splitBalance: v })} />
          </details>
        </details>
      </Section>
      <Section title="Color Wheels" {...section('wheels')} reset={() => clear((k) => /^(lift|gamma|gain|offset)/.test(k))}>
        <div className="wheels">{WHEELS.map((k) => <Wheel key={k} name={k[0].toUpperCase() + k.slice(1)} k={k} c={c} change={change} />)}</div>
      </Section>
      <Section title="Color Mixer" {...section('mixer')} reset={() => clear((k) => k.startsWith('mix.'))}><Mixer c={c} change={change} /></Section>
      <Section title="Color Curves" {...section('curves')} reset={() => clear((k) => /^c\d$|^curve\./.test(k))}><Curves c={c} change={change} histogram={histogram} /></Section>
    </>
  )
}

export default function ColorPanel({ colour, setColour, picture, clear, section, maskId, aspect, maskEdit, setMaskEdit }: Props) {
  const [part, setPart] = useState<'Primary' | 'Local' | 'Look'>('Primary')
  const [local, setLocal] = useState(0) // 0 is Global
  const [scopes, setScopes] = useState(false)
  const histogram = useHistogram(picture)
  const locals = colour.locals ?? []
  const at = local > 0 ? locals[local - 1] : undefined

  // An undefined value takes the setting away.
  const merge = (c: Colour, p: Colour) => Object.fromEntries(Object.entries({ ...c, ...p }).filter(([, v]) => v !== undefined)) as Colour
  const change = (p: Colour) => setColour(merge(colour, p), Object.keys(p).join())
  const setLocals = (list: Local[], key: string) => setColour(merge(colour, { locals: list.length ? list : undefined }), key)
  const setAt = (p: Partial<Local>, key: string) => setLocals(locals.map((l, i) => (i === local - 1 ? { ...l, ...p } : l)), `local${local}-${key}`)

  const select = (label: string, key: string, options: string[]) => (
    <label className="slide pick"><span>{label}</span>
      <select aria-label={label} value={String(colour[key] ?? options[0])} onChange={(e) => change({ [key]: e.target.value === options[0] ? undefined : e.target.value })}>{options.map((o) => <option key={o}>{o}</option>)}</select>
      <button aria-label={`Reset ${label}`} disabled={!colour[key]} onClick={() => change({ [key]: undefined })}><RotateCcw /></button>
    </label>
  )
  const addReference = (file: File) => {
    const url = URL.createObjectURL(file)
    const read = (src: string) => new Promise<Uint8ClampedArray>((resolve, reject) => {
      const img = new Image()
      img.onload = () => {
        const g = Object.assign(document.createElement('canvas'), { width: 64, height: 36 }).getContext('2d')!
        g.drawImage(img, 0, 0, 64, 36)
        resolve(g.getImageData(0, 0, 64, 36).data)
      }
      img.onerror = reject
      img.src = src
    })
    void Promise.all([read(picture), read(url)]).then(([from, to]) => change({ match: JSON.stringify(matchOf(from, to).map(round)) }), () => {}).finally(() => URL.revokeObjectURL(url))
  }

  return (
    <div className="color-panel">
      <div className="color-head">
        <button title="Full colour workspace (soon)">Open Color Mode</button><span />
        <button aria-label="Show the scopes" title="Scopes" aria-pressed={scopes} onClick={() => setScopes(!scopes)}><SlidersHorizontal /></button>
        <button aria-label="Compare before and after" title="Hold to see the picture without colour" onPointerDown={() => section('colour-all').toggle()} onPointerUp={() => section('colour-all').toggle()}><Columns2 /></button>
        <select aria-label="Color menu" value="" onChange={(e) => e.target.value && clear()}><option value="">⋯</option><option value="reset">Reset all color</option></select>
      </div>
      <div className="inspect-tabs" role="tablist">{(['Primary', 'Local', 'Look'] as const).map((n) => <button key={n} role="tab" aria-selected={part === n} onClick={() => setPart(n)}>{n}{n === 'Local' && locals.length > 0 && <sup>{locals.length}</sup>}</button>)}</div>

      {part === 'Primary' && <>
        {select('Input Color Space', 'space', ['Auto', 'Rec.709', 'sRGB', 'Log'])}
        {select('Input LUT', 'inputLut', ['None', ...INPUT_LUTS])}
        <Grade c={colour} change={change} clear={(test) => setColour(without(colour, test), 'reset')} section={section} histogram={histogram} />
      </>}

      {part === 'Local' && <>
        <div className="locals">
          <button aria-pressed={!at} onClick={() => setLocal(0)}>Global</button>
          {locals.map((_, i) => <button key={i} aria-pressed={local === i + 1} onClick={() => setLocal(i + 1)}>Local {i + 1}</button>)}
          <button aria-label="Add local adjustment" disabled={locals.length >= 3} title={locals.length >= 3 ? 'Three at most' : 'Add a local adjustment'} onClick={() => { setLocals([...locals, { colour: {} }], 'local-add'); setLocal(locals.length + 1) }}><Plus /></button>
          <span />
          {at && <>
            <button aria-label="Show this adjustment" onClick={() => setAt({ hidden: !at.hidden }, 'hide')}>{at.hidden ? <EyeOff /> : <Eye />}</button>
            <button aria-label="Delete this adjustment" onClick={() => { setLocals(locals.filter((_, i) => i !== local - 1), 'local-delete'); setLocal(0); setMaskEdit(null) }}><Trash2 /></button>
          </>}
        </div>
        {!at ? <p className="hint">Press + to grade only a part of the picture: inside a mask, or one colour.</p> : <>
          <Section title="Cutout" open {...section('local-cutout')}>
            <label className="check" title="Needs a matte of the subject; use Video, Auto cutout on a copy of the clip"><input type="checkbox" disabled />Auto Cutout <em className="soon">soon</em></label>
            <label className="check"><input type="checkbox" checked={!!at.key} onChange={(e) => setAt({ key: e.target.checked }, 'key')} />Chroma Key</label>
            {at.key && <label className="slide pick"><span>Only this colour</span><input type="color" aria-label="Only this colour" value={at.keyColor ?? '#00ff00'} onChange={(e) => setAt({ keyColor: e.target.value }, 'keycolor')} /></label>}
          </Section>
          <MaskPanel key={`${maskId}-${local}`} id={maskId} mask={at.mask} aspect={aspect} {...section('local-mask')} set={(mask) => setAt({ mask }, mask ? `mask-${mask.shape}` : 'mask-off')}
            edit={maskEdit?.local === local - 1 ? maskEdit : null} setEdit={(v) => setMaskEdit(v && { ...v, local: local - 1 })} />
          <Grade key={local} c={at.colour} change={(p) => setAt({ colour: merge(at.colour, p) }, Object.keys(p).join())} clear={(test) => setAt({ colour: without(at.colour, test) }, 'reset')} section={section} histogram={histogram} />
        </>}
      </>}

      {part === 'Look' && <>
        <Section title="Creative Look" open {...section('creative')} reset={() => setColour(without(colour, (k) => ['lut', 'look', 'blend', 'lookContrast', 'lookSat'].includes(k)), 'reset')}>
          {select('Creative LUT', 'lut', ['None', ...Object.keys(CREATIVE)])}
          {select('Preset', 'look', ['Custom', ...Object.keys(LOOKS)])}
          <Slider label="Blend amount" value={num(colour, 'blend', 1)} min={0} max={1} base={1} digits={2} set={(v) => change({ blend: v })} />
          <details className="advanced"><summary>Advanced</summary>
            <Slider label="Look contrast" value={num(colour, 'lookContrast', 1)} min={0.5} max={1.5} base={1} digits={2} set={(v) => change({ lookContrast: v })} />
            <Slider label="Look saturation" value={num(colour, 'lookSat', 1)} min={0} max={2} base={1} digits={2} set={(v) => change({ lookSat: v })} />
          </details>
        </Section>
        <Section title="Color Match" open {...section('match')} reset={() => change({ match: undefined })}>
          <p className="hint">Recreate a reference look as a new, editable grade level.</p>
          <div className="adds"><label className="button">Add reference<input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f && picture) addReference(f); e.target.value = '' }} /></label>{!!colour.match && <button onClick={() => change({ match: undefined })}>Remove match</button>}</div>
        </Section>
        <Section title="Film Effects" {...section('film')} reset={() => setColour(without(colour, (k) => ['grain', 'halation', 'vignette'].includes(k)), 'reset')}>
          {(['grain', 'halation', 'vignette'] as const).map((k) => <Slider key={k} label={k[0].toUpperCase() + k.slice(1)} value={num(colour, k)} min={0} max={100} step={1} base={0} digits={0} set={(v) => change({ [k]: v })} />)}
        </Section>
      </>}

      <footer className="scopes">
        <button aria-expanded={scopes} onClick={() => setScopes(!scopes)}><Activity /> Scopes<span>Viewer · Rec.709 2.4</span></button>
        {scopes && <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Brightness histogram of the source"><path d={histogram} /></svg>}
      </footer>
    </div>
  )
}
