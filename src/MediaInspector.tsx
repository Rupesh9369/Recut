// The Inspector for video, image and sound clips.
import { useEffect, useState } from 'react'
import MaskPanel, { type MaskEdit } from './MaskPanel'
import { CutoutPanel, VideoPanels } from './ProcessPanels'
import type { Process } from './process'
import { Section, Slider } from './Controls'
import { AudioLines, Blend as BlendIcon, Trash2,
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical,
  FlipHorizontal2, FlipVertical2, Link2, Link2Off, RotateCw,
} from 'lucide-react'
import { frameSize, type Asset, type Project } from './project'
import { setSpeed, length, type Blend, type Clip, type Fx } from './timeline'
import { ANIMATIONS, EFFECTS, ZOOMS } from './fx'
import ColorPanel from './ColorPanel'
import RetouchPanel from './RetouchPanel'
import { Soon } from './Rack'
import { EyeSection, FaceZoom, SpeedSection, TrackSection, type Follow, type Segments } from './VideoExtras'
import { fxAt, setFx, type Prop } from './anim'
import { KeyGraph, keying } from './KeyGraph'
import type { Bag } from './audio'
import AudioPanel from './AudioPanel'

type Props = { tab?: { name: string; n: number }; crop(): void; project: Project; visual?: Clip; sound?: Clip; asset: Asset; tweak(key: string, p: Project): void; autoCutout(clipId: string): void; maskEdit: MaskEdit; setMaskEdit(v: MaskEdit): void; adjust?: boolean; busy?: { label: string; done: number }; t: number; seek(t: number): void; ramp?(clipId: string, segments: Segments | null): void; follow: Follow }
type Tab = 'Video' | 'Audio' | 'Color' | 'Retouch' | 'Effects' | 'File'

const Pick = ({ label, value, options, set }: { label: string; value: string; options: [string, string][]; set(v: string): void }) => (
  <label className="slide pick"><span>{label}</span><select value={value} onChange={(e) => set(e.target.value)}>{options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select></label>
)
const names = (table: Record<string, string>): [string, string][] => [['', 'None'], ...Object.entries(table)]

export default function MediaInspector({ project, visual, sound, asset, tweak, autoCutout, maskEdit, setMaskEdit, adjust, busy, tab: asked, crop: startCrop, t, seek, ramp, follow }: Props) {
  const [picked, setPicked] = useState<Tab>('Video')
  const [linked, setLinked] = useState(true)
  useEffect(() => { if (asked?.n) setPicked(asked.name as Tab) }, [asked?.n])
  const [info, setInfo] = useState<{ path: string; rows: [string, string][] }>()
  useEffect(() => { if (asset.path) void window.api.fileInfo(asset.path).then((rows) => setInfo({ path: asset.path, rows })) }, [asset.path])
  const [W, H] = frameSize(project)
  // Animated settings are shown as they are at the playhead.
  const now = visual ? Math.max(visual.start, Math.min(t, visual.start + length(visual))) : t
  const fx = (visual && fxAt(visual, now)) ?? {}
  const patch = (clip: Clip, key: string, change: Partial<Clip>) =>
    tweak(`${clip.id}-${key}`, { ...project, clips: project.clips.map((c) => (c.id === clip.id ? { ...c, ...change } : c)) })
  const set = (change: Fx, key = Object.keys(change).join()) => patch(visual!, key, { fx: setFx(visual!, change, now).fx })
  const edit = (clip: Clip, tag: string) => patch(clip, tag, { fx: clip.fx, volume: clip.volume })
  const keyed = (prop: Prop) => keying(visual!, prop, now, edit, seek)
  const colour = fx.color ?? {}
  const render = (change: Process) => set({ process: { ...fx.process, ...change } }, `process-${Object.keys(change).join()}`)
  // Turning auto cutout off takes the cut-out layer away; the clip it came from is still underneath.
  const removeCutout = () => {
    const clips = project.clips.filter((c) => c.id !== visual!.id)
    const empty = visual!.track !== 'v1' && !clips.some((c) => c.track === visual!.track)
    tweak('cutout-off', { ...project, clips, tracks: empty ? project.tracks.filter((t) => t.id !== visual!.track) : project.tracks })
  }
  // Settings of controls that are only remembered for now.
  const ui = fx.ui ?? {}
  const setUi = (change: Bag) => set({ ui: Object.fromEntries(Object.entries({ ...ui, ...change }).filter(([, v]) => v !== undefined)) as Bag }, `ui-${Object.keys(change).join()}`)
  const section = (name: string) => ({
    on: !fx.off?.includes(name),
    toggle: () => set({ off: fx.off?.includes(name) ? fx.off.filter((n) => n !== name) : [...(fx.off ?? []), name] }, `off-${name}`),
  })
  const tabs: Tab[] = [...(visual ? ['Video' as const] : []), ...(sound ? ['Audio' as const] : []), ...(visual ? (adjust ? ['Color', 'Effects'] : ['Color', 'Retouch', 'Effects']) as Tab[] : []), ...(adjust ? [] : ['File' as const])]
  const tab = tabs.includes(picked) ? picked : tabs[0]

  const video = () => {
    const crop = fx.crop ?? { l: 0, t: 0, r: 0, b: 0 }
    const mode = fx.fit ?? project.scaling ?? 'fit'
    const fit = mode === 'none' ? 1 : (mode === 'fill' ? Math.max : Math.min)(W / asset.width, H / asset.height)
    const scale = fx.scale ?? 1
    const stretch = fx.stretch ?? 1
    const half = [(asset.width * fit * scale) / W / 2, (asset.height * fit * scale * stretch) / H / 2]
    const side = (label: string, key: 'l' | 't' | 'r' | 'b') =>
      <Slider label={label} value={crop[key]} min={0} max={0.45} step={0.005} show={100} unit="%" base={0} set={(v) => set({ crop: { ...crop, [key]: v } }, `crop-${key}`)} />
    const align = (title: string, Icon: typeof Link2, change: Fx) => <button title={title} aria-label={title} onClick={() => set(change, 'align')}><Icon /></button>
    if (adjust) return (
      <>
        <Slider label="Opacity" value={fx.opacity ?? 1} min={0} max={1} show={100} unit="%" base={1} set={(v) => set({ opacity: v })} />
        <MaskPanel key={visual!.id} id={visual!.id} mask={fx.mask} aspect={W / H} {...section('mask')} set={(mask) => set({ mask }, mask ? `mask-${mask.shape}` : 'mask-off')} edit={maskEdit} setEdit={setMaskEdit} />
        <p className="hint">The effect and colour of this layer change everything under it, inside the mask when there is one.</p>
      </>
    )
    return (
      <>
        <Section title="Transform" open {...section('transform')} reset={() => set({ x: undefined, y: undefined, z: undefined, rx: undefined, ry: undefined, scale: undefined, stretch: undefined, rotation: undefined, fit: undefined, flipX: undefined, flipY: undefined }, 'reset')}>
          <Slider keyed={keyed('scale')} label="Scale" value={scale} min={0.01} max={8} show={100} unit="%" base={1} set={(v) => set({ scale: v })} />
          <Slider label="Height stretch" value={stretch} min={0.1} max={4} show={100} unit="%" base={1} set={(v) => set({ stretch: v })} />
          <Slider keyed={keyed('x')} label="Position X" value={fx.x ?? 0.5} min={-0.5} max={1.5} step={1 / W} show={W} add={-W / 2} digits={0} unit="px" base={0.5} set={(v) => set({ x: v })} />
          <Slider keyed={keyed('y')} label="Position Y" value={fx.y ?? 0.5} min={-0.5} max={1.5} step={1 / H} show={H} add={-H / 2} digits={0} unit="px" base={0.5} set={(v) => set({ y: v })} />
          <Slider keyed={keyed('z')} label="Position Z" value={fx.z ?? 0} min={-2} max={1.5} step={1 / H} show={H} digits={0} unit="px" base={0} set={(v) => set({ z: v })} />
          <Slider keyed={keyed('rotation')} label="Rotation" value={fx.rotation ?? 0} min={-180} max={180} step={0.5} unit="°" base={0} set={(v) => set({ rotation: v })} />
          <Slider keyed={keyed('rx')} label="Tilt X (3D)" value={fx.rx ?? 0} min={-85} max={85} step={0.5} unit="°" base={0} set={(v) => set({ rx: v })} />
          <Slider keyed={keyed('ry')} label="Tilt Y (3D)" value={fx.ry ?? 0} min={-85} max={85} step={0.5} unit="°" base={0} set={(v) => set({ ry: v })} />
          <div className="slide pick"><span>Scaling</span>
            <div className="seg">{(['fit', 'fill', 'none'] as const).map((v) => <button key={v} aria-pressed={mode === v} onClick={() => set({ fit: v, x: 0.5, y: 0.5, scale: 1, stretch: undefined }, 'scaling')}>{v[0].toUpperCase() + v.slice(1)}</button>)}</div>
          </div>
          <div className="slide pick"><span>Alignment</span>
            <div className="buttons">
              {align('Align left', AlignStartVertical, { x: half[0] })}{align('Centre across', AlignCenterVertical, { x: 0.5 })}{align('Align right', AlignEndVertical, { x: 1 - half[0] })}
              {align('Align top', AlignStartHorizontal, { y: half[1] })}{align('Centre down', AlignCenterHorizontal, { y: 0.5 })}{align('Align bottom', AlignEndHorizontal, { y: 1 - half[1] })}
            </div>
          </div>
          <div className="slide pick"><span>Mirror</span>
            <div className="buttons">
              <button title="Mirror across" aria-label="Mirror across" aria-pressed={!!fx.flipX} onClick={() => set({ flipX: !fx.flipX })}><FlipVertical2 /></button>
              <button title="Mirror up and down" aria-label="Mirror up and down" aria-pressed={!!fx.flipY} onClick={() => set({ flipY: !fx.flipY })}><FlipHorizontal2 /></button>
              <button title="Rotate 90°" aria-label="Rotate 90 degrees" onClick={() => set({ rotation: (((fx.rotation ?? 0) + 270) % 360) - 180 })}><RotateCw /></button>
            </div>
          </div>
        </Section>
        <Section title="Keyframe graph" open={!!visual!.fx?.keys}>
          <KeyGraph clip={visual!} props={['x', 'y', 'z', 'scale', 'rotation', 'rx', 'ry', 'opacity']} t={now} seek={seek} edit={edit} />
        </Section>
        <Section title="Crop" {...section('crop')} reset={() => set({ crop: undefined })}>
          <div className="adds"><button onClick={startCrop}>Crop in viewer</button></div>
          {side('Crop left', 'l')}{side('Crop right', 'r')}{side('Crop top', 't')}{side('Crop bottom', 'b')}
        </Section>
        <Section title="Composite" open {...section('composite')} reset={() => set({ blend: undefined, opacity: undefined, radius: undefined })}>
          <Pick label="Blending mode" value={fx.blend ?? ''} set={(v) => set({ blend: (v || undefined) as Blend | undefined })}
            options={[['', 'Normal'], ['multiply', 'Multiply'], ['screen', 'Screen'], ['overlay', 'Overlay'], ['darken', 'Darken'], ['lighten', 'Lighten'], ['color-dodge', 'Color dodge'], ['color-burn', 'Color burn'], ['hard-light', 'Hard light'], ['soft-light', 'Soft light'], ['difference', 'Difference'], ['exclusion', 'Exclusion']]} />
          <Slider keyed={keyed('opacity')} label="Opacity" value={fx.opacity ?? 1} min={0} max={1} show={100} unit="%" base={1} set={(v) => set({ opacity: v })} />
          <Slider label="Corner radius" value={fx.radius ?? 0} min={0} max={0.5} show={200} unit="%" base={0} set={(v) => set({ radius: v })} />
        </Section>
        <SpeedSection ramp={ramp && !asset.image && !asset.cutout && !asset.from ? (segments) => ramp(visual!.id, segments) : undefined} ramped={!!visual!.forward?.ramp} blocked={visual!.forward && !visual!.forward.ramp ? 'Restore forward playback before ramping.' : asset.image || asset.cutout || asset.from ? 'A speed ramp needs an ordinary video file.' : ''} ui={ui} set={setUi} speed={visual!.speed ?? 1} seconds={length(visual!)} setSpeed={(v) => tweak(`${visual!.id}-speed`, { ...project, clips: setSpeed(project.clips, new Set([visual!.id, ...(sound ? [sound.id] : [])]), v) })} />
        {asset.kind === 'video' && <>
          {!asset.image && !asset.from && <VideoPanels process={fx.process ?? {}} set={render} fps={project.fps || 30} after={<FaceZoom face={fx.face} picture={asset.thumb} set={(face) => set({ face }, 'face')} />} />}
          {!asset.image && !asset.from && <EyeSection ui={ui} set={setUi} id={visual!.id} follow={follow} fixed={!!visual!.forward?.same} blocked={!!visual!.forward && !visual!.forward.same} />}
          <CutoutPanel ui={ui} setUi={setUi} write={(process, ui) => set({ process, ui }, 'cutout')} process={fx.process ?? {}} set={render} cut={!!asset.from} busy={busy?.label === 'Auto cutout' ? busy : undefined} auto={(on) => (on ? autoCutout(visual!.id) : removeCutout())} />
        </>}
        <TrackSection ui={ui} set={setUi} id={visual!.id} follow={follow} tracked={!!fx.ui?.['track.done']} />
        <MaskPanel key={visual!.id} id={visual!.id} mask={fx.mask} aspect={asset.width / (asset.height * stretch)} {...section('mask')} set={(mask) => set({ mask }, mask ? `mask-${mask.shape}` : 'mask-off')} edit={maskEdit} setEdit={setMaskEdit} />
      </>
    )
  }

  const effects = () => {
    const applied = [fx.effect, fx.enter, fx.exit, fx.zoom].filter(Boolean).length + (fx.face ? 1 : 0)
    // Switching an effect off keeps its name aside so it can come back.
    const card = (label: string, key: 'effect' | 'enter' | 'exit' | 'zoom', from: Record<string, string>) => {
      const kept = String(ui[`off.${key}`] ?? '')
      const value = fx[key] ?? kept
      const keep = (name: string | undefined, aside: string | undefined) => set({ [key]: name, ui: Object.fromEntries(Object.entries({ ...ui, [`off.${key}`]: aside }).filter(([, v]) => v !== undefined)) as Bag }, `card-${key}`)
      return (
        <div className="fx-card">
          <input type="checkbox" role="switch" aria-label={`${label} on`} disabled={!value} checked={!!fx[key]} onChange={() => (fx[key] ? keep(undefined, fx[key]) : keep(kept, undefined))} />
          <Pick label={label} value={value} options={names(from)} set={(v) => keep(v || undefined, undefined)} />
          <button aria-label={`Remove ${label}`} disabled={!value} onClick={() => keep(undefined, undefined)}><Trash2 /></button>
        </div>
      )
    }
    return (
      <div className="section-body">
        <div className="adds"><button onClick={() => setPicked('Color')}>Add Color Correction</button>{applied > 0 && <button onClick={() => set({ effect: undefined, enter: undefined, exit: undefined, zoom: undefined, face: undefined }, 'clear-effects')}>Remove all ({applied})</button>}</div>
        {fx.face && <FaceZoom face={fx.face} picture={asset.thumb} set={(face) => set({ face }, 'face')} />}
        {card('Effect', 'effect', Object.fromEntries(Object.entries(EFFECTS).map(([k, v]) => [k, v.name])))}
        {card('Animation in', 'enter', { ...ANIMATIONS, flash: 'White flash' })}
        {card('Animation out', 'exit', ANIMATIONS)}
        {card('Zoom', 'zoom', ZOOMS)}
        <p className="hint">More effects are in the Library: drag one onto the clip.</p>
      </div>
    )
  }

  const file = () => {
    const rows = [
      ['Name', asset.name],
      ['Type', asset.image ? 'Image' : asset.kind === 'video' ? 'Video' : 'Audio'],
      ...(asset.kind === 'video' ? [['Resolution', `${asset.width} x ${asset.height}`]] : []),
      ...(asset.image ? [] : [['Duration', `${asset.duration.toFixed(1)} s`], ['Audio', asset.hasAudio ? 'Yes' : 'No']]),
      ...(info?.path === asset.path ? info.rows : []),
      ['Location', asset.path],
    ]
    return (
      <>
        <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <button className="wide" onClick={() => void window.api.reveal(asset.path)}>Show in folder</button>
      </>
    )
  }

  return (
    <>
      <div className="clip-head">
        {asset.thumb ? <img src={asset.thumb} alt="" /> : <i className="no-thumb">{asset.kind === 'audio' ? <AudioLines /> : <BlendIcon />}</i>}
        <span><h4 title={asset.name}>{asset.name}</h4><small>{asset.image ? 'Image' : asset.kind === 'video' ? 'Video' : 'Audio'} · {Math.floor(asset.duration / 60)}:{String(Math.round(asset.duration % 60)).padStart(2, '0')}</small></span>
      </div>
      {busy && <div className="progress"><u style={{ width: `${busy.done * 100}%` }} /><span>{busy.label} · {Math.round(busy.done * 100)}%</span></div>}
      <div className="inspect-tabs" role="tablist">{tabs.map((name) => <button key={name} role="tab" aria-selected={tab === name} onClick={() => setPicked(name)}>{name}</button>)}</div>
      {tab === 'Video' && video()}
      {tab === 'Color' && <ColorPanel key={visual!.id} picture={asset.thumb} clear={() => set({ color: undefined }, 'color-clear')} colour={colour} section={section} setColour={(c, key) => set({ color: c }, `color-${key}`)}
        maskId={visual!.id} aspect={adjust ? W / H : asset.width / asset.height} maskEdit={maskEdit} setMaskEdit={setMaskEdit} />}
      {tab === 'Retouch' && <RetouchPanel key={visual!.id} ui={ui} set={setUi} />}
      {tab === 'Effects' && effects()}
      {tab === 'Audio' && <AudioPanel key={sound!.id} t={t} seek={seek} ramp={ramp} project={project} clip={sound!} tweak={tweak} />}
      {tab === 'File' && file()}
    </>
  )
}
