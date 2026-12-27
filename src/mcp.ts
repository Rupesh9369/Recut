import { FORMATS, type CaptionFormat } from './captionFormat'
// What each MCP tool does to the editor. Arguments come from outside, so every id and number is checked.
import { STOCK, applyStock, type Stock } from './fx'
import { captionFrames, captionLookOf } from './captionDraw.ts'
import { metadata, type Probed } from './media'
import { copy, freeze, paste, pasteLook, patchClips, restoreForward, reverseWith, type Copied } from './actions'
import type { Bag } from './audio'
import { LOOKS, maskDefaults } from './look'
import { CAPTION_LOOKS } from './occ/captionLooks'
import { POSTER_LOOKS } from './posterDraw'
import { BANDS, CREATIVE } from './grade'
import { INPUT_LUTS } from './cubes'
import { exportPlan } from './exportPlan'
import { runSmart, SMART } from './smartRun'
import { type Clip, type Graphic, addTrack, cut, duration, linked, live, move, newId, newTrack, remove, removeTrack, ripple, roll, setSpeed, slide, slip, trim } from './timeline'
import { ADJUSTMENT, addGraphic, addTimeline, captionStyle, captions, captionsToText, setCaptionLook, setWordRow, deleteTimeline, dropAt, editWord, frameSize, insert, openTimeline, removeAssets, renderPlan, type Project } from './project'

export type Editor = {
  project(): Project
  apply(next: Project): void
  time(): number
  seek(t: number): void
  undo(): void
  importFiles(paths: string[]): Promise<string>
  transcribe(assetId: string, options?: { translate?: boolean; captions?: boolean; engine?: string }): Promise<void>
  removeBackground(clipId: string): Promise<void>
  template(id: string, props: Record<string, unknown>, at?: number): Promise<string>
  // Everything that lives in the window and not in the project: menus, selection, tabs.
  menus(): [string, unknown[]][]
  select(ids: string[]): void
  show(tab: { library?: string; inspector?: string; viewer?: string }): void
  rename(name: string): void
  derive(assetId: string, job: { type: 'frame' | 'reverse'; start: number; length?: number }): Promise<Project['assets'][number]>
}

let clipboard: Copied[] = []

const styleId = (v: unknown) => {
  if (!captionLookOf(String(v))) throw new Error('Unknown caption look. See list_caption_styles.')
  return String(v)
}

// A flat map of Inspector settings from outside: plain keys, plain values.
const bag = (v: unknown): Bag => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('settings must be an object')
  return Object.fromEntries(Object.entries(v).map(([k, x]) => {
    if (!/^[\w .&-]{1,60}$/.test(k) || k === '__proto__') throw new Error(`Bad setting name ${k}`)
    if (!(typeof x === 'boolean' || (typeof x === 'number' && Number.isFinite(x)) || (typeof x === 'string' && x.length < 2000))) throw new Error(`Bad value for ${k}`)
    return [k, x]
  }))
}
// Only the named fields, each a number inside its range, an allowed word, or a #rrggbb colour.
type Rule = [number, number] | string[] | 'bool' | 'hex'
const shaped = (v: unknown, rules: Record<string, Rule>, name: string): Record<string, any> => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error(`${name} must be an object`)
  return Object.fromEntries(Object.entries(v).map(([k, x]) => {
    const rule = Object.hasOwn(rules, k) ? rules[k] : undefined
    if (!rule) throw new Error(`${name} has no field ${k}. Fields: ${Object.keys(rules).join(', ')}`)
    const ok = rule === 'bool' ? typeof x === 'boolean' : rule === 'hex' ? /^#[0-9a-f]{6}$/i.test(String(x))
      : typeof rule[0] === 'string' ? (rule as string[]).includes(x as string) : typeof x === 'number' && Number.isFinite(x)
    if (!ok) throw new Error(`Bad value for ${name}.${k}`)
    return [k, typeof x === 'number' && Array.isArray(rule) ? Math.max(rule[0] as number, Math.min(rule[1] as number, x)) : x]
  }))
}
const LOOK: Record<string, Rule> = {
  fit: ['fit', 'fill', 'none'], blend: ['screen', 'multiply', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion'],
  radius: [0, 100], stretch: [0.05, 20], flipX: 'bool', flipY: 'bool', fadeIn: [0, 60], fadeOut: [0, 60], curve: ['tri', 'exp', 'qsin'],
}
const COLOUR: Record<string, Rule> = {
  exposure: [-2, 2], brightness: [-0.5, 0.5], contrast: [0, 2], pivot: [0, 1], temperature: [-1, 1], tint: [-1, 1], saturation: [0, 2], highlights: [-1, 1], shadows: [-1, 1], fade: [0, 1],
  c0: [-0.3, 0.3], c1: [-0.3, 0.3], c2: [-0.3, 0.3], c3: [-0.3, 0.3], c4: [-0.3, 0.3], lift: 'hex', liftLevel: [0, 1], gamma: 'hex', gammaLevel: [0, 1], gain: 'hex', gainLevel: [0, 1], offset: 'hex', offsetLevel: [0, 1],
  lumMix: [0, 100], clarity: [-1, 1], adjBlend: [0, 1], subSat: [0, 2], richness: [-1, 1], skinBias: [-1, 1], bleach: [0, 1], rolloff: [0, 1],
  split: [0, 1], splitShadow: 'hex', splitHighlight: 'hex', splitAmount: [0, 1], splitBalance: [-1, 1],
  ...Object.fromEntries(['lift', 'gamma', 'gain', 'offset'].flatMap((w) => [...'YRGB'].map((k) => [w + k, [-0.5, 0.5] as Rule]))),
  ...Object.fromEntries(['Hue', 'Saturation', 'Luminance'].flatMap((p) => BANDS.map(([b]) => [`mix.${p}.${b}`, [-100, 100] as Rule]))),
  space: ['Auto', 'Rec.709', 'sRGB', 'Log'], inputLut: INPUT_LUTS, lut: Object.keys(CREATIVE), look: Object.keys(LOOKS), blend: [0, 1], lookContrast: [0.5, 1.5], lookSat: [0, 2],
  grain: [0, 100], halation: [0, 100], vignette: [0, 100],
}
const PROCESS: Record<string, Record<string, Rule>> = {
  stabilize: { level: ['min', 'rec', 'max'], crop: 'bool' }, deflicker: { mode: ['fluorescent', 'timelapse'], strength: [1, 10] }, interpolate: { fps: [24, 240] },
  blur: { amount: [0, 100], blend: [0, 100], direction: ['both', 'forward', 'backward'] }, chroma: { color: 'hex', strength: [0, 1], soften: [0, 1], spill: [0, 1] },
  edge: { feather: [0, 100], shrink: [-50, 50], invert: 'bool' }, stroke: { style: ['solid', 'dashed'], color: 'hex', width: [1, 30], place: [-20, 20] },
}

// Not for a remote hand: these close the app or swap the project under the request, or open a dialog that waits for the user.
const BLOCKED = /^File > (New Project|New Window|Open Recent Project|Back to Home|Close Window|Exit|Import|Export\.\.\.|Save Project|Open Project|Preferences)|^Help|Primary Display|Full Screen|Keyboard Shortcuts/
type Entry = [string, (() => void) | unknown[], string?, boolean?, boolean?] | null
export function commands(menus: [string, unknown[]][]) {
  const out: { path: string; run(): void; disabled: boolean; checked?: boolean }[] = []
  const walk = (items: unknown[], above: string) => {
    for (const item of items as Entry[]) {
      if (!item) continue
      const [label, run, , disabled, checked] = item
      const path = `${above} > ${label}`
      if (BLOCKED.test(path)) continue
      if (Array.isArray(run)) { if (!disabled) walk(run, path) } else out.push({ path, run, disabled: !!disabled, checked })
    }
  }
  for (const [name, items] of menus) walk(items, name)
  return out
}
const MASK: Record<string, Rule> = {
  shape: ['linear', 'circle', 'rect'], x: [-0.5, 1.5], y: [-0.5, 1.5], feather: [0, 1], invert: 'bool', w: [0, 2], h: [0, 2], round: [0, 1], angle: [-180, 180],
}

const number = (v: unknown, name: string) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`${name} must be a number`)
  return v
}

export async function runTool(editor: Editor, name: string, args: Record<string, any>): Promise<unknown> {
  const p = editor.project()
  const clip = (id: unknown) => {
    const found = p.clips.find((c) => c.id === id)
    if (!found) throw new Error(`No clip ${id} on the open timeline`)
    return found
  }
  const picked = () => {
    if (!Array.isArray(args.clipIds) || !args.clipIds.length) throw new Error('clipIds is required')
    args.clipIds.forEach(clip)
    return new Set<string>(args.clipIds)
  }
  const track = () => {
    const found = p.tracks.find((t) => t.id === args.trackId)
    if (!found) throw new Error(`No layer ${args.trackId}`)
    return found
  }
  const asset = () => {
    const found = p.assets.find((a) => a.id === args.assetId)
    if (!found) throw new Error(`No asset ${args.assetId}`)
    return found
  }
  const setClips = (clips: Clip[]) => editor.apply({ ...p, clips })
  const sourceLength = (x: Clip) => {
    const a = p.assets.find((y) => y.id === x.assetId)
    return x.graphic || a!.image ? 1e6 : a!.duration
  }
  const together = () => new Set(linked(p.clips, clip(args.clipId).id))
  const edge = () => {
    if (args.edge !== 'in' && args.edge !== 'out') throw new Error('edge must be in or out')
    return args.edge as 'in' | 'out'
  }
  const text = (v: unknown, name: string) => {
    if (typeof v !== 'string') throw new Error(`${name} must be text`)
    return v
  }
  const fraction = (v: unknown, fallback: number) => (v === undefined ? fallback : Math.max(0, Math.min(1, number(v, 'position or size'))))
  const hex = (v: unknown) => {
    if (typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v)) throw new Error('color must be #rrggbb')
    return v
  }
  const assetIds = () => {
    if (!Array.isArray(args.assetIds) || !args.assetIds.every((id) => p.assets.some((a) => a.id === id))) throw new Error('Unknown assetIds')
    return new Set<string>(args.assetIds)
  }
  const timeline = () => {
    if (!p.timelines.some((s) => s.id === args.id)) throw new Error(`No timeline ${args.id}`)
    return args.id as string
  }

  const place = (base: Project, list: Project['assets']) => {
    const long = args.duration === undefined ? 0 : Math.max(0.1, number(args.duration, 'duration'))
    const next = dropAt(base, list.map((a) => (long ? { ...a, duration: a.image ? long : Math.min(a.duration, long) } : a)), Math.max(0, number(args.start, 'start')))
    const ids = new Set(next.clips.filter((c) => !base.clips.some((o) => o.id === c.id)).map((c) => c.id))
    const volume = args.volume === undefined ? null : fraction(args.volume, 1)
    const filled = args.fill === true
    editor.apply(volume === null && !filled ? next : { ...next, clips: next.clips.map((c) => (ids.has(c.id) ? { ...c, ...(volume !== null && { volume }), ...(filled && { fx: { ...c.fx, fit: 'fill' as const } }) } : c)) })
    return { clipIds: [...ids] }
  }
  if (SMART.includes(name)) return runSmart(editor, name, args)
  switch (name) {
    case 'get_project': {
      const [width, height] = frameSize(p)
      return {
        playhead: editor.time(), duration: duration(p.clips), frame: { width, height },
        timelines: p.timelines.map((s) => ({ id: s.id, name: s.name, active: s.id === p.active })),
        folders: p.folders,
        assets: p.assets.map(({ thumb, url, ...a }) => a),
        tracks: p.tracks.map((t) => ({ ...t, live: live(p.tracks, t) })),
        clips: p.clips, captions: captions(p),
      }
    }
    case 'import_media': {
      if (!Array.isArray(args.paths) || !args.paths.every((x) => typeof x === 'string')) throw new Error('paths is required')
      const before = new Set(p.clips.map((c) => c.id))
      const message = await editor.importFiles(args.paths)
      if (args.start === undefined) return { message }
      // Placed at a time: on a free layer, so nothing already there is cut.
      const now = editor.project()
      // By path: the studio, and a file already in the project, put nothing on the timeline by themselves.
      const fresh = args.paths.flatMap((path: string) => now.assets.find((a) => a.path === path) ?? [])
      return { message, ...place({ ...now, clips: now.clips.filter((c) => before.has(c.id)) }, fresh) }
    }
    case 'add_clip': {
      const a = asset()
      if (args.trackId && track().kind !== a.kind) throw new Error(`That layer does not take ${a.kind}`)
      if (args.start !== undefined && !args.trackId) return place(p, [a])
      const added = insert(p, a, args.trackId, args.start === undefined ? undefined : Math.max(0, number(args.start, 'start')))
      editor.apply({ ...p, ...move(added.clips, p.tracks, added.ids, 0, { video: 0, audio: 0 }) })
      return { clipIds: [...added.ids] }
    }
    case 'cut':
      return setClips(cut(p.clips, number(args.time, 'time'), args.clipIds?.length ? picked() : null))
    case 'delete_clips':
      return setClips(remove(p.clips, picked(), !!args.ripple))
    case 'move_clips': {
      const ids = picked()
      const first = clip(args.clipIds[0])
      const kind = p.tracks.find((t) => t.id === first.track)!.kind
      const lanes = p.tracks.filter((t) => t.kind === kind).map((t) => t.id)
      let rows = 0
      if (args.trackId) {
        if (track().kind !== kind) throw new Error(`That layer does not take ${kind}`)
        rows = lanes.indexOf(args.trackId) - lanes.indexOf(first.track)
      }
      const dt = args.start === undefined ? 0 : number(args.start, 'start') - first.start
      return editor.apply({ ...p, ...move(p.clips, p.tracks, ids, dt, { video: kind === 'video' ? rows : 0, audio: kind === 'audio' ? rows : 0 }) })
    }
    case 'trim_clip': {
      const c = clip(args.clipId)
      const ids = new Set(linked(p.clips, c.id))
      let next = p.clips
      if (args.in !== undefined) next = trim(next, ids, 'in', (number(args.in, 'in') - c.in) / (c.speed ?? 1), sourceLength)
      if (args.out !== undefined) next = trim(next, ids, 'out', (number(args.out, 'out') - c.out) / (c.speed ?? 1), sourceLength)
      return setClips(next)
    }
    case 'set_clips': {
      const ids = picked()
      if (args.color !== undefined) hex(args.color)
      const volume = args.volume === undefined ? undefined : Math.max(0, Math.min(1, number(args.volume, 'volume')))
      const styled = p.clips.map((c) => (ids.has(c.id) ? { ...c, ...(volume !== undefined && { volume }), ...(args.color && { color: args.color }) } : c))
      return setClips(args.speed === undefined ? styled : setSpeed(styled, ids, number(args.speed, 'speed')))
    }
    case 'set_track': {
      const t = track()
      const change = Object.fromEntries(['muted', 'hidden', 'solo'].filter((k) => typeof args[k] === 'boolean').map((k) => [k, args[k]]))
      return editor.apply({ ...p, tracks: p.tracks.map((x) => (x === t ? { ...x, ...change } : x)) })
    }
    case 'new_timeline':
      return editor.apply(addTimeline(p, typeof args.name === 'string' ? args.name : undefined))
    case 'switch_timeline':
      if (!p.timelines.some((s) => s.id === args.id)) throw new Error(`No timeline ${args.id}`)
      return editor.apply(openTimeline(p, args.id))
    case 'seek':
      return editor.seek(number(args.time, 'time'))
    case 'undo':
      return editor.undo()
    case 'transcribe':
      await editor.transcribe(asset().id, { translate: args.translate === true, captions: args.captions !== false, engine: typeof args.engine === 'string' ? args.engine : undefined })
      return { words: editor.project().words[args.assetId] }
    case 'remove_background':
      await editor.removeBackground(clip(args.clipId).id)
      return { clips: editor.project().clips }
    case 'export': {
      const plan = renderPlan(p)
      if (!plan.duration) throw new Error('The timeline is empty')
      if (typeof args.path !== 'string' || !args.path) throw new Error('path is required')
      return { saved: await window.api.export(await exportPlan(plan), args.path) }
    }
    case 'ripple_trim':
      return setClips(ripple(p.clips, together(), edge(), number(args.delta, 'delta'), sourceLength))
    case 'roll_edit':
      return setClips(roll(p.clips, together(), edge(), number(args.delta, 'delta'), sourceLength))
    case 'slip':
      return setClips(slip(p.clips, together(), number(args.delta, 'delta'), sourceLength))
    case 'slide':
      return setClips(slide(p.clips, together(), number(args.delta, 'delta'), sourceLength))
    case 'add_graphic': {
      if (args.type === 'adjustment') {
        const made = addGraphic(p, ADJUSTMENT, args.start === undefined ? editor.time() : Math.max(0, number(args.start, 'start')), args.duration === undefined ? 5 : Math.max(0.1, number(args.duration, 'duration')))
        editor.apply(made.project)
        return { clipId: made.id }
      }
      if (!['text', 'rect', 'ellipse', 'polygon', 'triangle', 'star', 'path'].includes(args.type)) throw new Error('Unknown graphic type')
      const points = args.type === 'path' ? (Array.isArray(args.points) ? args.points : []).map((q: unknown[]) => [fraction(q?.[0], 0), fraction(q?.[1], 0)] as [number, number]) : undefined
      if (points && points.length < 2) throw new Error('path needs at least two points')
      const graphic: Graphic = {
        type: args.type, x: fraction(args.x, 0.5), y: fraction(args.y, 0.5), w: fraction(args.w, 0.4), h: fraction(args.h, 0.2),
        size: fraction(args.size, args.type === 'text' ? 0.08 : 0.012), color: args.color === undefined ? '#ffffff' : hex(args.color),
        ...(args.type === 'text' && { text: args.text === undefined ? 'Text' : text(args.text, 'text'), vertical: !!args.vertical }),
        ...(points && { points }),
        ...(args.type === 'text' && args.box && { box: true }),
        ...(args.type === 'text' && args.look !== undefined && args.look !== '' && { look: styleId(args.look) }),
      }
      // `below`: a new layer right under that clip's, so words sit behind a cut-out person.
      let base = p, onto: string | undefined
      if (args.below !== undefined) {
        const over = clip(args.below)
        const at = args.start === undefined ? editor.time() : Math.max(0, number(args.start, 'start'))
        const to = at + (args.duration === undefined ? 5 : number(args.duration, 'duration'))
        const i = p.tracks.findIndex((t) => t.id === over.track) + 1
        // The layer already under it is used when it is free then, so layers do not pile up.
        const under = p.tracks[i]?.kind === 'video' && !p.clips.some((c) => c.track === p.tracks[i].id && c.start < to && c.start + (c.out - c.in) / (c.speed ?? 1) > at) ? p.tracks[i] : undefined
        const lane = under ?? newTrack(p.tracks, 'video')
        const tracks = [...p.tracks]
        if (!under) tracks.splice(i, 0, lane)
        base = { ...p, tracks }
        onto = lane.id
      }
      const added = addGraphic(base, graphic, args.start === undefined ? editor.time() : Math.max(0, number(args.start, 'start')),
        args.duration === undefined ? 5 : Math.max(0.1, number(args.duration, 'duration')), onto)
      editor.apply(added.project)
      return { clipId: added.id }
    }
    case 'edit_graphic': {
      const c = clip(args.clipId)
      if (!c.graphic) throw new Error('That clip is not text or a shape')
      const g = { ...c.graphic }
      for (const k of ['x', 'y', 'w', 'h', 'size'] as const) g[k] = fraction(args[k], g[k])
      if (args.color !== undefined) g.color = hex(args.color)
      if (args.text !== undefined) g.text = text(args.text, 'text')
      if (args.font !== undefined) g.font = text(args.font, 'font')
      if (args.look !== undefined) { g.look = args.look === '' ? undefined : styleId(args.look); g.tuned = undefined }
      if (g.look && (args.font !== undefined || args.color !== undefined)) g.tuned = { ...g.tuned, ...(args.font !== undefined && { font: g.font }), ...(args.color !== undefined && { color: g.color }) }
      for (const k of ['box', 'bold', 'italic', 'underline', 'caps'] as const) if (typeof args[k] === 'boolean') g[k] = args[k]
      if (args.align !== undefined) {
        if (!['left', 'center', 'right'].includes(args.align)) throw new Error('align must be left, center or right')
        g.align = args.align
      }
      if (args.scale !== undefined) g.scale = Math.max(0.01, Math.min(20, number(args.scale, 'scale')))
      if (args.rotation !== undefined) g.rotation = number(args.rotation, 'rotation')
      if (args.opacity !== undefined) g.opacity = fraction(args.opacity, 1)
      if (args.stroke !== undefined) g.stroke = args.stroke ? { color: hex(args.stroke), width: 0.07 } : null
      if (args.background !== undefined) g.background = args.background ? hex(args.background) : null
      if (args.shadow !== undefined) g.shadow = args.shadow ? hex(args.shadow) : null
      return setClips(p.clips.map((x) => (x === c ? { ...x, graphic: g } : x)))
    }
    case 'edit_caption':
      asset()
      return editor.apply(editWord(p, args.assetId, number(args.index, 'index'), text(args.text, 'text')))
    case 'add_template': {
      const props = args.props && typeof args.props === 'object' ? args.props as Record<string, unknown> : {}
      const clipId = await editor.template(text(args.id, 'id'), props, args.start === undefined ? undefined : Math.max(0, number(args.start, 'start')))
      return { clipId }
    }
    case 'apply_effect': {
      const kind = text(args.kind, 'kind') as Stock
      if (!Object.hasOwn(STOCK, kind)) throw new Error('Unknown kind.')
      const made = applyStock(p, new Set<string>(Array.isArray(args.clipIds) ? args.clipIds.map(String) : []), editor.time(), kind, String(args.name ?? ''))
      if (!made) throw new Error('No clip it can go on, or an unknown name.')
      return editor.apply(made)
    }
    case 'caption_format': {
      const mode = text(args.mode, 'mode') as CaptionFormat['mode']
      if (!FORMATS.some(([v]) => v === mode)) throw new Error('Unknown mode.')
      return editor.apply({ ...p, captionFormat: { mode, words: Number(args.words) || 2, chars: Number(args.chars) || 32, exact: true } })
    }
    case 'captions_to_text': {
      const row = args.row === undefined ? null : number(args.row, 'row')
      const made = captionsToText(p, new Set(captions(p, true).filter((w) => row === null || w.row === row).map((w) => `${w.asset}:${w.index}`)))
      editor.apply(made.project)
      return { clipIds: [...made.ids] }
    }
    case 'set_transform': {
      const ids = picked()
      const set = (k: string, low: number, high: number) => (args[k] === undefined ? {} : { [k]: Math.max(low, Math.min(high, number(args[k], k))) })
      const crop = ['cropLeft', 'cropTop', 'cropRight', 'cropBottom'].map((k) => (args[k] === undefined ? undefined : Math.max(0, Math.min(0.45, number(args[k], k)))))
      return setClips(p.clips.map((c) => {
        if (!ids.has(c.id) || c.graphic) return c
        const was = c.fx?.crop ?? { l: 0, t: 0, r: 0, b: 0 }
        return { ...c, fx: {
          ...c.fx, ...set('x', -2, 3), ...set('y', -2, 3), ...set('scale', 0.01, 20), ...set('rotation', -3600, 3600), ...set('opacity', 0, 1),
          ...(crop.some((v) => v !== undefined) && { crop: { l: crop[0] ?? was.l, t: crop[1] ?? was.t, r: crop[2] ?? was.r, b: crop[3] ?? was.b } }),
        } }
      }))
    }
    case 'move_caption':
      asset()
      return editor.apply(setWordRow(p, args.assetId, number(args.index, 'index'), Math.max(0, Math.min(9, Math.round(number(args.row, 'row'))))))
    case 'burn_captions': {
      const look = captionLookOf(styleId(args.look))!
      const words = (Array.isArray(args.words) ? args.words : []).map((w: Record<string, unknown>) => ({ text: text(w?.text, 'words.text'), start: number(w.start, 'words.start'), end: number(w.end, 'words.end'), row: 0 }))
      if (!words.length) throw new Error('words is required')
      const [probed] = await window.api.probe([text(args.video, 'video')])
      if (!probed || probed.kind !== 'video') throw new Error('video must be a video file')
      const a = await metadata(probed as Probed)
      const [width, height] = [a.width - (a.width % 2), a.height - (a.height % 2)]
      const own = look as { place?: { x: number; y: number }; accent?: { family: string }; parts?: { face?: { family: string } }[] }
      // The look's fonts have to be in before the canvas draws with them.
      const families = [look.fontFamily, own.accent?.family, ...(own.parts ?? []).map((q) => q.face?.family)].filter(Boolean)
      await Promise.all(families.flatMap((f) => ['', 'italic '].map((s) => document.fonts.load(`${s}${look.fontWeight} 40px "${f}"`).catch(() => []))))
      const spot = { x: 0.5, y: fraction(args.y, own.place?.y ?? 0.75), size: fraction(args.size, 0.075), look: look.id }
      const whole = { path: a.path, in: 0, out: a.duration, start: 0, speed: 1 }
      const saved = await window.api.export({ width, height, duration: a.duration, fps: 30, rate: 48000, colour: 'rec709', scaling: 'fit', video: [{ ...whole, volume: 0 }], audio: a.hasAudio ? [{ ...whole, volume: 1 }] : [], captionFrames: captionFrames(words, look, () => spot, width, height) }, text(args.out, 'out'))
      return { saved }
    }
    case 'deliver_timeline': {
      const load = async (file: unknown) => {
        const [probed] = await window.api.probe([text(file, 'file')])
        if (!probed || probed.kind === 'subtitle') throw new Error(`Could not open ${file}`)
        return metadata(probed as Probed)
      }
      const video = await load(args.file)
      const sounds: (Record<string, unknown> & { asset: Awaited<ReturnType<typeof load>> })[] = []
      for (const s of (Array.isArray(args.sounds) ? args.sounds : []) as Record<string, unknown>[]) sounds.push({ ...s, asset: await load(s.file) })
      let next: Project = { ...addTimeline(editor.project(), text(args.name, 'name')), ratio: 'auto' }
      next = dropAt({ ...next, assets: [...next.assets, video] }, [video], 0)
      const list = (v: unknown) => (Array.isArray(v) ? v : []) as Record<string, unknown>[]
      for (const t of Array.isArray(args.cuts) ? args.cuts : []) next = { ...next, clips: cut(next.clips, number(t, 'cuts'), null) }
      // A zoom is its own piece of the picture, enlarged about a point, so the user can change or remove it.
      for (const z of list(args.zooms)) {
        const from = Math.max(0, number(z.start, 'zooms.start')), to = number(z.end, 'zooms.end')
        const scale = Math.max(1, Math.min(4, number(z.scale, 'zooms.scale')))
        next = { ...next, clips: cut(cut(next.clips, from, null), to, null) }
        const about = (v: unknown) => 0.5 + (0.5 - fraction(v, 0.5)) * (scale - 1)
        next = { ...next, clips: next.clips.map((c) => (c.assetId === video.id && c.start >= from - 0.02 && c.start < to - 0.02 ? { ...c, fx: { ...c.fx, scale, x: about(z.x), y: about(z.y) } } : c)) }
      }
      // Pictures and clips shown over the video, each on a layer of its own.
      for (const o of list(args.overlays)) {
        const loaded = await load(o.file)
        const asset = { ...loaded, ...(/\.webm$/i.test(String(o.file)) && { alpha: true }) }
        const long = o.duration === undefined ? asset.duration : Math.max(0.1, number(o.duration, 'overlays.duration'))
        const before = new Set(next.clips.map((c) => c.id))
        next = dropAt({ ...next, assets: [...next.assets, asset] }, [{ ...asset, duration: asset.image ? long : Math.min(asset.duration, long) }], Math.max(0, number(o.start, 'overlays.start')))
        const fx = { x: o.x === undefined ? 0.5 : fraction(o.x, 0.5), y: o.y === undefined ? 0.5 : fraction(o.y, 0.5), scale: o.scale === undefined ? 1 : Math.max(0.02, Math.min(4, number(o.scale, 'overlays.scale'))) }
        next = { ...next, clips: next.clips.map((c) => (before.has(c.id) ? c : { ...c, volume: fraction(o.volume, 0), fx: { ...c.fx, ...fx } })) }
      }
      for (const w of list(args.titles)) {
        const graphic: Graphic = {
          type: 'text', text: text(w.text, 'titles.text'), x: fraction(w.x, 0.5), y: fraction(w.y, 0.2), w: fraction(w.w, 0.8), h: fraction(w.h, 0.2), size: fraction(w.size, 0.08),
          color: w.color === undefined ? '#ffffff' : hex(w.color), ...(w.look !== undefined && w.look !== '' && { look: styleId(w.look) }),
        }
        next = addGraphic(next, graphic, Math.max(0, number(w.start, 'titles.start')), w.duration === undefined ? 3 : Math.max(0.1, number(w.duration, 'titles.duration'))).project
      }
      for (const s of sounds) {
        const long = s.duration === undefined ? s.asset.duration : Math.min(s.asset.duration, Math.max(0.1, number(s.duration, 'duration')))
        const before = new Set(next.clips.map((c) => c.id))
        next = dropAt({ ...next, assets: [...next.assets, s.asset] }, [{ ...s.asset, duration: long }], Math.max(0, number(s.start, 'start')))
        const volume = fraction(s.volume, 0.6)
        next = { ...next, clips: next.clips.map((c) => (before.has(c.id) ? c : { ...c, volume })) }
      }
      const said = args.captions as Record<string, unknown> | undefined
      if (said) {
        const look = captionLookOf(styleId(said.look))!
        const own = look as { place?: { x: number; y: number } }
        // Only what was asked for is set on the words; the rest stays the style's own.
        const style = { look: look.id, ...(said.y !== undefined && { x: own.place?.x ?? 0.5, y: fraction(said.y, 0.75) }), ...(said.size !== undefined && { size: fraction(said.size, 0.075) }) }
        const words = (Array.isArray(said.words) ? said.words : []).map((w: Record<string, unknown>) => ({ text: text(w?.text, 'words.text'), start: number(w.start, 'words.start'), end: number(w.end, 'words.end'), row: 0, style }))
        next = { ...next, captionsOff: false, words: { ...next.words, [video.id]: words } }
      }
      editor.apply(next)
      return { delivered: args.name, sounds: sounds.length, titles: list(args.titles).length, overlays: list(args.overlays).length, zooms: list(args.zooms).length }
    }
    case 'view_frame': {
      editor.seek(Math.max(0, number(args.time, 'time')))
      // Time for the video to reach the new frame.
      await new Promise((done) => setTimeout(done, 900))
      const box = document.querySelector('[data-frame]')?.getBoundingClientRect()
      if (!box?.width) throw new Error('The preview is not on screen.')
      return { rect: { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) } }
    }
    case 'list_caption_styles': {
      let nth = 0 // batches count the older styles only
      return [
        ...POSTER_LOOKS.map((l, _, __, i = l.category === 'Viral' ? -1 : nth++) => ({ id: l.id, name: l.name, batch: i < 11 ? 1 : i < 21 ? 2 : i < 32 ? 3 : i < 41 ? 4 : i < 50 ? 5 : i < 66 ? 6 : i < 80 ? 7 : 8, ...(l.category === 'Viral' && { batch: 9 }), category: l.category, goodFor: l.mood, example: l.sample, wordsPerCaption: l.wordsPerPage, needsLightFootage: !!l.light })),
        ...CAPTION_LOOKS.map((l) => ({ id: l.id, name: l.label, category: 'Classic' })),
        { id: 'plain-words', name: 'Plain words', category: 'Classic' },
      ]
    }
    case 'caption_style': {
      let next = p
      if (args.look !== undefined) {
        const look = String(args.look)
        if (look !== 'plain-words' && !captionLookOf(look)) throw new Error('Unknown caption look. See list_caption_styles.')
        const ranged = args.from !== undefined || args.to !== undefined
        const [from, to] = [args.from === undefined ? 0 : number(args.from, 'from'), args.to === undefined ? Infinity : number(args.to, 'to')]
        const keys = new Set(ranged ? captions(p, true).filter((w) => w.start < to && w.end > from).map((w) => `${w.asset}:${w.index}`) : [])
        if (ranged && !keys.size) throw new Error('No captions between from and to.')
        next = setCaptionLook(p, look === 'plain-words' ? undefined : look, keys)
        if (args.row === undefined) return editor.apply(next)
      }
      const row = Math.max(0, Math.min(9, Math.round(number(args.row, 'row'))))
      const was = captionStyle(p, row)
      return editor.apply({ ...next, captionStyle: { ...p.captionStyle, [row]: { x: fraction(args.x, was.x), y: fraction(args.y, was.y), size: fraction(args.size, was.size) } } })
    }
    case 'set_sequence': {
      const [w, h] = frameSize(p)
      const within = (v: unknown, fallback: number, min: number, max: number, name: string) =>
        v === undefined ? fallback : Math.max(min, Math.min(max, Math.round(number(v, name))))
      const resized = args.width !== undefined || args.height !== undefined
      return editor.apply({
        ...p,
        ...(resized && { ratio: `${within(args.width, w, 16, 7680, 'width') & ~1}x${within(args.height, h, 16, 7680, 'height') & ~1}` }),
        ...(['fit', 'fill'].includes(args.scaling) && { scaling: args.scaling as 'fit' }), ...(['rec709', 'srgb'].includes(args.colour) && { colour: args.colour as 'srgb' }),
        fps: within(args.fps, p.fps || 30, 1, 120, 'fps'), rate: within(args.sampleRate, p.rate || 48000, 8000, 192000, 'sampleRate'),
      })
    }
    case 'clip_action': {
      const ids = args.action === 'paste' ? new Set<string>() : picked()
      const mine = p.clips.filter((c) => ids.has(c.id))
      const at = args.time === undefined ? editor.time() : Math.max(0, number(args.time, 'time'))
      switch (args.action) {
        case 'enable': return editor.apply(patchClips(p, ids, { disabled: undefined }))
        case 'disable': return editor.apply(patchClips(p, ids, { disabled: true }))
        case 'reset_effects': return editor.apply(patchClips(p, ids, { fx: undefined }))
        case 'link': { const link = newId(); return editor.apply(patchClips(p, ids, { link })) }
        case 'unlink': return setClips(p.clips.map((c) => (ids.has(c.id) ? { ...c, link: newId() } : c)))
        case 'copy': clipboard = copy(p, ids); return { copied: clipboard.length }
        case 'paste': case 'paste_insert': {
          const made = paste(p, clipboard, at, args.action === 'paste_insert')
          editor.apply(made.project)
          return { clipIds: [...made.ids] }
        }
        case 'paste_effects': return editor.apply(pasteLook(p, ids, clipboard, 'effects'))
        case 'paste_color': return editor.apply(pasteLook(p, ids, clipboard, 'color'))
        case 'freeze_frame': {
          const c = mine.find((x) => !x.graphic && at > x.start && at < x.start + (x.out - x.in) / (x.speed ?? 1) && p.tracks.find((t) => t.id === x.track)?.kind === 'video')
          if (!c) throw new Error('time must be inside one of the given video clips')
          const still = await editor.derive(c.assetId, { type: 'frame', start: c.in + (at - c.start) * (c.speed ?? 1) })
          const made = freeze(editor.project(), c.id, at, still)
          editor.apply(made.project)
          return { clipId: made.id }
        }
        case 'reverse':
          for (const assetId of new Set(mine.filter((c) => !c.graphic && !c.forward).map((c) => c.assetId))) {
            const same = mine.filter((c) => c.assetId === assetId)
            const file = await editor.derive(assetId, { type: 'reverse', start: same[0].in, length: same[0].out - same[0].in })
            editor.apply(reverseWith(editor.project(), new Set(same.map((c) => c.id)), file))
          }
          return
        case 'restore_forward': return editor.apply(restoreForward(p, ids))
        default: throw new Error('Unknown action')
      }
    }
    case 'set_look': {
      const ids = picked()
      const look = args.settings === undefined ? {} : shaped(args.settings, LOOK, 'settings')
      const face = args.faceZoom ? { mag: 1.5, x: 0.5, y: 0.4, easeIn: 0.3, easeOut: 0.3, ...shaped(args.faceZoom, { mag: [1, 4], x: [0, 1], y: [0, 1], easeIn: [0, 2], easeOut: [0, 2] }, 'faceZoom') } : undefined
      const extra = args.other === undefined ? undefined : bag(args.other)
      return setClips(p.clips.map((c) => (ids.has(c.id) ? { ...c, fx: { ...c.fx, ...look, ...(args.faceZoom !== undefined && { face }), ...(extra && { ui: { ...c.fx?.ui, ...extra } }) } } : c)))
    }
    case 'set_color': {
      const ids = picked()
      const color = args.color === null ? undefined : shaped(args.color, COLOUR, 'color')
      return setClips(p.clips.map((c) => (ids.has(c.id) ? { ...c, fx: { ...c.fx, color: color && { ...c.fx?.color, ...color } } } : c)))
    }
    case 'set_processing': {
      const ids = picked()
      if (!args.process || typeof args.process !== 'object') throw new Error('process must be an object')
      const changes = Object.entries(args.process).map(([k, v]) => {
        if (!Object.hasOwn(PROCESS, k)) throw new Error(`Unknown process ${k}`)
        return [k, v === null ? undefined : shaped(v, PROCESS[k], k)] as const
      })
      const defaults: Record<string, object> = { stabilize: { level: 'rec', crop: true }, deflicker: { mode: 'fluorescent', strength: 5 }, interpolate: { fps: 120 }, blur: { amount: 50, blend: 0, direction: 'both' }, chroma: { color: '#00ff00', strength: 0.25, soften: 0, spill: 0.3 }, edge: { feather: 0, shrink: 0 }, stroke: { style: 'solid', color: '#ffffff', width: 4, place: 4 } }
      return setClips(p.clips.map((c) => {
        if (!ids.has(c.id) || c.graphic) return c
        const made = { ...c.fx?.process } as Record<string, unknown>
        for (const [k, v] of changes) { if (v) made[k] = { ...defaults[k], ...(made[k] as object), ...v }; else delete made[k] }
        return { ...c, fx: { ...c.fx, process: made } }
      }))
    }
    case 'set_audio': {
      const change = bag(args.settings)
      if (args.scope === 'timeline') return editor.apply({ ...p, audio: { ...p.audio, ...change } })
      if (args.scope === 'layer') {
        const t = track()
        return editor.apply({ ...p, tracks: p.tracks.map((x) => (x === t ? { ...x, audio: { ...x.audio, ...change } } : x)) })
      }
      const ids = picked()
      return setClips(p.clips.map((c) => (ids.has(c.id) ? { ...c, fx: { ...c.fx, audio: { ...c.fx?.audio, ...change } } } : c)))
    }
    case 'remove_layer': {
      const t = track()
      if (t.kind === 'video' && !p.clips.some((c) => c.track !== t.id && p.tracks.find((x) => x.id === c.track)?.kind === 'video')) throw new Error('One video layer with clips stays')
      return editor.apply({ ...p, ...removeTrack(p.tracks, p.clips, t) })
    }
    case 'list_menu_commands':
      return commands(editor.menus()).map(({ path, disabled, checked }) => ({ path, disabled, ...(checked !== undefined && { checked }) }))
    case 'menu_command': {
      const found = commands(editor.menus()).find((c) => c.path === args.path)
      if (!found) throw new Error('No such command. Call list_menu_commands.')
      if (found.disabled) throw new Error('That command is not available now (check the selection).')
      found.run()
      return { done: found.path }
    }
    case 'select_clips': {
      if (Array.isArray(args.clipIds) && !args.clipIds.length) { editor.select([]); return }
      editor.select([...picked()])
      return
    }
    case 'show_tab':
      editor.show({ ...(typeof args.library === 'string' && { library: args.library }), ...(typeof args.inspector === 'string' && { inspector: args.inspector }), ...(typeof args.viewer === 'string' && { viewer: args.viewer }) })
      return
    case 'rename_project':
      return editor.rename(text(args.name, 'name').trim().slice(0, 80))
    case 'set_mask': {
      const ids = picked()
      const mask = args.mask === null ? undefined : shaped(args.mask, MASK, 'mask')
      if (mask && !mask.shape) throw new Error('mask.shape is required')
      return setClips(p.clips.map((c) => (ids.has(c.id) ? { ...c, fx: { ...c.fx, mask: mask && { ...maskDefaults(mask.shape, frameSize(p)[0] / frameSize(p)[1]), ...mask } } } : c)))
    }
    case 'set_captions_visible':
      return editor.apply({ ...p, captionsOff: !args.visible })
    case 'set_frame':
      if (!['auto', '9:16', '16:9', '1:1', '1080x1350'].includes(args.ratio === '4:5' ? (args.ratio = '1080x1350') : args.ratio)) throw new Error('Unknown ratio')
      return editor.apply({ ...p, ratio: args.ratio })
    case 'add_layer': {
      if (args.kind !== 'video' && args.kind !== 'audio') throw new Error('kind must be video or audio')
      const made = newTrack(p.tracks, args.kind)
      editor.apply({ ...p, tracks: addTrack(p.tracks, made) })
      return { trackId: made.id }
    }
    case 'rename_timeline': {
      const id = timeline()
      return editor.apply({ ...p, timelines: p.timelines.map((s) => (s.id === id ? { ...s, name: text(args.name, 'name') } : s)) })
    }
    case 'delete_timeline':
      return editor.apply(deleteTimeline(p, timeline()))
    case 'create_folder': {
      const id = newId()
      editor.apply({ ...p, folders: [...p.folders, { id, name: text(args.name, 'name') }] })
      return { folderId: id }
    }
    case 'move_to_folder': {
      const moving = assetIds()
      if (args.folderId && !p.folders.some((f) => f.id === args.folderId)) throw new Error('No such folder')
      return editor.apply({ ...p, assets: p.assets.map((a) => (moving.has(a.id) ? { ...a, folder: args.folderId || undefined } : a)) })
    }
    case 'remove_assets':
      return editor.apply(removeAssets(p, assetIds()))
    default:
      throw new Error(`Unknown tool ${name}`)
  }
}
