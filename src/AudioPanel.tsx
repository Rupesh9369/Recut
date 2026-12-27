// The Audio tab: the clip, its layer, and the whole timeline.
import { put, valueOf, withKeys } from './anim'
import { KeyGraph, keying } from './KeyGraph'
import { SpeedSection, type Segments } from './VideoExtras'
import { useState } from 'react'
import { Volume2, Trash2 } from 'lucide-react'
import { Section, Slider } from './Controls'
import { Compressor, Equalizer } from './Graphs'
import { rack, Soon, type Rack } from './Rack'
import { VOICES } from './voices'
import type { Bag } from './audio'
import type { Project } from './project'
import { setSpeed, length, type Clip, type Fx } from './timeline'
import { AUDIO_EFFECTS } from './fx'

type Props = { t: number; seek(t: number): void; ramp?(clipId: string, segments: [number, number][] | null): void; project: Project; clip: Clip; tweak(key: string, p: Project): void }
const STEMS = ['Vocals', 'Drums', 'Bass', 'Guitar', 'Piano', 'Other sounds', 'Violin', 'Viola', 'Cello', 'Double bass']
const merge = (bag: Bag | undefined, change: Bag) => Object.fromEntries(Object.entries({ ...bag, ...change }).filter(([, v]) => v !== undefined)) as Bag

// Equaliser, dynamics and the extras, the same for a clip, a layer and the timeline.
function Tools({ r, more }: { r: Rack; more?: 'clip' }) {
  const { val, slide, check, pick, sec, set } = r
  return (
    <>
      {sec('Equalizer', 'eq', <>
        <Equalizer gains={[0, 1, 2, 3, 4].map((i) => val(`eq${i}`, 0))} set={(i, g) => set({ [`eq${i}`]: g, 'eq.on': true })} />
        <div className="pass">{check('High pass', 'hp.on')}{slide('High pass', 'hp', 20, 1000, 80, 'Hz')}</div>
        <div className="pass">{check('Low pass', 'lp.on')}{slide('Low pass', 'lp', 500, 20000, 12000, 'Hz', 100)}</div>
      </>)}
      {more && <>
        {sec('Voice enhancement', 'enhance', <p className="hint">Cuts noise and rumble and brings the voice forward.</p>)}
        {sec('Vocal isolation', 'isolate', pick('Keep', 'isolate.keep', ['Vocals', 'Background']), { soon: true })}
        {sec('Music stems', 'stems', <>
          <div className="two-col">{STEMS.map((s) => check(s, `stems.${s}`, s === 'Drums'))}</div>
          {pick('Keep', 'stems.keep', ['Selected sources', 'Everything else'])}
        </>, { soon: true })}
        {sec('Loudness normalization', 'loud', slide('Target loudness', 'loud', -36, -10, -23, 'LUFS'))}
        {sec('Beat detection', 'beat', slide('Sensitivity', 'beat.sensitivity', 0, 100, 50), { soon: true })}
        {sec('Voice Effects', 'voice', <div className="two-col voices">{VOICES.map((v) => <button key={v} aria-pressed={val('voice', '') === v && val('voice.on', false)} onClick={() => set({ voice: v, 'voice.on': !(val('voice', '') === v && val('voice.on', false)) })}>{v}</button>)}</div>)}
      </>}
      {sec('Compressor', 'comp', <>
        <button className="preset" onClick={() => set({ 'comp.threshold': -24, 'comp.ratio': 4, 'comp.makeup': 4, 'comp.attack': 10, 'comp.release': 200, 'comp.on': true })}>Dialogue Level</button>
        <Compressor threshold={val('comp.threshold', -24)} ratio={val('comp.ratio', 4)} makeup={val('comp.makeup', 0)} set={(t) => set({ 'comp.threshold': t, 'comp.on': true })} />
        {slide('Threshold', 'comp.threshold', -60, 0, -24, 'dB')}{slide('Ratio', 'comp.ratio', 1, 20, 4, ':1', 0.1)}{slide('Make-up Gain', 'comp.makeup', 0, 24, 0, 'dB', 0.5)}
        <Section title="Advanced">{slide('Attack', 'comp.attack', 1, 200, 20, 'ms')}{slide('Release', 'comp.release', 10, 1000, 250, 'ms')}</Section>
      </>)}
      {sec('Noise Gate', 'gate', <>
        {slide('Threshold', 'gate.threshold', -80, 0, -35, 'dB')}{slide('Maximum reduction', 'gate.reduction', 0, 80, 24, 'dB')}{slide('Expansion ratio', 'gate.ratio', 1, 20, 4, ':1', 0.1)}
        {slide('Attack', 'gate.attack', 1, 200, 5, 'ms')}{slide('Release', 'gate.release', 10, 1000, 200, 'ms')}{slide('Knee', 'gate.knee', 1, 8, 2.8, '', 0.1)}
      </>)}
      {sec('Limiter', 'limit', <>{slide('Input gain', 'limit.input', -12, 12, 0, 'dB', 0.5)}{slide('Ceiling', 'limit.ceiling', -18, 0, -1, 'dB', 0.5)}{slide('Release', 'limit.release', 1, 500, 50, 'ms')}</>)}
      {val('reverb.on', false) && sec('Reverb', 'reverb', slide('Amount', 'reverb', 0, 1, 0.35, '', 0.01))}
      {val('deess.on', false) && sec('De-esser', 'deess', slide('Amount', 'deess', 0, 1, 0.4, '', 0.01))}
      {val('dyneq.on', false) && sec('Dynamic EQ', 'dyneq', <>{slide('Frequency', 'dyneq.freq', 100, 12000, 3000, 'Hz', 100)}{slide('Threshold', 'dyneq.threshold', -60, 0, -24, 'dB')}{slide('Range', 'dyneq.range', -12, 12, -4, 'dB')}</>, { soon: true })}
      <div className="adds">{([['Reverb', 'reverb'], ['De-esser', 'deess'], ['Dynamic EQ', 'dyneq']] as const).map(([name, key]) => <button key={key} disabled={val(`${key}.on`, false)} onClick={() => set({ [`${key}.on`]: true })}>+ {name}</button>)}</div>
    </>
  )
}

export default function AudioPanel({ project, clip, tweak, t, seek, ramp }: Props) {
  const [part, setPart] = useState<'Clip' | 'Track' | 'Timeline'>('Clip')
  const [layer, setLayer] = useState(clip.track)
  const sounds = project.tracks.filter((t) => t.kind === 'audio')
  const track = sounds.find((t) => t.id === layer) ?? sounds.find((t) => t.id === clip.track)!
  const own = clip.fx ?? {}
  const patch = (key: string, change: Partial<Clip>) => tweak(`${clip.id}-${key}`, { ...project, clips: project.clips.map((c) => (c.id === clip.id ? { ...c, ...change } : c)) })
  const change = (f: Fx) => patch(Object.keys(f).join(), { fx: { ...own, ...f } })
  const clipRack = rack(own.audio ?? {}, (c) => patch(`audio-${Object.keys(c).join()}`, { fx: { ...own, audio: merge(own.audio, c) } }))
  const trackRack = rack(track.audio ?? {}, (c) => tweak(`${track.id}-${Object.keys(c).join()}`, { ...project, tracks: project.tracks.map((t) => (t.id === track.id ? { ...t, audio: merge(t.audio, c) } : t)) }))
  const busRack = rack(project.audio ?? {}, (c) => tweak(`bus-${Object.keys(c).join()}`, { ...project, audio: merge(project.audio, c) }))
  const now = Math.max(clip.start, Math.min(t, clip.start + length(clip)))
  const loud = valueOf(clip, 'volume', now)
  const db = loud > 0 ? Math.max(-60, 20 * Math.log10(loud)) : -60
  const edit = (c: Clip, tag: string) => patch(tag, { fx: c.fx, volume: c.volume })
  const volume = (v: number) => edit(put(clip, 'volume', v, now), 'volume')
  // Muting and resetting take the keyframes with them.
  const flat = (v: number) => edit({ ...withKeys(clip, 'volume', undefined), volume: v }, 'volume')
  const half = length(clip) / 2
  const level = (r: Rack, title: string) => (
    <Section title={title} open>
      <button className="preset" aria-pressed={r.val('mute', false)} onClick={() => r.set({ mute: !r.val('mute', false) })}><Volume2 /> Mute</button>
      {r.slide('Volume', 'volume', -60, 12, 0, 'dB', 0.5)}{r.slide('Pan', 'pan', -100, 100, 0, '%')}
    </Section>
  )
  const effects = clip.fx?.sound?.split(',') ?? []
  return (
    <>
      <div className="inspect-tabs" role="tablist">{(['Clip', 'Track', 'Timeline'] as const).map((n) => <button key={n} role="tab" aria-selected={part === n} onClick={() => setPart(n)}>{n}</button>)}</div>
      {part === 'Clip' && <>
        <Section title="Volume" open reset={() => flat(1)}>
          <Slider label="Volume" value={db} min={-60} max={0} step={0.5} unit="dB" base={0} keyed={keying(clip, 'volume', now, edit, seek)} set={(v) => volume(v <= -60 ? 0 : 10 ** (v / 20))} />
          <KeyGraph clip={clip} props={['volume']} t={now} seek={seek} edit={edit} />
          <label className="check"><input type="checkbox" checked={clip.volume === 0} onChange={(e) => flat(e.target.checked ? 0 : 1)} /> Mute</label>
        </Section>
        <Section title="Fades" reset={() => change({ fadeIn: undefined, fadeOut: undefined, curve: undefined })}>
          <Slider label="Fade in" value={own.fadeIn ?? 0} min={0} max={half} step={0.1} unit="s" base={0} set={(v) => change({ fadeIn: v })} />
          <Slider label="Fade out" value={own.fadeOut ?? 0} min={0} max={half} step={0.1} unit="s" base={0} set={(v) => change({ fadeOut: v })} />
        </Section>
        <SpeedSection ui={(own.ui ?? {}) as Bag} set={(c) => change({ ui: Object.fromEntries(Object.entries({ ...own.ui, ...c }).filter(([, v]) => v !== undefined)) as Bag })} speed={clip.speed ?? 1} seconds={length(clip)}
          setSpeed={(v) => tweak(`${clip.id}-speed`, { ...project, clips: setSpeed(project.clips, new Set([clip.id]), v) })} ramp={ramp && ((segments) => ramp(clip.id, segments))} ramped={!!clip.forward?.ramp} blocked={clip.forward && !clip.forward.ramp ? 'Restore forward playback before ramping.' : ''} />
        <Section title="Pan" open>{clipRack.slide('Pan', 'pan', -100, 100, 0, '%')}</Section>
        <label className="slide pick"><span>Add effect</span><select aria-label="Add effect" value="" onChange={(e) => e.target.value && change({ sound: [...effects, e.target.value].join(',') })}><option value="">Choose…</option>{Object.entries(AUDIO_EFFECTS).filter(([v]) => !effects.includes(v)).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
        {effects.map((v) => <div key={v} className="effect-row"><span>{AUDIO_EFFECTS[v]}</span><button aria-label={`Remove ${AUDIO_EFFECTS[v]}`} onClick={() => change({ sound: effects.filter((x) => x !== v).join(',') || undefined })}><Trash2 /></button></div>)}
        <Tools r={clipRack} more="clip" />
      </>}
      {part === 'Track' && <>
        <label className="slide pick"><span>Track</span><select value={track.id} onChange={(e) => setLayer(e.target.value)}>{sounds.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        {trackRack.pick('Output', 'output', ['Main bus'])}
        <div className="adds">{trackRack.check('Connected', 'connected', true)}<Soon /></div>
        <p className="hint">Create a submix in the Timeline tab.</p>
        {level(trackRack, 'Volume')}
        <Tools r={trackRack} />
      </>}
      {part === 'Timeline' && <>
        {level(busRack, 'Main bus')}
        <Tools r={busRack} />
        <div className="adds"><b>Submixes</b><Soon />{['reverb bus', 'output bus', 'submix'].map((n) => <button key={n} onClick={() => busRack.set({ [`bus.${n}`]: busRack.val(`bus.${n}`, 0) + 1 })}>Add {n}{busRack.val(`bus.${n}`, 0) ? ` (${busRack.val(`bus.${n}`, 0)})` : ''}</button>)}</div>
        {busRack.sec('Voice Effects', 'voice', <div className="two-col voices">{VOICES.map((v) => <button key={v} aria-pressed={busRack.val('voice', '') === v} onClick={() => busRack.set({ voice: v, 'voice.on': true })}>{v}</button>)}</div>)}
      </>}
    </>
  )
}
