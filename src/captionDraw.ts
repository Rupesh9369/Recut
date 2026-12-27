// Draws captions in one of the looks: a few words at a time, the spoken one marked. The preview and the export
// both use this.
import { CAPTION_LOOKS, type CaptionLook } from './occ/captionLooks.ts'
import { lines } from './srt.ts'
import { apart, groups, type CaptionFormat } from './captionFormat.ts'
import { drawPoster, DRIFT, POSTER_LOOKS, settles, type PosterLook } from './posterDraw.ts'
export { apart }

export type CaptionSpot = { x: number; y: number; size: number; font?: string; color?: string; outline?: string; width?: number; look?: string; accentFont?: string; accentColor?: string; anim?: string; labels?: string; page?: number; left?: number }
export type Spoken = { text: string; start: number; end: number; row: number; style?: CaptionSpot; one?: boolean }
// Poster type is meant to be big.
const POSTER_SCALE = 1.35
export const captionLookOf = (id: string | undefined): CaptionLook | undefined => [...CAPTION_LOOKS, ...POSTER_LOOKS].find((l) => l.id === id)

type Page = { row: number; look: CaptionLook; words: Spoken[] }
// Every page of every caption layer. Words next to each other with the same look share pages.
function pages(words: Spoken[], look: CaptionLook, format?: CaptionFormat): Page[] {
  const single = apart(words)
  return [...new Set(single.map((w) => w.row))].flatMap((row) => {
    const runs: { look: CaptionLook; words: Spoken[] }[] = []
    for (const w of single.filter((x) => x.row === row)) {
      const own = captionLookOf(w.style?.look) ?? look
      if (runs.at(-1)?.look === own) runs.at(-1)!.words.push(w)
      else runs.push({ look: own, words: [w] })
    }
    return runs.flatMap((run) => (run.words[0].one ? [run.words] : (run.look as PosterLook).whole && !format?.exact ? lines(run.words.map((w) => ({ ...w, said: w, text: w.text.replace(/[.?!]+$/, '') })), run.look.wordsPerPage!).map((page) => page.map((w) => w.said)) : format && format.mode !== 'auto' && (format.exact || !('accent' in run.look)) ? groups(run.words, format) : lines(run.words, run.look.wordsPerPage ?? (run.look.wholeLine ? 8 : 4)))
      .map((page) => ({ row, look: run.look, words: page })))
  })
}

// What is on screen at `t`: for each caption layer, the page of words and which of them is being said.
export function pagesAt(words: Spoken[], look: CaptionLook, t: number, format?: CaptionFormat) {
  // A page stays up through the short gaps between its words.
  return pages(words, look, format).map((p, n) => ({ ...p, n })).filter((p) => t >= p.words[0].start && t < p.words.at(-1)!.end).map((p) => {
    const active = p.words.findLastIndex((w) => t >= w.start)
    const style = p.words[active].style
    return {
      row: p.row, words: p.words.map((w) => w.text), active, ...(style && { style }), ...(format?.mode === 'stair' && !('accent' in p.look) && { stair: true }),
      ...(p.look !== look && { look: p.look }), ...('accent' in p.look && { age: t - p.words[0].start, page: p.n, left: p.words.at(-1)!.end - t }),
      ...((p.look as PosterLook).spoken && { times: p.words.map((w) => w.start - p.words[0].start) }),
    }
  })
}

export const fontOf = (look: CaptionLook, px: number) => `${look.fontWeight} ${px}px "${look.fontFamily}", "Nirmala UI", sans-serif`

// How to bring a box (as shares of the frame) inside a margin: shrink it by k about its centre and move that to x, y.
export function inside(l: number, t: number, r: number, b: number, margin = 0.05) {
  const room = 1 - 2 * margin
  const k = Math.min(1, room / (r - l), room / (b - t))
  const [cx, cy] = [(l + r) / 2, (t + b) / 2]
  const hold = (c: number, size: number) => Math.max(margin + size / 2, Math.min(1 - margin - size / 2, c))
  return { k, cx, cy, x: hold(cx, (r - l) * k), y: hold(cy, (b - t) * k) }
}

// Many styles were drawn for a wide frame and run off an upright one. The finished page is painted small once, off to the side, and measured.
const fitted = new Map<string, ReturnType<typeof inside> | null>()
function upright(look: PosterLook, words: string[], at: CaptionSpot, W: number, H: number) {
  if (H <= W || look.knockout || look.cards || look.fill || typeof OffscreenCanvas === 'undefined') return null
  const key = JSON.stringify([look.id, words, at, W, H])
  let made = fitted.get(key)
  if (made === undefined) {
    const [w, h] = [270, Math.round((270 * H) / W)]
    // Twice the frame, so that what runs off it is still seen.
    const ctx = new OffscreenCanvas(w * 2, h * 2).getContext('2d', { willReadFrequently: true }) as unknown as CanvasRenderingContext2D
    ctx.translate(w / 2, h / 2)
    drawPoster(ctx, look, words, at, w, h, 10, words.map(() => 0))
    const px = ctx.getImageData(0, 0, w * 2, h * 2).data
    let [l, t, r, b] = [w * 2, h * 2, 0, 0]
    for (let y = 0; y < h * 2; y++) for (let x = 0; x < w * 2; x++) if (px[(y * w * 2 + x) * 4 + 3] > 128) { l = Math.min(l, x); r = Math.max(r, x + 1); t = Math.min(t, y); b = y + 1 }
    made = r ? inside(l / w - 0.5, t / h - 0.5, r / w - 0.5, b / h - 0.5) : null
    if (fitted.size > 500) fitted.clear()
    // A page measured before its fonts arrive is measured again.
    if (document.fonts.status === 'loaded') fitted.set(key, made)
  }
  return made
}

export function drawCaption(ctx: CanvasRenderingContext2D, look: CaptionLook, words: string[], active: number, at: CaptionSpot, W: number, H: number, stair = false, age?: number, times?: number[]) {
  if ('accent' in look) {
    const spot = age === undefined || W <= 480 ? at : { ...at, size: at.size * POSTER_SCALE }
    // A page on its way out keeps the place it was measured in.
    const move = upright(look as PosterLook, words, { ...spot, left: undefined } as CaptionSpot, W, H)
    if (!move) return drawPoster(ctx, look as PosterLook, words, spot, W, H, age, times)
    ctx.save()
    ctx.translate(move.x * W, move.y * H)
    ctx.scale(move.k, move.k)
    ctx.translate(-move.cx * W, -move.cy * H)
    drawPoster(ctx, look as PosterLook, words, spot, W, H, age, times)
    ctx.restore()
    return
  }
  // What the user changed wins over the look.
  look = {
    ...look, fontFamily: at.font ?? look.fontFamily, color: at.color ?? look.color, strokeColor: at.outline ?? look.strokeColor, strokeWidth: at.width ?? look.strokeWidth,
    highlightColor: look.highlightColor === look.color ? at.color ?? look.color : look.highlightColor,
  }
  const unit = Math.min(W, H)
  const px = at.size * unit * Math.min(1.6, Math.max(0.8, look.fontSize / 0.045))
  const list = look.textTransform === 'uppercase' ? words.map((w) => w.toUpperCase()) : words
  ctx.save()
  ctx.font = fontOf(look, px)
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.lineJoin = 'round'
  const space = ctx.measureText(' ').width + px * 0.08
  const widths = list.map((w) => ctx.measureText(w).width)
  const rows: number[][] = [[]]
  let used = 0
  list.forEach((_, i) => {
    const full = stair || (look.displayMode === 'stacked' ? rows.at(-1)!.length >= 2 : used + widths[i] > W * 0.9)
    if (rows.at(-1)!.length && full) { rows.push([]); used = 0 }
    rows.at(-1)!.push(i)
    used += widths[i] + space
  })
  const line = px * 1.3
  const shadow = /^\s*(-?[\d.]+)(?:px)?\s+(-?[\d.]+)(?:px)?\s+([\d.]+)(?:px)?\s+(#[0-9a-f]+)/i.exec(look.textShadow)
  const k = unit / 1080
  rows.forEach((row, r) => {
    const width = row.reduce((n, i) => n + widths[i], 0) + space * (row.length - 1)
    // Stair steps start further right on each row, and appear as they are said.
    if (stair && r > active) return
    let x = at.x * W - width / 2 + (stair ? (r - (rows.length - 1) / 2) * px * 1.4 : 0)
    const y = at.y * H + (r - (rows.length - 1) / 2) * line
    if (look.background) {
      ctx.fillStyle = look.background
      ctx.beginPath()
      ctx.roundRect(x - px * 0.35, y - line / 2, width + px * 0.7, line, px * 0.15)
      ctx.fill()
    }
    for (const i of row) {
      const now = i === active && !look.wholeLine
      if (now && look.highlightBackground) {
        ctx.fillStyle = look.highlightBackground
        ctx.beginPath()
        ctx.roundRect(x - px * 0.14, y - px * 0.62, widths[i] + px * 0.28, px * 1.24, px * 0.16)
        ctx.fill()
      }
      ctx.shadowColor = shadow ? shadow[4] : 'transparent'
      ctx.shadowOffsetX = shadow ? +shadow[1] * k * 2 : 0
      ctx.shadowOffsetY = shadow ? +shadow[2] * k * 2 : 0
      ctx.shadowBlur = shadow ? +shadow[3] * k * 2 : 0
      if (look.strokeWidth && !(now && look.highlightBackground)) {
        ctx.strokeStyle = look.strokeColor
        ctx.lineWidth = look.strokeWidth * k * 2
        ctx.strokeText(list[i], x, y)
      }
      ctx.fillStyle = now ? look.highlightColor : look.color
      ctx.fillText(list[i], x, y)
      ctx.shadowColor = 'transparent'
      x += widths[i] + space
    }
  })
  ctx.restore()
}

// The stretches of time over which the captions look the same, as pictures for the export.
export function captionFrames(words: Spoken[], look: CaptionLook, place: (row: number) => CaptionSpot, width: number, height: number, format?: CaptionFormat) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  const ctx = canvas.getContext('2d')!
  const edges = [...new Set([0, ...apart(words).flatMap((w) => [w.start, w.end])])].sort((a, b) => a - b)
  // While a page is moving in, every frame of it is a picture of its own.
  for (const p of pages(words, look, format)) if ('accent' in p.look) {
    const from = p.words[0].start
    const l = p.look as PosterLook
    const moving = l.spoken ? [...p.words.map((w) => [w.start, w.start + 0.6]), ...(l.drift ? [[from, from + DRIFT]] : [])] : [[from, from + settles(p.words.map((w) => w.text).join('').length, l)]]
    for (const [a, b] of moving) for (let t = a + 1 / 30; t < Math.min(p.words.at(-1)!.end, b); t += 1 / 30) edges.push(t)
    if (l.soft) for (let t = Math.max(from, p.words.at(-1)!.end - 0.2); t < p.words.at(-1)!.end; t += 1 / 30) edges.push(t)
    if (l.boil) for (let t = from + 1 / 8; t < p.words.at(-1)!.end; t += 1 / 8) edges.push(t)
  }
  edges.sort((a, b) => a - b)
  const made: { png: string; seconds: number; mono?: boolean }[] = []
  edges.forEach((from, i) => {
    const seconds = (edges[i + 1] ?? from + 0.04) - from
    ctx.clearRect(0, 0, width, height)
    const on = pagesAt(words, look, from + seconds / 2, format)
    const mono = on.some((p) => ((p.look ?? look) as PosterLook).mono) || undefined
    for (const page of on) drawCaption(ctx, page.look ?? look, page.words, page.active, { ...(page.style ?? place(page.row)), page: page.page, left: page.left }, width, height, page.stair, page.age, page.times)
    const png = canvas.toDataURL('image/png')
    if (made.at(-1)?.png === png && made.at(-1)!.mono === mono) made.at(-1)!.seconds += seconds
    else made.push({ png, seconds, mono })
  })
  return made
}
