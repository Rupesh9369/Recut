import { BUNDLED } from './font-list.ts'
// Draws text and shapes on a canvas. The preview and the export both use this, so they look the same.
import type { Fx, Graphic } from './timeline'
import { captionFrames, captionLookOf, type CaptionSpot, type Spoken, drawCaption } from './captionDraw.ts'
import { drawMask, drawStroke, masked } from './look'
import { gradeForExport } from './colourPlan'

export const FONTS = ['Nirmala UI', 'Segoe UI', 'Arial', 'Verdana', 'Georgia', 'Times New Roman', 'Courier New', 'Lucida Console', 'Impact', 'Comic Sans MS', ...BUNDLED]

export const textLook = (g: Graphic, W: number, H: number) => {
  const px = g.size * Math.min(W, H)
  return {
    px, family: g.font ?? 'Nirmala UI', weight: g.bold === false ? 400 : 700, align: g.align ?? 'center',
    line: px * (g.leading ?? 1.2), tracking: (g.tracking ?? 0) * px,
    stroke: g.stroke === undefined ? { color: '#000000', width: 0.07 } : g.stroke,
  }
}

const graphemes = (s: string) => [...new Intl.Segmenter().segment(s)].map((x) => x.segment)

function lines(ctx: CanvasRenderingContext2D, g: Graphic, W: number): string[] {
  const text = g.caps ? (g.text ?? '').toUpperCase() : g.text ?? ''
  if (g.vertical) return graphemes(text.replace(/\n/g, ''))
  const paragraphs = text.split('\n')
  if (!g.box) return paragraphs
  // Text in a drawn box wraps to the box's width.
  return paragraphs.flatMap((p) => {
    const out: string[] = []
    let line = ''
    for (const word of p.split(' ')) {
      const next = line ? `${line} ${word}` : word
      if (line && ctx.measureText(next).width > g.w * W) { out.push(line); line = word } else line = next
    }
    return [...out, line]
  })
}

// The middle of a graphic as fractions of the frame; a drawing's is the middle of its points.
export function centre(g: Graphic): [number, number] {
  if (g.type !== 'path') return [g.x, g.y]
  const xs = g.points!.map((p) => p[0])
  const ys = g.points!.map((p) => p[1])
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
}
export const moveBy = (g: Graphic, dx: number, dy: number): Graphic =>
  ({ ...g, x: g.x + dx, y: g.y + dy, ...(g.points && { points: g.points.map(([x, y]): [number, number] => [x + dx, y + dy]) }) })

// Draws `g` on a W×H canvas and returns the size of its box before scale and rotation, in pixels.
export function drawGraphic(ctx: CanvasRenderingContext2D, g: Graphic, W: number, H: number): { w: number; h: number } {
  const [fx, fy] = centre(g)
  let size = { w: g.w * W, h: g.h * H }
  if (g.type === 'adjust' || g.type === 'template') return size
  ctx.save()
  ctx.translate(fx * W, fy * H)
  ctx.rotate(((g.rotation ?? 0) * Math.PI) / 180)
  ctx.scale(g.scale ?? 1, g.scale ?? 1)
  ctx.globalAlpha = g.opacity ?? 1
  ctx.fillStyle = g.color
  const { w, h } = size
  if (g.type === 'rect') ctx.fillRect(-w / 2, -h / 2, w, h)
  else if (g.type === 'ellipse') {
    ctx.beginPath()
    ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, 2 * Math.PI)
    ctx.fill()
  } else if (g.type === 'polygon') {
    ctx.beginPath()
    for (let i = 0; i < 6; i++) ctx.lineTo((w / 2) * Math.cos((i * Math.PI) / 3), (h / 2) * Math.sin((i * Math.PI) / 3))
    ctx.fill()
  } else if (g.type === 'triangle') {
    ctx.beginPath()
    ctx.moveTo(0, -h / 2)
    ctx.lineTo(w / 2, h / 2)
    ctx.lineTo(-w / 2, h / 2)
    ctx.fill()
  } else if (g.type === 'star') {
    ctx.beginPath()
    for (let i = 0; i < 10; i++) {
      const [angle, r] = [(i * Math.PI) / 5 - Math.PI / 2, i % 2 ? 0.2 : 0.5]
      ctx.lineTo(w * r * Math.cos(angle), h * r * Math.sin(angle))
    }
    ctx.fill()
  } else if (g.type === 'path') {
    const points = g.points!.map(([x, y]) => [(x - fx) * W, (y - fy) * H])
    ctx.strokeStyle = g.color
    ctx.lineWidth = g.size * Math.min(W, H)
    ctx.lineCap = 'square'
    ctx.beginPath()
    for (const [x, y] of points) ctx.lineTo(x, y)
    ctx.stroke()
    size = { w: Math.max(...points.map((p) => Math.abs(p[0]))) * 2 + ctx.lineWidth, h: Math.max(...points.map((p) => Math.abs(p[1]))) * 2 + ctx.lineWidth }
  } else {
    const look = textLook(g, W, H)
    ctx.font = `${g.italic ? 'italic ' : ''}${look.weight} ${look.px}px "${look.family}", "Nirmala UI", sans-serif`
    ctx.letterSpacing = `${look.tracking}px`
    ctx.textBaseline = 'middle'
    ctx.textAlign = look.align
    ctx.lineJoin = 'round'
    const rows = lines(ctx, g, W)
    const widths = rows.map((r) => ctx.measureText(r).width)
    const width = g.box ? g.w * W : Math.max(look.px / 2, ...widths)
    const height = Math.max(g.box ? g.h * H : 0, rows.length * look.line)
    size = { w: width, h: height }
    const x = look.align === 'left' ? -width / 2 : look.align === 'right' ? width / 2 : 0
    if (g.background) {
      const pad = look.px * 0.2
      ctx.fillStyle = g.background
      ctx.fillRect(-width / 2 - pad, -height / 2 - pad, width + 2 * pad, height + 2 * pad)
      ctx.fillStyle = g.color
    }
    const shadow = (on: boolean) => {
      ctx.shadowColor = on && g.shadow ? g.shadow : 'transparent'
      ctx.shadowOffsetX = ctx.shadowOffsetY = look.px * 0.08
      ctx.shadowBlur = look.px * 0.1
    }
    rows.forEach((row, i) => {
      const y = -height / 2 + look.line * (i + 0.5)
      if (look.stroke) {
        shadow(true)
        ctx.strokeStyle = look.stroke.color
        ctx.lineWidth = look.stroke.width * look.px * 2
        ctx.strokeText(row, x, y)
      }
      shadow(!look.stroke)
      ctx.fillText(row, x, y)
      if (g.underline) {
        const from = look.align === 'left' ? x : look.align === 'right' ? x - widths[i] : x - widths[i] / 2
        ctx.fillRect(from, y + look.px * 0.48, widths[i], Math.max(1, look.px / 16))
      }
    })
  }
  ctx.restore()
  return size
}

const onBlack = (shape: HTMLCanvasElement) => {
  const flat = document.createElement('canvas')
  flat.width = shape.width
  flat.height = shape.height
  const ctx = flat.getContext('2d')!
  ctx.fillRect(0, 0, flat.width, flat.height)
  ctx.drawImage(shape, 0, 0)
  return flat.toDataURL('image/png')
}

// A clip's colour settings become a LUT file, spatial filters and masks for ffmpeg.
const graded = (item: object) => {
  const { fx, size } = item as { fx?: Fx; size?: [number, number] }
  if (!fx?.color || !size) return item
  const k = 960 / Math.max(...size)
  const grade = gradeForExport(fx.color, Math.round(size[0] * k), Math.round(size[1] * k))
  if (!grade) return item
  return { ...item, grade }
}

// Replaces each graphic in an export plan and draws styled captions with a full-frame transparent picture of it.
// The room a text really takes; one wearing a caption style is painted and its solid pixels are measured.
export function textBox(g: Graphic, W: number, H: number): { x: number; y: number; w: number; h: number } {
  const [w, h] = [720, Math.round((720 * H) / W)]
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h })
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const look = captionLookOf(g.look)
  if (!look) {
    const s = drawGraphic(ctx, g, w, h)
    return { x: 0, y: 0, w: (s.w * (g.scale ?? 1)) / w, h: (s.h * (g.scale ?? 1)) / h }
  }
  const words = (g.text ?? '').split(/\s+/).filter(Boolean)
  drawCaption(ctx, look, words, words.length - 1, { x: 0.5, y: 0.5, size: g.size * (g.scale ?? 1), look: g.look, ...g.tuned }, w, h, false, 10, words.map(() => 0))
  const r = paintedBox(ctx, w, h)
  return r ? { ...r, x: r.x - 0.5, y: r.y - 0.5 } : { x: 0, y: 0, w: g.w, h: g.h }
}

// Where the solid pixels of a canvas are: centre and size, as shares of it.
export function paintedBox(ctx: CanvasRenderingContext2D, w: number, h: number): { x: number; y: number; w: number; h: number } | null {
  const px = ctx.getImageData(0, 0, w, h).data
  let [l, t, r, b] = [w, h, 0, 0]
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3] > 128) { l = Math.min(l, x); r = Math.max(r, x + 1); t = Math.min(t, y); b = y + 1 }
  return r ? { x: (l + r) / 2 / w, y: (t + b) / 2 / h, w: (r - l) / w, h: (b - t) / h } : null
}

export function rasterise<P extends { width: number; height: number; video: object[] }>(plan: P): P {
  const canvas = document.createElement('canvas')
  canvas.width = plan.width
  canvas.height = plan.height
  const ctx = canvas.getContext('2d')!
  const styled = plan as { captionFormat?: import('./captionFormat').CaptionFormat; captionLook?: string; captions?: (Spoken & CaptionSpot)[] }
  const lookOf = (c: CaptionSpot) => captionLookOf(c.look ?? styled.captionLook)
  const looked = styled.captions?.filter(lookOf) ?? []
  const drawn = looked.length
    ? { captions: styled.captions!.filter((c) => !lookOf(c)), captionFrames: captionFrames(looked, lookOf(looked[0])!, (row) => looked.find((c) => c.row === row)!, plan.width, plan.height, styled.captionFormat) }
    : {}
  return {
    ...plan,
    ...drawn,
    video: plan.video.map(graded).map((item) => {
      const clip = item as { fx?: Fx; size?: [number, number] }
      // Masks only need the picture's shape, not its final size.
      if (clip.size && masked(clip.fx)) {
        const k = 1280 / Math.max(...clip.size)
        const [w, h] = [Math.round(clip.size[0] * k), Math.round(clip.size[1] * k * (clip.fx!.stretch ?? 1))]
        return { ...item, mask: onBlack(drawMask(w, h, clip.fx!)), stroke: drawStroke(w, h, clip.fx!)?.toDataURL('image/png') }
      }
      if (!('graphic' in item)) return item
      const { graphic, said, ...rest } = item as { graphic: Graphic; said?: (Spoken & CaptionSpot & { style: CaptionSpot })[] }
      // A styled text is painted as a caption, as a run of pictures held in the text's own layer.
      const look = said?.length ? captionLookOf(graphic.look) : undefined
      if (look) return { ...rest, frames: captionFrames(said!, look, () => said![0].style, plan.width, plan.height) }
      ctx.clearRect(0, 0, plan.width, plan.height)
      drawGraphic(ctx, graphic, plan.width, plan.height)
      return { ...rest, png: canvas.toDataURL('image/png') }
    }),
  }
}
