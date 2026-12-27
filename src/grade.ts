// Every colour control as one pure sum: a colour in, a colour out. The preview and the export both use it as a 3D LUT.
// Clarity, sharpness, grain, halation and vignette need neighbouring pixels, so they are returned apart (`spatial`).
import { parseCube, type CubeLut } from './occ/fx/cube.ts'
import type { Mask } from './look'

export type Local = { colour: Colour; mask?: Mask; hidden?: boolean; key?: boolean; keyColor?: string }
// Numbers are stored under flat names; a few settings are words or JSON.
export type Colour = { [name: string]: number | string | Local[] | undefined; locals?: Local[] }

export const BANDS: [string, number][] = [['Red', 0], ['Orange', 30], ['Yellow', 60], ['Green', 120], ['Aqua', 180], ['Blue', 240], ['Purple', 270], ['Magenta', 300]]
export const SIZE = 33

const clamp = (v: number) => Math.max(0, Math.min(1, v))
const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)

export function toHsl(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min
  if (!d) return [0, 0, l]
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l]
}
export function fromHsl(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h / 30 + 12) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))
  return [f(0), f(8), f(4)]
}

// Height of a curve of points at x, straight between them.
const along = (points: [number, number][], x: number) => {
  if (x <= points[0][0]) return points[0][1]
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]]
    if (x <= b[0]) return a[1] + ((b[1] - a[1]) * (x - a[0])) / Math.max(1e-6, b[0] - a[0])
  }
  return points.at(-1)![1]
}

export type Cubes = Record<string, CubeLut>
export const readCube = (text: string) => parseCube(text)
function sample(cube: CubeLut, r: number, g: number, b: number): [number, number, number] {
  const n = cube.size
  const at = [r, g, b].map((v) => { const p = clamp(v) * (n - 1); const i = Math.min(n - 2, Math.floor(p)); return [i, p - i] })
  const out: [number, number, number] = [0, 0, 0]
  for (let c = 0; c < 8; c++) {
    const [x, y, z] = [0, 1, 2].map((k) => at[k][0] + ((c >> k) & 1))
    const w = [0, 1, 2].reduce((m, k) => m * ((c >> k) & 1 ? at[k][1] : 1 - at[k][1]), 1)
    for (let k = 0; k < 3; k++) out[k] += w * cube.data[(z * n * n + y * n + x) * 3 + k]
  }
  return out
}

export const CREATIVE: Record<string, Colour> = {
  'Clean Contrast': { contrast: 1.2, saturation: 1.05 }, 'Cool Blue': { temperature: -0.4, saturation: 0.95 }, 'Deep Greens': { lift: '#6f8a72', liftLevel: 0.5, saturation: 1.1 },
  'Faded Film': { fade: 0.35, saturation: 0.85, contrast: 0.95 }, 'Golden Warmth': { temperature: 0.45, saturation: 1.1 }, 'Moody Teal': { lift: '#5f8590', liftLevel: 0.6, exposure: -0.2, contrast: 1.15 },
}
const NEUTRAL: Record<string, number> = { contrast: 1, saturation: 1, pivot: 0.435 }
// A preset mixed in by `amount`, 0 to 1.
export const mixLook = (look: Colour, amount: number): Colour => Object.fromEntries(Object.entries(look).map(([k, v]) => [k, typeof v === 'number' ? (NEUTRAL[k] ?? 0) + (v - (NEUTRAL[k] ?? 0)) * amount : v]))

// The grades a clip's settings stand for, in order: its own, then the creative LUT and preset.
export function passes(c: Colour, looks: Record<string, Colour> = {}): Colour[] {
  const n = (k: string, or: number) => (typeof c[k] === 'number' ? (c[k] as number) : or)
  const blend = n('blend', 1)
  const made: Colour[] = [c]
  for (const look of [CREATIVE[String(c.lut)], looks[String(c.look)]]) if (look) made.push(mixLook(look, blend))
  if (n('lookContrast', 1) !== 1 || n('lookSat', 1) !== 1) made.push({ contrast: n('lookContrast', 1), saturation: n('lookSat', 1) })
  return made
}

// A colour function with every setting read once. `cubes` holds the camera LUTs by name.
export function colourFn(c: Colour, cubes: Cubes = {}) {
  const num = (k: string, or = 0) => (typeof c[k] === 'number' ? (c[k] as number) : or)
  const text = (k: string) => (typeof c[k] === 'string' ? (c[k] as string) : '')
  const tint = (k: 'lift' | 'gamma' | 'gain' | 'offset') => {
    const hex = text(k)
    const level = num(`${k}Level`)
    return [0, 1, 2].map((i) => num(`${k}${'RGB'[i]}`) + num(`${k}Y`) + (hex ? (rgbOf(hex)[i] - 0.5) * level : 0))
  }
  const [lift, gamma, gain, offset] = [tint('lift'), tint('gamma'), tint('gain'), tint('offset')]
  const match = text('match') ? (JSON.parse(text('match')) as number[]) : null
  const camera = cubes[text('inputLut')]
  const space = text('space')
  const curve = (name: string): [number, number][] | null => (text(`curve.${name}`) ? JSON.parse(text(`curve.${name}`)) : null)
  const curves = ['Red', 'Green', 'Blue'].map(curve)
  const [lumCurve, hueHue, hueSat, hueLum] = [curve('Luminance'), curve('Hue vs Hue'), curve('Hue vs Sat'), curve('Hue vs Lum')]
  const mixer = BANDS.map(([name, hue]) => ({ hue, h: num(`mix.Hue.${name}`), s: num(`mix.Saturation.${name}`), l: num(`mix.Luminance.${name}`) }))
  const mixed = mixer.some((m) => m.h || m.s || m.l)
  const [exposure, brightness, contrast, pivot] = [num('exposure'), num('brightness'), num('contrast', 1), num('pivot', 0.435)]
  const [temp, tnt, sat, high, shad, fade] = [num('temperature'), num('tint'), num('saturation', 1), num('highlights'), num('shadows'), num('fade')]
  const [lumMix, subSat, rich, skin, bleach, rolloff, vib] = [num('lumMix', 100) / 100, num('subSat', 1), num('richness'), num('skinBias'), num('bleach'), num('rolloff', 0.5), num('vibrance')]
  const blend = num('adjBlend', 1)
  const split = c.split ? { dark: rgbOf(text('splitShadow') || '#2a6a8a'), light: rgbOf(text('splitHighlight') || '#d99a5b'), amount: num('splitAmount', 0.3), balance: num('splitBalance') } : null

  return (r0: number, g0: number, b0: number): [number, number, number] => {
    let v: number[] = [r0, g0, b0]
    // What the camera wrote is turned into ordinary video first.
    if (space === 'Log') v = v.map((x) => clamp((Math.pow(10, (x - 0.6) / 0.4) - 0.03) ** (1 / 2.2) || 0))
    if (camera) v = sample(camera, v[0], v[1], v[2])
    v = v.map((x, n) => {
      x = x * 2 ** exposure + brightness
      x = (x - pivot) * contrast + pivot
      return x * (n === 0 ? 1 + 0.25 * temp : n === 2 ? 1 - 0.25 * temp : 1 - 0.2 * tnt)
    })
    // Lum mix: at 100 white balance keeps the brightness; at 0 it changes it too.
    if (temp || tnt) {
      const plain = [r0, g0, b0].map((x) => (x * 2 ** exposure + brightness - pivot) * contrast + pivot)
      const move = (luma(plain[0], plain[1], plain[2]) - luma(v[0], v[1], v[2])) * lumMix
      v = v.map((x) => x + move)
    }
    v = v.map((x, n) => {
      x = clamp(x)
      x += shad * 0.6 * x * (1 - x) * (1 - x) + high * 0.6 * x * x * (1 - x)
      x += lift[n] * (1 - x)
      x = clamp(x) ** (1 / Math.max(0.1, 1 + gamma[n] * 2))
      x *= 1 + gain[n]
      x += offset[n]
      if (match) x = x * match[n] + match[3 + n]
      // The five points of the RGB curve move the tones around them.
      const at = clamp(x) * 4
      const k = Math.min(3, Math.floor(at))
      x += num(`c${k}`) * (1 - (at - k)) + num(`c${k + 1}`) * (at - k)
      return curves[n] ? along(curves[n]!, clamp(x)) : clamp(x)
    })
    let [r, g, b] = v.map(clamp)
    let l = luma(r, g, b)
    if (lumCurve) { const move = along(lumCurve, l) - l; [r, g, b] = [r, g, b].map((x) => clamp(x + move)); l = luma(r, g, b) }
    if (mixed || hueHue || hueSat || hueLum || skin) {
      let [h, s, light] = toHsl(r, g, b)
      const weight = smooth(0.02, 0.2, s)
      let dh = 0, ds = 0, dl = 0
      for (let i = 0; i < mixer.length; i++) {
        // Each band fades out towards its neighbours.
        const [prev, here, next] = [mixer[(i + 7) % 8].hue, mixer[i].hue, mixer[(i + 1) % 8].hue]
        const off = ((h - here + 540) % 360) - 180
        const reach = off < 0 ? (here - prev + 360) % 360 : (next - here + 360) % 360
        const w = Math.max(0, 1 - Math.abs(off) / reach)
        dh += w * mixer[i].h * 0.3; ds += w * mixer[i].s / 100; dl += w * mixer[i].l / 400
      }
      if (hueHue) dh += (along(hueHue, h / 360) - 0.5) * 120
      if (hueSat) ds += (along(hueSat, h / 360) - 0.5) * 2
      if (hueLum) dl += (along(hueLum, h / 360) - 0.5) * 0.5
      if (skin) dh += skin * 15 * Math.max(0, 1 - Math.abs(h - 25) / 30)
      ;[r, g, b] = fromHsl((h + dh * weight + 360) % 360, clamp(s * (1 + ds * weight)), clamp(light + dl * weight))
      l = luma(r, g, b)
    }
    // Saturation, vibrance (more on dull colours) and subtractive saturation (deeper as it gets richer).
    const chroma = Math.max(r, g, b) - Math.min(r, g, b)
    const amount = sat * (1 + vib * (1 - chroma))
    if (amount !== 1) [r, g, b] = [r, g, b].map((x) => l + (x - l) * amount)
    if (subSat !== 1 || rich) {
      const dense = 1 - (subSat - 1) * 0.35 * chroma - rich * 0.3 * chroma
      const up = subSat + rich * (1 - chroma) * 0.5
      ;[r, g, b] = [r, g, b].map((x) => (l + (x - l) * up) * dense)
    }
    if (bleach) {
      const over = (x: number) => (l < 0.5 ? 2 * x * l : 1 - 2 * (1 - x) * (1 - l))
      ;[r, g, b] = [r, g, b].map((x) => x + (over(x) - x) * bleach)
    }
    if (split) {
      const at = clamp(l + split.balance * 0.5)
      const [dark, light] = [(1 - at) ** 2 * split.amount, at ** 2 * split.amount]
      ;[r, g, b] = [r, g, b].map((x, n) => x + (split.dark[n] - 0.5) * dark + (split.light[n] - 0.5) * light)
    }
    // Fade lifts the blacks and softens the whites; rolloff says how far up the lift reaches.
    if (fade) [r, g, b] = [r, g, b].map((x) => x * (1 - 0.3 * fade) + 0.18 * fade * (1 + (rolloff - 0.5) * (1 - 2 * clamp(x))))
    return [r, g, b].map((x, n) => clamp([r0, g0, b0][n] + (x - [r0, g0, b0][n]) * blend)) as [number, number, number]
  }
}

export type Spatial = { clarity: number; sharpness: number; grain: number; halation: number; vignette: number }
export function spatialOf(c: Colour | undefined): Spatial {
  const num = (k: string, scale = 1) => (typeof c?.[k] === 'number' ? (c[k] as number) / scale : 0)
  return { clarity: num('clarity'), sharpness: num('sharpness'), grain: num('grain', 100), halation: num('halation', 100), vignette: num('vignette', 100) }
}

// The LUT as size³ RGB bytes-to-be, red fastest. Null when no colour is changed.
export function lutOf(c: Colour | undefined, cubes: Cubes = {}, size = SIZE): Float32Array | null {
  if (!c) return null
  const fn = colourFn(c, cubes)
  const data = new Float32Array(size ** 3 * 3)
  let plain = true
  for (let i = 0, b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++, i += 3) {
    const out = fn(r / (size - 1), g / (size - 1), b / (size - 1))
    data.set(out, i)
    if (plain && (Math.abs(out[0] - r / (size - 1)) > 0.002 || Math.abs(out[1] - g / (size - 1)) > 0.002 || Math.abs(out[2] - b / (size - 1)) > 0.002)) plain = false
  }
  return plain ? null : data
}
export function cubeText(data: Float32Array, size = SIZE): string {
  const rows = [`LUT_3D_SIZE ${size}`]
  for (let i = 0; i < data.length; i += 3) rows.push(`${data[i].toFixed(5)} ${data[i + 1].toFixed(5)} ${data[i + 2].toFixed(5)}`)
  return rows.join('\n') + '\n'
}
// Grades applied one after another, as one LUT: an adjustment layer over a clip.
export function colourChain(list: Colour[], cubes: Cubes = {}, size = SIZE, only?: string): Float32Array | null {
  const fns = list.map((c) => colourFn(c, cubes))
  const wanted = only ? toHsl(...(rgbOf(only) as [number, number, number]))[0] : null
  // How much of the change a colour takes: all of it, or by how near it is to the chosen colour.
  const share = ([r, g, b]: number[]) => {
    if (wanted === null) return 1
    const [h, s] = toHsl(r, g, b)
    return smooth(0.15, 0.35, s) * (1 - smooth(25, 55, Math.abs(((h - wanted + 540) % 360) - 180)))
  }
  if (!fns.length) return null
  const data = new Float32Array(size ** 3 * 3)
  let plain = true
  for (let i = 0, b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++, i += 3) {
    const start: [number, number, number] = [r / (size - 1), g / (size - 1), b / (size - 1)]
    const full = fns.reduce((v, fn) => fn(v[0], v[1], v[2]), start)
    const k = share(start)
    const out = full.map((v, n) => start[n] + (v - start[n]) * k)
    data.set(out, i)
    if (plain && out.some((v, k) => Math.abs(v - start[k]) > 0.002)) plain = false
  }
  return plain ? null : data
}

// Color Match: the gain and lift that give a picture the average and spread of a reference. Pixels are RGBA bytes.
export function matchOf(from: Uint8ClampedArray, to: Uint8ClampedArray): number[] {
  const stats = (px: Uint8ClampedArray) => [0, 1, 2].map((k) => {
    let sum = 0, sq = 0
    for (let i = k; i < px.length; i += 4) { sum += px[i] / 255; sq += (px[i] / 255) ** 2 }
    const n = px.length / 4
    return [sum / n, Math.sqrt(Math.max(0, sq / n - (sum / n) ** 2))]
  })
  const [a, b] = [stats(from), stats(to)]
  const gain = [0, 1, 2].map((k) => Math.max(0.5, Math.min(2, a[k][1] ? b[k][1] / a[k][1] : 1)))
  return [...gain, ...[0, 1, 2].map((k) => b[k][0] - a[k][0] * gain[k])]
}
