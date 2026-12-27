// Colour grading, chroma key and masks. The preview (SVG filter, CSS mask) and the export (ffmpeg) get the same numbers.
import type { Fx } from './timeline'
import type { Colour } from './grade'

export type { Colour }
// x, y, w, h and points are fractions of the picture. A linear mask runs `len` picture heights in the direction `angle` (0 = downwards).
export type Mask = {
  shape: 'linear' | 'circle' | 'rect' | 'text' | 'pen'; x: number; y: number; feather: number; invert?: boolean
  w?: number; h?: number; round?: number; angle?: number; len?: number; stops?: [number, number][]; text?: string
  points?: [number, number, number?][]; closed?: boolean; stroke?: { color: string; width: number }
}
export const LOOKS: Record<string, Colour> = {
  Natural: {},
  Cinematic: { contrast: 1.15, saturation: 0.9, temperature: -0.15, shadows: 0.1, highlights: -0.15 },
  'Teal & orange': { lift: '#6a8a94', liftLevel: 0.6, gain: '#98806c', gainLevel: 0.6, contrast: 1.1, saturation: 1.1 },
  'Golden hour': { temperature: 0.45, exposure: 0.15, saturation: 1.15, highlights: -0.1 },
  'Cold night': { temperature: -0.55, exposure: -0.35, saturation: 0.8, contrast: 1.1 },
  Punchy: { contrast: 1.25, saturation: 1.35 },
  'Soft fade': { fade: 0.55, contrast: 0.92, saturation: 0.85 },
  Noir: { saturation: 0, contrast: 1.4, brightness: -0.03 },
}

const clamp = (v: number) => Math.max(0, Math.min(1, v))
const round = (v: number) => Math.round(v * 10000) / 10000

// Alpha row for keying a green or blue screen: the more the key colour stands out, the more see-through.
export function keyRow(key: Fx['key']): [number, number, number] | null {
  if (!key) return null
  const k = 2 * Math.max(0, Math.min(1, key.strength))
  return key.color === 'blue' ? [round(k / 2), round(k / 2), round(-k)] : [round(k / 2), round(-k), round(k / 2)]
}

// A pen shape still being drawn hides nothing.
const ready = (m: Mask | undefined): m is Mask => !!m && (m.shape !== 'pen' || (!!m.closed && (m.points?.length ?? 0) > 2))
export const masked = (fx: Fx | undefined) => !!(fx?.radius || ready(fx?.mask))

// A new mask of a shape; `aspect` is the picture's width over its height, so a circle starts round.
export function maskDefaults(shape: Mask['shape'], aspect: number): Mask {
  const base = { shape, x: 0.5, y: 0.5, feather: 0 }
  if (shape === 'linear') return { ...base, angle: 0, len: 1, stops: [[0, 1], [1, 0]] }
  if (shape === 'circle') return { ...base, w: 0.6 / aspect, h: 0.6, feather: 0.3 }
  if (shape === 'rect') return { ...base, w: 0.6, h: 0.6, round: 0, feather: 0.3 }
  if (shape === 'text') return { ...base, h: 0.3, text: 'TEXT' }
  return { ...base, points: [], closed: false }
}

// The pen path as bezier steps: [control, control, end] from each point to the next. A smooth point bends the line through it.
export function curves(points: [number, number, number?][], closed: boolean): number[][] {
  const n = points.length
  const tangent = (i: number) => (points[i][2] ? [0, 1].map((k) => (points[(i + 1) % n][k]! - points[(i + n - 1) % n][k]!) / 6) : [0, 0])
  return points.slice(0, closed ? n : n - 1).map((a, i) => {
    const b = points[(i + 1) % n]
    const [from, to] = [tangent(i), tangent((i + 1) % n)]
    return [a[0] + from[0], a[1] + from[1], b[0] - to[0], b[1] - to[1], b[0], b[1]]
  })
}

// Where a picture sits in the frame, and the way there and back for the on-screen mask handles.
export type Placed = { cx: number; cy: number; w: number; h: number; sx: number; sy: number; angle: number }
export function toFrame(p: Placed, u: number, v: number): [number, number] {
  const [x, y, c, s] = [(u - 0.5) * p.w * p.sx, (v - 0.5) * p.h * p.sy, Math.cos(p.angle), Math.sin(p.angle)]
  return [p.cx + x * c - y * s, p.cy + x * s + y * c]
}
export function toPicture(p: Placed, X: number, Y: number): [number, number] {
  const [dx, dy, c, s] = [X - p.cx, Y - p.cy, Math.cos(p.angle), Math.sin(p.angle)]
  return [(dx * c + dy * s) / (p.w * p.sx) + 0.5, (dy * c - dx * s) / (p.h * p.sy) + 0.5]
}

const layer = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: w, height: h })

function outline(m: Mask, w: number, h: number): Path2D {
  const path = new Path2D()
  const [x, y, mw, mh] = [m.x * w, m.y * h, m.w! * w, m.h! * h]
  if (m.shape === 'circle') path.ellipse(x, y, mw / 2, mh / 2, 0, 0, 2 * Math.PI)
  else if (m.shape === 'rect') path.roundRect(x - mw / 2, y - mh / 2, mw, mh, (m.round ?? 0) * Math.min(mw, mh))
  else {
    const points = m.points!
    path.moveTo(points[0][0] * w, points[0][1] * h)
    for (const [a, b, c, d, e, f] of curves(points, true)) path.bezierCurveTo(a * w, b * h, c * w, d * h, e * w, f * h)
    path.closePath()
  }
  return path
}

// Fills or strokes the letters of a text mask.
function letters(ctx: CanvasRenderingContext2D, m: Mask, w: number, h: number, paint: 'fillText' | 'strokeText') {
  ctx.font = `800 ${m.h! * h}px "Segoe UI", "Nirmala UI", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx[paint](m.text ?? '', m.x * w, m.y * h)
}

// The clip's see-through shape as white on transparent: rounded corners of the cropped picture, cut by the mask.
export function drawMask(w: number, h: number, fx: Fx): HTMLCanvasElement {
  const canvas = layer(w, h)
  const ctx = canvas.getContext('2d')!
  const { l = 0, t = 0, r = 0, b = 0 } = fx.crop ?? {}
  const [left, top, cw, ch] = [l * w, t * h, (1 - l - r) * w, (1 - t - b) * h]
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  ctx.roundRect(left, top, cw, ch, (fx.radius ?? 0) * Math.min(cw, ch))
  ctx.fill()
  if (!ready(fx.mask)) return canvas
  const m = { ...maskDefaults(fx.mask.shape, w / h), ...fx.mask }
  const shape = layer(w, h)
  const s = shape.getContext('2d')!
  if (m.shape === 'linear') {
    const [x, y, half, a] = [m.x * w, m.y * h, (m.len! * h) / 2, (m.angle! * Math.PI) / 180]
    const [dx, dy] = [-Math.sin(a) * half, Math.cos(a) * half]
    const fade = s.createLinearGradient(x - dx, y - dy, x + dx, y + dy)
    for (const [at, opacity] of [...m.stops!].sort((p, q) => p[0] - q[0])) fade.addColorStop(clamp(at), `rgba(255,255,255,${clamp(opacity)})`)
    s.fillStyle = fade
    s.fillRect(0, 0, w, h)
  } else {
    const soft = m.feather * Math.min(w, h) * 0.25
    s.filter = soft ? `blur(${soft / 2}px)` : 'none'
    s.fillStyle = '#fff'
    if (m.shape === 'text') letters(s, m, w, h, 'fillText')
    else s.fill(outline(m, w, h))
  }
  ctx.globalCompositeOperation = m.invert ? 'destination-out' : 'destination-in'
  ctx.drawImage(shape, 0, 0)
  return canvas
}

// The line drawn round a mask, or null when it has none. A linear mask has no edge to draw.
export function drawStroke(w: number, h: number, fx: Fx): HTMLCanvasElement | null {
  if (!ready(fx.mask) || !fx.mask.stroke || fx.mask.shape === 'linear') return null
  const m = { ...maskDefaults(fx.mask.shape, w / h), ...fx.mask }
  const canvas = layer(w, h)
  const ctx = canvas.getContext('2d')!
  ctx.strokeStyle = m.stroke!.color
  ctx.lineWidth = m.stroke!.width * Math.min(w, h)
  ctx.lineJoin = 'round'
  if (m.shape === 'text') letters(ctx, m, w, h, 'strokeText')
  else ctx.stroke(outline(m, w, h))
  return canvas
}

// Inspector sections can be switched off without losing their values.
export const SECTIONS = {
  transform: ['x', 'y', 'scale', 'stretch', 'rotation', 'fit', 'flipX', 'flipY'],
  crop: ['crop'], composite: ['blend', 'opacity', 'radius'], mask: ['mask'], key: ['key'],
} as const
// Which colour settings each Color-tab section holds.
const COLOUR_PARTS: Record<string, (k: string) => boolean> = {
  basic: (k) => /^(exposure|brightness|contrast|pivot|lumMix|temperature|tint|saturation|highlights|shadows|clarity|fade|adjBlend|subSat|richness|skinBias|bleach|rolloff|split\w*)$/.test(k),
  wheels: (k) => /^(lift|gamma|gain|offset)/.test(k), curves: (k) => /^c\d$|^curve\./.test(k), mixer: (k) => k.startsWith('mix.'),
  creative: (k) => /^(lut|look|blend|lookContrast|lookSat)$/.test(k), match: (k) => k === 'match', film: (k) => /^(grain|halation|vignette)$/.test(k),
}

export function active(fx: Fx | undefined): Fx | undefined {
  if (!fx?.off?.length) return fx
  const out: Record<string, unknown> = { ...fx, color: fx.color && { ...fx.color } }
  for (const name of fx.off) {
    for (const key of SECTIONS[name as keyof typeof SECTIONS] ?? []) {
      delete out[key]
      if (out.keys) out.keys = { ...(out.keys as object), [key]: undefined }
    }
    const part = COLOUR_PARTS[name]
    if (part && out.color) for (const key of Object.keys(out.color as object)) if (part(key)) delete (out.color as Record<string, unknown>)[key]
    if (name === 'colour-all') delete out.color
  }
  return out as Fx
}
