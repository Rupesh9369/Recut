import { TrackSection, type Follow } from './VideoExtras'
import type { Bag } from './audio'
import { AUDIO_EFFECTS } from './fx'
import { captionLookOf } from './captionDraw'
import { CAPTION_LOOKS } from './occ/captionLooks'
import { ANIMS, POSTER_LOOKS, type PosterLook } from './posterDraw'
import { length } from './timeline'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical,
  Bold, CaseUpper, Italic, RotateCcw, TextAlignCenter, TextAlignEnd, TextAlignStart, Underline,
} from 'lucide-react'
import type { Clip, Graphic } from './timeline'
import MediaInspector from './MediaInspector'
import { TEMPLATES, TemplateFields } from './Templates'
import type { MaskEdit } from './MaskPanel'
import type { Busy } from './process'
import { setCaptionLook, captionKeys, wordStyle, captions, type CaptionText, frameSize, graphicName, type Project , type Asset } from './project'
import type { WordRef } from './TimelineView'
import { drag } from './drag'
import { centre, drawGraphic, FONTS, moveBy, textLook } from './graphics'

type Props = { follow: Follow; t: number; seek(t: number): void; ramp?(clipId: string, segments: [number, number][] | null): void;
  pickedWords: Set<string>; project: Project; selected: Set<string>; word: WordRef | null; tweak(key: string, p: Project): void; autoCutout(clipId: string): void; maskEdit: MaskEdit; setMaskEdit(v: MaskEdit): void; busy: Busy; tab: { name: string; n: number }; crop(): void }

// A value you drag sideways or up and down, roll the wheel over, or click and type.
function Num({ label, value, set, step = 1, unit }: { label: string; value: number; set(v: number): void; step?: number; unit?: string }) {
  const shown = Math.round(value * 10) / 10
  const [typing, setTyping] = useState(false)
  const box = useRef<HTMLButtonElement>(null)
  const now = useRef({ shown, set })
  now.current = { shown, set }
  const change = (v: number) => now.current.set(Math.round(v * 10) / 10)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const wheel = (e: WheelEvent) => { e.preventDefault(); change(now.current.shown + (e.deltaY < 0 ? step : -step) * (e.shiftKey ? 10 : 1)) }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [typing])
  const press = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    e.preventDefault()
    const [x0, y0, from] = [e.clientX, e.clientY, shown]
    let moved = false
    drag(
      (m) => {
        const by = m.clientX - x0 - (m.clientY - y0)
        if (!moved && Math.abs(by) < 3) return
        moved = true
        change(from + by * step)
      },
      () => !moved && setTyping(true),
    )
  }
  const take = (text: string) => { setTyping(false); if (text.trim() && Number.isFinite(+text) && +text !== shown) set(+text) }
  return (
    <div className="field">
      <span>{label}</span>
      {typing ? (
        <input autoFocus aria-label={label} defaultValue={shown} onFocus={(e) => e.target.select()} onBlur={(e) => take(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setTyping(false) }} />
      ) : (
        <button ref={box} className="scrub" aria-label={`${label} ${shown}`} title="Drag or scroll to change, click to type" onPointerDown={press}
          onKeyDown={(e) => {
            if (e.key === 'Enter') setTyping(true)
            else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') change(shown + (e.key === 'ArrowUp' ? step : -step))
            else return
            e.preventDefault()
            e.stopPropagation()
          }}>{shown}</button>
      )}
      <small>{unit}</small>
    </div>
  )
}

const Section = ({ title, reset, children }: { title: string; reset?(): void; children: ReactNode }) => (
  <details open>
    <summary>{title}{reset && <button title={`Reset ${title}`} onClick={(e) => { e.preventDefault(); reset() }}><RotateCcw /></button>}</summary>
    {children}
  </details>
)

// A checkbox that switches a colour on, with its picker.
const Paint = ({ label, value, fallback, set }: { label: string; value: string | null | undefined; fallback: string; set(v: string | null): void }) => (
  <label className="field">
    <span><input type="checkbox" checked={!!value} onChange={(e) => set(e.target.checked ? fallback : null)} /> {label}</span>
    <input type="color" aria-label={`${label} colour`} disabled={!value} value={value || fallback} onChange={(e) => set(e.target.value)} />
  </label>
)


// Each font is listed in its own face.
function FontSelect({ value, set }: { value: string; set(font: string): void }) {
  return (
    <select className="fonts" aria-label="Font" value={value} onChange={(e) => set(e.target.value)}>
      {[...new Set([value, ...FONTS])].map((f) => <option key={f} style={{ fontFamily: `'${f}'` }}>{f}</option>)}
    </select>
  )
}

export default function Properties({ project, selected, word, tweak, autoCutout, maskEdit, setMaskEdit, busy, tab, crop, pickedWords, t, seek, ramp, follow }: Props) {
  const [W, H] = frameSize(project)
  const chosen = project.clips.filter((c) => selected.has(c.id))
  const kind = (c: Clip) => project.tracks.find((t) => t.id === c.track)?.kind
  const visual = chosen.find((c) => kind(c) === 'video')
  const sound = chosen.find((c) => kind(c) === 'audio')
  const asset = project.assets.find((a) => a.id === (visual ?? sound)?.assetId)
  const patch = (clip: Clip, key: string, change: Partial<Clip>) =>
    tweak(`${clip.id}-${key}`, { ...project, clips: project.clips.map((c) => (c.id === clip.id ? { ...c, ...change } : c)) })

  const graphic = () => {
    const c = visual!
    const g = c.graphic!
    // A font or colour picked while a caption style is on is kept over the style's own.
    const set = (change: Partial<Graphic>) => patch(c, Object.keys(change).join(), { graphic: { ...g, ...change, ...(g.look && (change.font || change.color) && { tuned: { ...g.tuned, ...(change.font && { font: change.font }), ...(change.color && { color: change.color }) } }) } })
    const look = textLook(g, W, H)
    const short = Math.min(W, H)
    const [x, y] = centre(g)
    const place = (nx: number, ny: number) => patch(c, 'place', { graphic: moveBy(g, nx - x, ny - y) })
    const half = () => {
      const s = drawGraphic(document.createElement('canvas').getContext('2d')!, g, W, H)
      return [(s.w * (g.scale ?? 1)) / 2 / W, (s.h * (g.scale ?? 1)) / 2 / H]
    }
    const toggle = (on: boolean, title: string, icon: ReactNode, run: () => void) => <button title={title} aria-pressed={on} onClick={run}>{icon}</button>
    return (
      <>
        {g.type === 'text' && (
          <Section title="Text">
            <label>Caption style
              <select value={g.look ?? ''} onChange={(e) => set({ look: e.target.value || undefined, tuned: undefined })}>
                <option value="">Plain text</option>
                {[...new Set(POSTER_LOOKS.map((l) => l.category))].map((cat) => <optgroup key={cat} label={cat}>{POSTER_LOOKS.filter((l) => l.category === cat).map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</optgroup>)}
                <optgroup label="Classic">{CAPTION_LOOKS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</optgroup>
              </select>
            </label>
            <FontSelect value={look.family} set={(font) => set({ font })} />
            <div className="buttons">
              {toggle(look.weight === 700, 'Bold', <Bold />, () => set({ bold: look.weight !== 700 }))}
              {toggle(!!g.italic, 'Italic', <Italic />, () => set({ italic: !g.italic }))}
              {toggle(!!g.underline, 'Underline', <Underline />, () => set({ underline: !g.underline }))}
              {toggle(!!g.caps, 'All capitals', <CaseUpper />, () => set({ caps: !g.caps }))}
              {toggle(look.align === 'left', 'Align text left', <TextAlignStart />, () => set({ align: 'left' }))}
              {toggle(look.align === 'center', 'Centre text', <TextAlignCenter />, () => set({ align: 'center' }))}
              {toggle(look.align === 'right', 'Align text right', <TextAlignEnd />, () => set({ align: 'right' }))}
            </div>
            <Num label="Font size" value={look.px} set={(v) => set({ size: Math.max(4, v) / short })} />
            <Num label="Spacing" value={(g.tracking ?? 0) * 100} set={(v) => set({ tracking: v / 100 })} unit="%" />
            <Num label="Line height" value={(g.leading ?? 1.2) * 100} set={(v) => set({ leading: Math.max(50, v) / 100 })} unit="%" />
          </Section>
        )}
        {g.type === 'template' && (() => {
          const template = TEMPLATES.find((x) => x.id === g.template!.id)
          return template && (
            <Section title="Template" reset={() => set({ template: { id: template.id, props: {} } })}>
              <TemplateFields template={template} props={g.template!.props} set={(k, v) => patch(c, `template-${k}`, { graphic: { ...g, template: { id: template.id, props: { ...g.template!.props, [k]: v } } } })} />
            </Section>
          )
        })()}
        {g.type !== 'template' && <Section title="Appearance">
          <label className="field"><span>Fill</span><input type="color" aria-label="Fill colour" value={g.color} onChange={(e) => set({ color: e.target.value })} /></label>
          {g.type === 'text' && (
            <>
              <Paint label="Stroke" value={look.stroke?.color} fallback="#000000" set={(v) => set({ stroke: v ? { color: v, width: look.stroke ? look.stroke.width : 0.07 } : null })} />
              {look.stroke && <Num label="Stroke width" value={look.stroke.width * look.px} set={(v) => set({ stroke: { color: look.stroke!.color, width: Math.max(0, v) / look.px } })} unit="px" />}
              <Paint label="Background" value={g.background} fallback="#000000" set={(v) => set({ background: v })} />
              <Paint label="Shadow" value={g.shadow} fallback="#000000" set={(v) => set({ shadow: v })} />
            </>
          )}
          {g.type === 'path' && <Num label="Line width" value={g.size * short} set={(v) => set({ size: Math.max(1, v) / short })} unit="px" />}
        </Section>}
        <Section title="Align and transform" reset={() => patch(c, 'reset', { graphic: { ...moveBy(g, 0.5 - x, 0.5 - y), scale: 1, rotation: 0, opacity: 1 } })}>
          <div className="buttons">
            {toggle(false, 'Align to left edge', <AlignStartVertical />, () => place(half()[0], y))}
            {toggle(false, 'Centre across', <AlignCenterVertical />, () => place(0.5, y))}
            {toggle(false, 'Align to right edge', <AlignEndVertical />, () => place(1 - half()[0], y))}
            {toggle(false, 'Align to top', <AlignStartHorizontal />, () => place(x, half()[1]))}
            {toggle(false, 'Centre down', <AlignCenterHorizontal />, () => place(x, 0.5))}
            {toggle(false, 'Align to bottom', <AlignEndHorizontal />, () => place(x, 1 - half()[1]))}
          </div>
          <Num label="Position X" value={x * W} set={(v) => place(v / W, y)} />
          <Num label="Position Y" value={y * H} set={(v) => place(x, v / H)} />
          <Num label="Scale" value={(g.scale ?? 1) * 100} set={(v) => set({ scale: Math.max(1, v) / 100 })} unit="%" />
          <Num label="Rotation" value={g.rotation ?? 0} set={(v) => set({ rotation: v })} unit="°" />
          <Num label="Opacity" value={(g.opacity ?? 1) * 100} set={(v) => set({ opacity: Math.max(0, Math.min(100, v)) / 100 })} unit="%" />
        </Section>
      </>
    )
  }

  // A change is for the chosen caption; the button gives it to all of them.
  if (!chosen.length) {
    const all = captions(project, true)
    // Several captions picked on the timeline are changed together; one clicked caption is changed alone.
    const keys = pickedWords.size ? pickedWords : new Set(word ? captionKeys(project, `${word.asset}:${word.index}`) : [])
    const found = all.find((c) => keys.has(`${c.asset}:${c.index}`))
    if (!found) return null
    const style = wordStyle(project, found)
    const look = captionLookOf(style.look)
    const poster = look && 'accent' in look ? (look as PosterLook) : undefined
    const restyleWords = (change: (s: CaptionText | undefined, key: string) => CaptionText | undefined) =>
      Object.fromEntries(Object.entries(project.words).map(([id, list]) => [id, list.map((w, i) => ({ ...w, style: change(w.style, `${id}:${i}`) }))]))
    const set = (change: CaptionText) => tweak(`caption-${found.asset}-${found.index}-${keys.size}-${Object.keys(change).join()}`, { ...project, words: restyleWords((s, key) => (keys.has(key) ? { ...s, ...change } : s)) })
    const mine = found.style ?? {}
    const all_ = () => tweak('caption-all', {
      ...project, captionText: { ...project.captionText, ...mine },
      words: restyleWords((s) => s && Object.fromEntries(Object.entries(s).filter(([k]) => !(k in mine)))),
    })
    const colour = (label: string, value: string, k: 'color' | 'accentColor' | 'outline') =>
      <label>{label}<input type="color" value={value.slice(0, 7)} onChange={(e) => set({ [k]: e.target.value })} /></label>
    return (
      <>
        <h4>{keys.size > 1 ? `${keys.size} captions` : `Caption, layer ${found.row + 1}`}</h4>
        <Section title="Style" reset={() => tweak('caption-reset', { ...project, words: restyleWords((s, key) => (keys.has(key) ? undefined : s)) })}>
          <label>Caption style
            <select value={style.look ?? ''} onChange={(e) => tweak(`caption-look-${e.target.value}`, setCaptionLook(project, e.target.value || undefined, keys))}>
              <option value="">Plain words</option>
              {[...new Set(POSTER_LOOKS.map((l) => l.category))].map((c) => <optgroup key={c} label={c}>{POSTER_LOOKS.filter((l) => l.category === c).map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</optgroup>)}
              <optgroup label="Classic">{CAPTION_LOOKS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</optgroup>
            </select>
          </label>
          {poster && <label>Animation
            <select value={style.anim ?? poster.anim} onChange={(e) => set({ anim: e.target.value })}>{ANIMS.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select>
          </label>}
          {poster && <div className="comes-from" role="group" aria-label="Words come in from">
            <span>Comes from</span>
            {([['slide-left', 'Left'], ['slide-right', 'Right'], ['drop', 'Top'], ['rise', 'Bottom']] as const).map(([v, name]) => <button key={v} aria-pressed={(style.anim ?? poster.anim) === v} onClick={() => set({ anim: v })}>{name}</button>)}
          </div>}
        </Section>
        <Section title="Text">
          <label>Font<FontSelect value={style.font ?? look?.fontFamily ?? 'Nirmala UI'} set={(font) => set({ font })} /></label>
          {poster && poster.pick !== 'none' && <label>Second font<FontSelect value={style.accentFont ?? poster.accent.family} set={(accentFont) => set({ accentFont })} /></label>}
          {colour('Colour', style.color ?? look?.color ?? '#ffffff', 'color')}
          {poster && poster.pick !== 'none' && colour('Second colour', style.accentColor ?? poster.accent.color ?? style.color ?? poster.color, 'accentColor')}
          {colour('Outline colour', style.outline ?? '#000000', 'outline')}
          {poster?.labels !== undefined && <label title="Top left, beside the second line, top right. Leave a place empty to hide it.">Small labels<input value={style.labels ?? poster.labels} onChange={(e) => set({ labels: e.target.value })} /></label>}
          <Num label="Outline width" value={style.width ?? look?.strokeWidth ?? 6} set={(v) => set({ width: Math.max(0, Math.min(40, v)) })} />
          <Num label="Font size" value={style.size * Math.min(W, H)} set={(v) => set({ size: Math.max(8, Math.min(600, v)) / Math.min(W, H) })} />
          <Num label="Position X" value={style.x * W} set={(v) => set({ x: v / W })} />
          <Num label="Position Y" value={style.y * H} set={(v) => set({ y: v / H })} />
        </Section>
        <button className="apply-all" disabled={!Object.keys(mine).length} onClick={all_} title="Give these changes to every caption on every layer">Apply to all captions</button>
      </>
    )
  }

  if (!visual && sound?.graphic?.type === 'adjust') {
    const names = sound.fx?.sound?.split(',') ?? []
    return (
      <>
        <h4>Audio adjustment layer</h4>
        <p className="hint">{names.length ? 'Heard on all sound while this layer lasts.' : 'Drag an audio effect onto this layer.'}</p>
        {names.map((n) => <button key={n} title="Remove this effect" onClick={() => tweak('sound-layer', { ...project, clips: project.clips.map((c) => (c === sound ? { ...c, fx: { ...c.fx, sound: names.filter((x) => x !== n).join(',') || undefined } } : c)) })}>{AUDIO_EFFECTS[n] ?? n} ✕</button>)}
      </>
    )
  }

  if (visual?.graphic?.type === 'adjust') {
    const [width, height] = frameSize(project)
    const whole: Asset = { id: '', path: '', url: '', name: 'Adjustment layer', kind: 'video', thumb: '', hasAudio: false, duration: length(visual), width, height }
    return <MediaInspector follow={follow} t={t} seek={seek} ramp={ramp} tab={tab} crop={crop} adjust project={project} visual={visual} asset={whole} tweak={tweak} autoCutout={autoCutout} maskEdit={maskEdit} setMaskEdit={setMaskEdit} />
  }
  if (visual?.graphic) return (
    <>
      <div className="clip-head">
        {visual.graphic.type === 'template' ? <img src={TEMPLATES.find((x) => x.id === visual.graphic!.template!.id)?.thumb} alt="" /> : <i className="no-thumb">{visual.graphic.type === 'text' ? 'T' : '◼'}</i>}
        <span><h4 title={graphicName(visual.graphic)}>{graphicName(visual.graphic)}</h4><small>{visual.graphic.type === 'template' ? 'Motion graphic' : visual.graphic.type === 'text' ? 'Text' : 'Shape'} · {length(visual).toFixed(1)} s</small></span>
      </div>
      {graphic()}
      <TrackSection ui={(visual.fx?.ui ?? {}) as Bag} set={(c) => tweak(`${visual.id}-ui`, { ...project, clips: project.clips.map((x) => (x.id === visual.id ? { ...x, fx: { ...x.fx, ui: { ...x.fx?.ui, ...c } } } : x)) })} id={visual.id} follow={follow} tracked={!!visual.fx?.ui?.['track.done']} />
    </>
  )
  return asset ? <MediaInspector follow={follow} t={t} seek={seek} ramp={ramp} tab={tab} crop={crop} project={project} visual={visual} sound={sound} asset={asset} tweak={tweak} autoCutout={autoCutout} maskEdit={maskEdit} setMaskEdit={setMaskEdit} busy={visual && busy[visual.id]} /> : null
}
