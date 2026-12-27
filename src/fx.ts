// Effects, animations, zooms and transitions: what the preview shows. electron/export.cjs renders the same names.
import { type Clip, type Fx, type Graphic, clipAt, end, length } from './timeline.ts'
import { ADJUSTMENT, addGraphic, addSoundLayer, type Project } from './project.ts'
import { GL_TRANSITIONS, LUTS, SHADERS, ZOOM_SHAPES } from './occ/names.ts'

export const EFFECTS: Record<string, { name: string; css?: string; flip?: [number, number] }> = {
  mono: { name: 'Black & white', css: 'grayscale(1)' },
  sepia: { name: 'Sepia', css: 'sepia(1)' },
  vivid: { name: 'Vivid', css: 'saturate(1.6)' },
  faded: { name: 'Faded film', css: 'contrast(.8) brightness(1.1) saturate(.85)' },
  warm: { name: 'Warm', css: 'sepia(.3) saturate(1.25)' },
  cool: { name: 'Cool', css: 'hue-rotate(-14deg) saturate(.95)' },
  bright: { name: 'Bright', css: 'brightness(1.2)' },
  dark: { name: 'Moody dark', css: 'brightness(.65)' },
  invert: { name: 'Invert', css: 'invert(1)' },
  blur: { name: 'Soft blur', css: 'blur(.5cqw)' },
  mirror: { name: 'Mirror', flip: [-1, 1] },
  upside: { name: 'Upside down', flip: [1, -1] },
}

export const ANIMATIONS: Record<string, string> = { fade: 'Fade', left: 'Slide from left', right: 'Slide from right', up: 'Slide up', down: 'Slide down', pop: 'Pop', zoom: 'Zoom' }
export const ZOOMS: Record<string, string> = { push: 'Slow push in', pull: 'Slow pull out', quickin: 'Quick zoom in', quickout: 'Quick zoom out', inout: 'Zoom in & out', punch: 'Jump cut zoom', ...ZOOM_SHAPES }
// A transition goes on the incoming clip; `out` is what the clip before it does.
export const TRANSITIONS: Record<string, { name: string; in: string; out?: string }> = {
  black: { name: 'Fade through black', in: 'fade', out: 'fade' },
  flash: { name: 'White flash', in: 'flash' },
  slideleft: { name: 'Slide left', in: 'right' },
  slideright: { name: 'Slide right', in: 'left' },
  slideup: { name: 'Slide up', in: 'up' },
  slidedown: { name: 'Slide down', in: 'down' },
  zoomin: { name: 'Zoom through', in: 'zoom', out: 'fade' },
  popin: { name: 'Pop in', in: 'pop' },
}
export const AUDIO_EFFECTS: Record<string, string> = {
  denoise: 'Noise reduction',
  chorus: 'Chorus', echo: 'Delay / Echo', subtle: 'Subtle echo', room: 'Small room', hall: 'Hall', clarity: 'Dialogue clarity',
  highpass: 'High-pass filter', lowpass: 'Low-pass filter', flanger: 'Flanger', phaser: 'Phaser', crush: 'Distortion', telephone: 'Telephone',
}
export const AUDIO_FADES: Record<string, { name: string; in?: number; out?: number; before?: number; curve: 'tri' | 'exp' | 'qsin' }> = {
  cross: { name: 'Audio cross fade', in: 0.8, before: 0.8, curve: 'qsin' },
  in: { name: 'Fade in', in: 1, curve: 'tri' },
  out: { name: 'Fade out', out: 1, curve: 'tri' },
  expo: { name: 'Exponential fade', in: 1, out: 1, curve: 'exp' },
  silence: { name: 'Fade through silence', in: 0.6, before: 0.6, curve: 'tri' },
}

const clamp = (v: number) => Math.max(0, Math.min(1, v))

// OpenChatCut's zoom curves (shapeCurve and easeFrames in its src/editor/zoom.ts), with times as parts of the clip.
// electron/export.cjs `zoomShape` is the same sum.
const ZOOM = 1.5
function zoomShape(z: string, u: number, length: number) {
  const q = clamp(u / Math.max(0.01, length))
  const k = z.slice(4)
  const by = (share: number) => clamp(u / Math.max(0.01, length * share))
  const out = (p: number, n: number) => 1 - (1 - p) ** n
  let e = q // slow
  if (k === 'punch') e = out(by(0.2), 3)
  else if (k === 'snap') e = out(by(0.1), 3)
  else if (k === 'whip') e = out(by(0.18), 5)
  else if (k === 'hold') { const c = Math.min(by(0.2), clamp((length - u) / Math.max(0.01, length * 0.2))); e = c < 0.5 ? 4 * c ** 3 : 1 - (-2 * c + 2) ** 3 / 2 }
  else if (k === 'pulse') e = Math.sin(q * Math.PI) * (1.15 - 0.15 * q)
  else if (k === 'bounce') { const x = by(0.4) - 1; e = 1 + x * x * (3.04192 * x + 2.04192) }
  else if (k === 'easein') e = by(0.55) ** 3
  else if (k === 'out') e = 1 - by(0.35)
  return 1 + (ZOOM - 1) * e
}

// How a clip is moved, scaled and faded `u` seconds into its `length`. dx and dy are fractions of the frame.
export function motion(fx: Fx | undefined, u: number, length: number) {
  const m = { dx: 0, dy: 0, scale: 1, alpha: 1, white: 0 }
  const span = Math.max(0.01, Math.min(0.6, length / 2))
  const apply = (name: string | undefined, p: number) => {
    const left = 1 - p
    if (name === 'fade') m.alpha *= p
    else if (name === 'left') m.dx -= left
    else if (name === 'right') m.dx += left
    else if (name === 'up') m.dy += left
    else if (name === 'down') m.dy -= left
    else if (name === 'pop') { m.scale *= 0.6 + 0.4 * p; m.alpha *= p }
    else if (name === 'zoom') { m.scale *= 1.5 - 0.5 * p; m.alpha *= p }
    else if (name === 'flash') m.white = left
  }
  apply(fx?.enter, clamp(u / span))
  apply(fx?.exit, clamp((length - u) / span))
  if (fx?.fadeIn) m.alpha *= clamp(u / fx.fadeIn)
  if (fx?.fadeOut) m.alpha *= clamp((length - u) / fx.fadeOut)
  const q = clamp(u / Math.max(0.01, length))
  const z = fx?.zoom
  if (z === 'push') m.scale *= 1 + 0.25 * q
  else if (z === 'pull') m.scale *= 1.25 - 0.25 * q
  else if (z === 'quickin') m.scale *= 1 + 0.3 * clamp(u / 0.4)
  else if (z === 'quickout') m.scale *= 1.3 - 0.3 * clamp(u / 0.4)
  else if (z === 'inout') m.scale *= 1 + 0.25 * (1 - Math.abs(2 * q - 1))
  else if (z === 'punch' && q >= 0.5) m.scale *= 1.25
  else if (z?.startsWith('occ-')) m.scale *= zoomShape(z, u, length)
  const f = fx?.face
  if (f) {
    const grow = (f.mag - 1) * Math.min(f.easeIn > 0 ? clamp(u / f.easeIn) : 1, f.easeOut > 0 ? clamp((length - u) / f.easeOut) : 1)
    m.scale *= 1 + grow
    m.dx += (0.5 - f.x) * grow
    m.dy += (0.5 - f.y) * grow
  }
  return m
}

// Loudness from the fades of a sound clip, 0 to 1.
export function fadeGain(fx: Fx | undefined, u: number, length: number) {
  const shape = (p: number) => (fx?.curve === 'exp' ? p ** 3 : fx?.curve === 'qsin' ? Math.sin((p * Math.PI) / 2) : p)
  return shape(fx?.fadeIn ? clamp(u / fx.fadeIn) : 1) * shape(fx?.fadeOut ? clamp((length - u) / fx.fadeOut) : 1)
}

export type Stock = 'effect' | 'enter' | 'exit' | 'zoom' | 'transition' | 'sound' | 'audiofade' | 'shader' | 'lut' | 'gltransition'
export const STOCK: Record<Stock, Record<string, unknown>> = { effect: EFFECTS, enter: ANIMATIONS, exit: ANIMATIONS, zoom: ZOOMS, transition: TRANSITIONS, sound: AUDIO_EFFECTS, audiofade: AUDIO_FADES, shader: SHADERS, lut: LUTS, gltransition: GL_TRANSITIONS }

// Applies a library item to the selected clips, or else the clip under the playhead. An empty name removes it.
// Returns null when there is no clip it could go on.
export function applyStock(p: Project, selected: Set<string>, t: number, kind: Stock, name: string): Project | null {
  // A sound clip can carry several effects, kept as "echo,hall"; a list can also be given whole.
  if (name && !(kind === 'sound' ? name.split(',') : [name]).every((n) => Object.hasOwn(STOCK[kind], n))) return null
  const audio = kind === 'sound' || kind === 'audiofade'
  const fits = (c: Clip) => p.tracks.find((x) => x.id === c.track)?.kind === (audio ? 'audio' : 'video') && !(kind === 'effect' && c.graphic && c.graphic.type !== 'adjust') && !((kind === 'shader' || kind === 'lut' || kind === 'gltransition') && c.graphic && c.graphic.type !== 'adjust')
  // Selecting a video also reaches its linked sound.
  const links = new Set(p.clips.filter((c) => selected.has(c.id)).map((c) => c.link))
  let targets = p.clips.filter((c) => (selected.has(c.id) || links.has(c.link)) && fits(c))
  if (!targets.length) {
    // Tracks are listed top layer first.
    const under = p.tracks.map((x) => clipAt(p.clips, x.id, t)).find((c) => c && fits(c))
    targets = under ? [under] : []
  }
  if (!targets.length) return null
  if (kind === 'gltransition') return transitionAt(p, targets, name)
  const changes = new Map<string, Fx>()
  const set = (c: Clip, fx: Fx) => changes.set(c.id, { ...c.fx, ...changes.get(c.id), ...fx })
  for (const c of targets) {
    const before = p.clips.find((x) => x.track === c.track && x !== c && Math.abs(end(x) - c.start) < 0.05)
    if (kind === 'shader' || kind === 'lut') set(c, { process: { ...c.fx?.process, shader: name ? { id: name } : undefined } })
    else if (kind === 'transition') {
      const tr = TRANSITIONS[name]
      set(c, { enter: tr?.in })
      if (before) set(before, { exit: tr?.out })
    } else if (kind === 'audiofade') {
      const f = AUDIO_FADES[name]
      set(c, { fadeIn: f?.in, fadeOut: f?.out, curve: f?.curve })
      if (before && f?.before) set(before, { fadeOut: f.before, curve: f.curve })
    } else if (kind === 'sound') set(c, { sound: name ? [...new Set([...(c.fx?.sound?.split(',') ?? []), ...name.split(',')])].join(',') : undefined })
    else set(c, { [kind]: name || undefined })
  }
  return { ...p, clips: p.clips.map((c) => (changes.has(c.id) ? { ...c, fx: changes.get(c.id) } : c)) }
}

const TRANSITION_SECONDS = 0.8
const across = (c: Clip) => ({ ...c.fx?.process, transition: undefined })

// A GL transition is its own adjustment layer over the cut into each clip, or sits on the adjustment layer chosen.
function transitionAt(p: Project, targets: Clip[], name: string): Project {
  let next = p
  const put = (id: string, fx: Fx) => { next = { ...next, clips: next.clips.map((c) => (c.id === id ? { ...c, fx: { ...c.fx, ...fx } } : c)) } }
  for (const c of targets) {
    if (c.graphic) { put(c.id, { process: { ...across(c), ...(name && { transition: { type: name, seconds: length(c) } }) } }); continue }
    const cutIn = p.clips.some((x) => x.track === c.track && x !== c && Math.abs(end(x) - c.start) < 0.05)
    const at = Math.max(0, c.start - (cutIn ? TRANSITION_SECONDS / 2 : 0))
    const there = next.clips.find((x) => x.graphic?.type === 'adjust' && x.fx?.process?.transition && x.start < c.start + 0.05 && end(x) > c.start - 0.05)
    if (there) {
      if (name) put(there.id, { process: { ...there.fx!.process, transition: { type: name, seconds: length(there) } } })
      else next = { ...next, clips: next.clips.filter((x) => x !== there) }
      continue
    }
    if (!name) continue
    const made = addGraphic(next, ADJUSTMENT, at, Math.min(TRANSITION_SECONDS, length(c)))
    next = made.project
    put(made.id, { process: { transition: { type: name, seconds: TRANSITION_SECONDS } } })
  }
  return next
}

// Projects from before transitions moved to adjustment layers.
export function migrate(p: Project): Project {
  const old = p.clips.filter((c) => !c.graphic && c.fx?.process?.transition)
  return old.reduce((next, c) => transitionAt({ ...next, clips: next.clips.map((x) => (x.id === c.id ? { ...x, fx: { ...x.fx, process: across(x) } } : x)) }, [{ ...c, fx: { ...c.fx, process: across(c) } }], c.fx!.process!.transition!.type), p)
}

// What is dragged out of the library, besides stock files.
export type Dragged = { fx: [Stock, string] } | { motion: string } | { template: string } | { graphic: Partial<Graphic> & Pick<Graphic, 'type'> }

// The clip a dropped item lands on. A transition or audio fade goes to the incoming side of the nearest cut.
export function dropTarget(p: Project, clipId: string, at: number, kind: Stock): string {
  const clip = p.clips.find((c) => c.id === clipId)
  if (!clip || (kind !== 'transition' && kind !== 'gltransition' && kind !== 'audiofade') || at < clip.start + (end(clip) - clip.start) / 2) return clipId
  return p.clips.find((c) => c.track === clip.track && Math.abs(c.start - end(clip)) < 0.05)?.id ?? clipId
}

// A library item let go on the timeline gets an adjustment layer of its own: over the clip it was dropped on,
// else 5 seconds from there. Let go on an adjustment layer, it joins that one.
export function dropFx(p: Project, kind: Stock, name: string, at: number, clipId?: string): { project: Project; id: string } | null {
  const audio = kind === 'sound' || kind === 'audiofade'
  const onSound = (c: Clip) => p.tracks.find((x) => x.id === c.track)?.kind === 'audio'
  const clip = p.clips.find((c) => c.id === clipId)
  const match = clip && onSound(clip) === audio ? clip : undefined
  const put = (project: Project, id: string) => {
    const next = applyStock(project, new Set([id]), at, kind, name)
    return next && { project: next, id }
  }
  if (match?.graphic?.type === 'adjust') return put(p, match.id)
  // Audio fades belong to a sound clip; a shader transition makes its own layer over the cut.
  if (kind === 'audiofade' || (kind === 'gltransition' && match && !match.graphic)) return match ? put(p, dropTarget(p, match.id, at, kind)) : null
  const layer = (project: Project, start: number, seconds: number) => (audio ? addSoundLayer : addGraphicLayer)(project, start, seconds)
  if (kind === 'transition') {
    const cut = p.clips.find((c) => c.id === (match && dropTarget(p, match.id, at, kind)))?.start ?? at
    const tr = TRANSITIONS[name]
    if (!tr) return null
    let made = layer(p, cut, 1.2)
    made = { ...made, project: withFx(made.project, made.id, { enter: tr.in }) }
    if (tr.out && cut > 0) {
      const before = layer(made.project, Math.max(0, cut - 1.2), Math.min(1.2, cut))
      made = { project: withFx(before.project, before.id, { exit: tr.out }), id: made.id }
    }
    return made
  }
  let start = match ? match.start : at
  let seconds = match ? length(match) : 5
  // Coming in and going out are short; they sit at that end of the clip.
  if (kind === 'enter' || kind === 'exit') {
    seconds = Math.min(seconds, 1.2)
    if (kind === 'exit' && match) start = end(match) - seconds
  }
  const made = layer(p, start, seconds)
  return put(made.project, made.id)
}
const withFx = (p: Project, id: string, fx: Fx): Project => ({ ...p, clips: p.clips.map((c) => (c.id === id ? { ...c, fx: { ...c.fx, ...fx } } : c)) })
const addGraphicLayer = (p: Project, start: number, seconds: number) => addGraphic(p, ADJUSTMENT, start, seconds)
