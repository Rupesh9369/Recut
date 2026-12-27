// Keyframes: how a value changes over a clip. The preview, the export and the graph editor all use this file.
// A key's time is a time in the source file, so trimming and splitting keep it on the same picture.
import type { Clip, Fx } from './timeline.ts'

export type Ease = 'linear' | 'ease' | 'in' | 'out' | 'hold' | [number, number, number, number] // the last is a bezier
export type Key = { t: number; v: number; e?: Ease } // `e` shapes the way from this key to the next
export type Prop = 'x' | 'y' | 'z' | 'scale' | 'rotation' | 'rx' | 'ry' | 'opacity' | 'volume'
export type Keys = Partial<Record<Prop, Key[]>>

export const DEFAULTS: Record<Prop, number> = { x: 0.5, y: 0.5, z: 0, scale: 1, rotation: 0, rx: 0, ry: 0, opacity: 1, volume: 1 }
export const EASES: Record<string, [number, number, number, number]> = { linear: [0, 0, 1, 1], ease: [0.42, 0, 0.58, 1], in: [0.42, 0, 1, 1], out: [0, 0, 0.58, 1] }
const NEAR = 1 / 60

export const bezierOf = (e: Ease | undefined) => (Array.isArray(e) ? e : EASES[e ?? 'linear'] ?? EASES.linear)

// How far along the value is when this much of the time has passed.
export function eased(e: Ease | undefined, u: number) {
  if (e === 'hold') return 0
  const [x1, y1, x2, y2] = bezierOf(e)
  if (x1 === y1 && x2 === y2) return u
  const at = (a: number, b: number, p: number) => 3 * a * p * (1 - p) ** 2 + 3 * b * p * p * (1 - p) + p ** 3
  let lo = 0
  let hi = 1
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2
    if (at(x1, x2, mid) < u) lo = mid
    else hi = mid
  }
  return at(y1, y2, (lo + hi) / 2)
}

export function valueAt(keys: Key[], s: number) {
  if (s <= keys[0].t) return keys[0].v
  const i = keys.findIndex((k) => k.t > s)
  if (i < 0) return keys[keys.length - 1].v
  const [a, b] = [keys[i - 1], keys[i]]
  return a.v + (b.v - a.v) * eased(a.e, (s - a.t) / (b.t - a.t))
}

export const sourceTime = (c: Clip, t: number) => c.in + (t - c.start) * (c.speed ?? 1)
export const timelineTime = (c: Clip, s: number) => c.start + (s - c.in) / (c.speed ?? 1)

export const staticValue = (c: Clip, prop: Prop) => (prop === 'volume' ? c.volume : (c.fx?.[prop] ?? DEFAULTS[prop]))
export const valueOf = (c: Clip, prop: Prop, t: number) => {
  const keys = c.fx?.keys?.[prop]
  return keys?.length ? valueAt(keys, sourceTime(c, t)) : staticValue(c, prop)
}

// The clip's settings as they are at timeline time `t`.
export function fxAt(c: Clip, t: number): Fx | undefined {
  const keys = c.fx?.keys
  if (!keys) return c.fx
  const s = sourceTime(c, t)
  const now = Object.fromEntries(Object.entries(keys).filter(([p, k]) => p !== 'volume' && k?.length).map(([p, k]) => [p, valueAt(k!, s)]))
  return { ...c.fx, ...now }
}

const tidy = (keys: Keys): Keys | undefined => {
  const kept = Object.fromEntries(Object.entries(keys).filter(([, k]) => k?.length))
  return Object.keys(kept).length ? kept : undefined
}
// An animated property has no plain setting beside its keys.
export const withKeys = (c: Clip, prop: Prop, list: Key[] | undefined): Clip => {
  const fx: Fx = { ...c.fx, keys: tidy({ ...c.fx?.keys, [prop]: list && [...list].sort((a, b) => a.t - b.t) }) }
  if (list?.length && prop !== 'volume') delete fx[prop]
  return { ...c, fx }
}

// Changes settings at time `t`: an animated property gets a key there, the rest are set as usual; `undefined` also takes keys away.
export function setFx(c: Clip, change: Fx, t: number): Clip {
  const now = fxAt(c, t)
  let out = c
  for (const [name, value] of Object.entries(change)) {
    const prop = name as Prop
    if (name in DEFAULTS && out.fx?.keys?.[prop]?.length) {
      if (value === undefined) out = withKeys(out, prop, undefined)
      else if (value !== now?.[name as keyof Fx]) out = put(out, prop, value as number, t)
    } else out = { ...out, fx: { ...out.fx, [name]: value } }
  }
  return out
}

export const keyAt = (c: Clip, prop: Prop, t: number) => c.fx?.keys?.[prop]?.find((k) => Math.abs(k.t - sourceTime(c, t)) < NEAR * (c.speed ?? 1))

// A new value: a key at this moment if the property is animated (or `add` asks for one), else the plain setting.
export function put(c: Clip, prop: Prop, v: number, t: number, add = false): Clip {
  const list = c.fx?.keys?.[prop]
  if (!list?.length && !add) return prop === 'volume' ? { ...c, volume: v } : { ...c, fx: { ...c.fx, [prop]: v } }
  const here = keyAt(c, prop, t)
  const next = here ? (list ?? []).map((k) => (k === here ? { ...k, v } : k)) : [...(list ?? []), { t: Math.round(sourceTime(c, t) * 1000) / 1000, v, e: 'ease' as Ease }]
  return withKeys(c, prop, next)
}

// The diamond button: adds a key here, or takes away the one that is here.
export function toggleKey(c: Clip, prop: Prop, t: number): Clip {
  const here = keyAt(c, prop, t)
  if (!here) return put(c, prop, valueOf(c, prop, t), t, true)
  const rest = c.fx!.keys![prop]!.filter((k) => k !== here)
  // The last key taken away leaves its value behind.
  const kept = withKeys(c, prop, rest)
  return rest.length ? kept : prop === 'volume' ? { ...kept, volume: here.v } : { ...kept, fx: { ...kept.fx, [prop]: here.v } }
}

// Timeline time of the key before (-1) or after (1) `t`.
export function nextKey(c: Clip, prop: Prop, t: number, dir: 1 | -1): number | null {
  const times = (c.fx?.keys?.[prop] ?? []).map((k) => timelineTime(c, k.t)).filter((x) => (dir > 0 ? x > t + NEAR : x < t - NEAR))
  return times.length ? (dir > 0 ? Math.min(...times) : Math.max(...times)) : null
}

// Every key moved to where `map` puts its time (a speed ramp changes what time a picture is at).
export const remapKeys = (keys: Keys | undefined, map: (s: number) => number): Keys | undefined =>
  keys && (Object.fromEntries(Object.entries(keys).map(([p, list]) => [p, list!.map((k) => ({ ...k, t: Math.round(map(k.t) * 1000) / 1000 }))])) as Keys)

// Points of a line that can go without moving it more than `tolerance` in any column after the first (time).
export function thin(rows: number[][], tolerance: number): number[][] {
  if (rows.length < 3) return rows
  const out = [rows[0]]
  let from = 0
  for (let to = 2; to < rows.length; to++) {
    const [a, b] = [rows[from], rows[to]]
    for (let i = from + 1; i < to; i++) {
      const u = (rows[i][0] - a[0]) / (b[0] - a[0])
      if (rows[i].some((v, k) => k && Math.abs(a[k] + (b[k] - a[k]) * u - v) > tolerance)) {
        out.push(rows[(from = to - 1)])
        break
      }
    }
  }
  out.push(rows[rows.length - 1])
  return out
}

// Where the corners of a picture land: top left, top right, bottom left, bottom right, in frame pixels.
// The same sum as CSS `perspective(2H) translateZ rotateX rotateY rotate scale` round the middle of the picture.
export type Box = { left: number; right: number; top: number; bottom: number } // its visible part, measured from the middle
export function corners(box: Box, W: number, H: number, v: { x: number; y: number; z: number; sx: number; sy: number; rz: number; rx: number; ry: number }) {
  const P = 2 * H
  const [a, b, c] = [v.rx, v.ry, v.rz].map((d) => (d * Math.PI) / 180)
  return [[box.left, box.top], [box.right, box.top], [box.left, box.bottom], [box.right, box.bottom]].flatMap(([lx, ly]) => {
    const [px, py] = [lx * v.sx, ly * v.sy]
    const [x1, y1] = [px * Math.cos(c) - py * Math.sin(c), px * Math.sin(c) + py * Math.cos(c)]
    const [x2, z2] = [x1 * Math.cos(b), -x1 * Math.sin(b)]
    const [y3, z3] = [y1 * Math.cos(a) - z2 * Math.sin(a), y1 * Math.sin(a) + z2 * Math.cos(a)]
    const f = P / Math.max(P * 0.05, P - z3 - v.z * H)
    return [v.x * W + x2 * f, v.y * H + y3 * f]
  })
}

// The CSS for the depth part of the same sum; nothing when the picture is flat.
export const css3d = (fx: Fx | undefined, W: number, H: number) =>
  fx?.z || fx?.rx || fx?.ry ? `perspective(${(200 * H) / W}cqw) translateZ(${((fx.z ?? 0) * H * 100) / W}cqw) rotateX(${fx.rx ?? 0}deg) rotateY(${fx.ry ?? 0}deg) ` : ''

export const animated = (fx: Fx | undefined) => !!(fx && (fx.z || fx.rx || fx.ry || Object.keys(fx.keys ?? {}).some((p) => p !== 'volume')))
