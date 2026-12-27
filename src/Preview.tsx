import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, useMemo } from 'react'
import { EFFECTS, fadeGain, motion } from './fx'
import { css3d, fxAt, setFx, valueOf } from './anim'
import { active, drawMask, drawStroke, keyRow, masked, toPicture, type Placed } from './look'
import GradeCanvas, { type Look } from './GradeCanvas'
import { spatialOf, type Colour } from './grade'
import { baseLut, localPasses } from './colourPlan'
import MaskControls from './MaskControls'
import type { MaskEdit } from './MaskPanel'
import { shownAs, type CaptionFormat } from './captionFormat'
import { drawCaption, fontOf, captionLookOf, pagesAt, type CaptionSpot, type Spoken } from './captionDraw'
import type { PosterLook } from './posterDraw'
import type { CaptionLook } from './occ/captionLooks'
import { clipJob, jobKey, rendered } from './process'
import { audioKey } from './audio'
import { Camera, ChevronDown, Download, Maximize, Pause, Play, Plus, Repeat, SkipBack, SkipForward } from 'lucide-react'
import { TemplateFrame } from './Templates'
import { heard, GRAPHIC_IN, type Clip, type Graphic, clipAt, duration, live, linked, length } from './timeline'
import type { Mark } from './TimelineView'
import { paintedBox, drawGraphic, moveBy, textLook, textBox } from './graphics'
import { saidOf, wordStyle, addGraphic, layerJob, captionStyle, captions, editWord, frameSize, type Asset, type Project } from './project'
import { drag } from './drag'
import { timecode, type WordRef } from './TimelineView'
import type { Tool } from './Tools'
import Menu from './Menu'
import { ClipBar, Cropper, ObjectBar, type Act, type Box, type Cut } from './ViewerTools'

const QUALITY: [number, string][] = [[1, 'Full'], [2, '1/2'], [4, '1/4']]
const RATIO_NAMES: [string, string][] = [['auto', 'Auto'], ['16:9', '16:9'], ['9:16', '9:16'], ['1:1', '1:1']]
const ZOOMS: [number, string][] = [[0, 'Fit'], ...[10, 25, 50, 75, 100, 150, 200, 400].map((z): [number, string] => [z, `${z}%`])]

type Props = {
  project: Project; t: number; playing: boolean; toggle(): void
  loop: boolean; setLoop(on: boolean): void; seek(t: number): void; full: boolean; ratio(r: string): void; addMedia(): void; save(): void; canSave: boolean
  act: Act; cropping: string; setCropping(id: string): void; status(message: string): void; stop(): void
  quality: number; setQuality(q: number): void; proxies: Record<string, string>
  tool: Tool; setTool(t: Tool): void
  selected: Set<string>; select(ids: Set<string>): void
  apply(before: Project, after: Project): void; preview(p: Project): void
  jump(dir: 1 | -1): void; word: WordRef | null; words: Set<string>; selectWord(w: WordRef | null): void
  maskEdit: MaskEdit; setMaskEdit(v: MaskEdit): void
  picker?: { hint: string; done(x: number, y: number, w: number, h: number): void }
  dropTemplate(id: string, x: number, y: number): void; editTemplate(): void
  annotating: boolean; markArea: boolean; marks: Mark[]; pin(x: number, y: number, w?: number, h?: number): void; write(id: string, note: string): void; unpin(id: string): void
}

function Dropdown<V>({ title, value, options, set }: { title: string; value: V; options: [V, string][]; set(v: V): void }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  const close = useCallback(() => setAt(null), [])
  return (
    <>
      <button className="drop" title={title} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setAt({ x: r.left, y: r.top - options.length * 28 - 12 }) }}>
        {options.find(([v]) => v === value)?.[1] ?? (typeof value === 'number' ? `${value}%` : String(value))} <ChevronDown />
      </button>
      {at && (
        <Menu x={at.x} y={at.y} onClose={close}>
          {options.map(([v, label]) => (
            <button key={label} role="menuitemradio" aria-checked={v === value} onClick={() => { set(v); close() }}>{label}</button>
          ))}
        </Menu>
      )}
    </>
  )
}

const scratch = document.createElement('canvas').getContext('2d')!

// A motion graphic template: drawn live in its box.
function Motion({ clip, t, style }: { clip: Clip; t: number; style?: React.CSSProperties }) {
  const g = clip.graphic!
  const box: React.CSSProperties = { position: 'absolute', left: `${(g.x - g.w / 2) * 100}%`, top: `${(g.y - g.h / 2) * 100}%`, width: `${g.w * 100}%`, height: `${g.h * 100}%`, rotate: `${g.rotation ?? 0}deg`, scale: String(g.scale ?? 1), opacity: g.opacity ?? 1, pointerEvents: 'auto' }
  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', ...style }}>
      <div style={box} data-clip={clip.id} data-box={clip.id}><TemplateFrame id={g.template!.id} props={g.template!.props} seconds={t - clip.start + clip.in - GRAPHIC_IN} /></div>
    </div>
  )
}

// A text or shape: its picture, and a box over it that can be clicked.
function Drawing({ g, W, H, id, hidden, style }: { g: Graphic; W: number; H: number; id?: string; hidden?: boolean; style?: React.CSSProperties }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = canvas.current!.getContext('2d')!
    ctx.clearRect(0, 0, W, H)
    drawGraphic(ctx, g, W, H)
  }, [g, W, H])
  const size = drawGraphic(scratch, g, W, H)
  // A styled text is painted as a caption, so its handles go round what that paints.
  const styled = useMemo(() => (g.look ? textBox(g, W, H) : null), [g, W, H])
  const k = g.scale ?? 1
  return (
    <>
      <canvas ref={canvas} width={W} height={H} style={{ ...style, visibility: hidden ? 'hidden' : undefined }} />
      {id && (
        <div className="hit" data-clip={id} data-box={id}
          style={{ left: `${g.type === 'path' ? (Math.min(...g.points!.map((p) => p[0])) + Math.max(...g.points!.map((p) => p[0]))) * 50 : g.x * 100}%`,
            top: `${g.type === 'path' ? (Math.min(...g.points!.map((p) => p[1])) + Math.max(...g.points!.map((p) => p[1]))) * 50 : g.y * 100}%`,
            width: `${(size.w * k * 100) / W}%`, height: `${(size.h * k * 100) / H}%`, rotate: `${g.rotation ?? 0}deg`,
            ...(styled && { left: `${(g.x + styled.x) * 100}%`, top: `${(g.y + styled.y) * 100}%`, width: `${styled.w * 100}%`, height: `${styled.h * 100}%`, rotate: '0deg' }) }} />
      )}
    </>
  )
}

// Where a video or image sits, in pixels of the frame; the export computes the same.
export function placed(clip: Clip, asset: Asset, W: number, H: number, fill: boolean, t: number): Placed & { alpha: number; white: number } {
  const mode = clip.fx?.fit ?? (fill ? 'fill' : 'fit')
  const fit = mode === 'none' ? 1 : (mode === 'fill' ? Math.max : Math.min)(W / asset.width, H / asset.height)
  const { x = 0.5, y = 0.5, scale = 1, stretch = 1, rotation = 0 } = clip.fx ?? {}
  const m = motion(clip.fx, t - clip.start, length(clip))
  const [mx, my] = EFFECTS[clip.fx?.effect ?? '']?.flip ?? [1, 1]
  return {
    cx: (x + m.dx) * W, cy: (y + m.dy) * H, w: asset.width * fit, h: asset.height * fit * stretch, angle: (rotation * Math.PI) / 180,
    sx: scale * m.scale * mx * (clip.fx?.flipX ? -1 : 1), sy: scale * m.scale * my * (clip.fx?.flipY ? -1 : 1), alpha: m.alpha, white: m.white,
  }
}

// Mask pictures are remembered, so playing does not draw them again on every frame.
const shapes = new Map<string, { mask: string; stroke?: string }>()
function shapeOf(fx: Clip['fx'], w: number, h: number) {
  const key = JSON.stringify([w, h, fx!.mask, fx!.radius, fx!.crop])
  let made = shapes.get(key)
  if (!made) {
    if (shapes.size > 40) shapes.clear()
    shapes.set(key, (made = { mask: drawMask(w, h, fx!).toDataURL(), stroke: drawStroke(w, h, fx!)?.toDataURL() }))
  }
  return made
}

// The styles of a picture, and of the line round its mask.
function place(clip: Clip, asset: Asset, W: number, H: number, fill: boolean, t: number): { style: React.CSSProperties; line?: { src: string; style: React.CSSProperties } } {
  const p = placed(clip, asset, W, H, fill, t)
  const { opacity = 1, crop } = clip.fx ?? {}
  const look = lookOf(clip.fx, p.white)
  const shape = masked(clip.fx) ? shapeOf(clip.fx, 960, Math.max(1, Math.round((960 * p.h) / p.w))) : undefined
  const box: React.CSSProperties = {
    left: `${((p.cx - p.w / 2) * 100) / W}%`, top: `${((p.cy - p.h / 2) * 100) / H}%`, width: `${(p.w * 100) / W}%`, height: `${(p.h * 100) / H}%`,
    opacity: opacity * p.alpha, transform: `${css3d(clip.fx, W, H)}rotate(${clip.fx?.rotation ?? 0}deg) scale(${p.sx}, ${p.sy})`,
    clipPath: crop && `inset(${crop.t * 100}% ${crop.r * 100}% ${crop.b * 100}% ${crop.l * 100}%)`,
  }
  return {
    style: { ...box, filter: look, maskImage: shape && `url(${shape.mask})`, maskSize: '100% 100%', mixBlendMode: clip.fx?.blend },
    line: shape?.stroke ? { src: shape.stroke, style: { ...box, pointerEvents: 'none' } } : undefined,
  }
}

const lookOf = (fx: Clip['fx'], white: number) => [EFFECTS[fx?.effect ?? '']?.css, white && `brightness(${1 + white * 6})`].filter(Boolean).join(' ') || undefined

// Text and shapes are drawn on a full frame, so the whole picture moves.
function moved(clip: Clip, t: number, W: number, H: number): React.CSSProperties | undefined {
  if (!clip.fx) return undefined
  const fx = fxAt(clip, t)!
  const m = motion(fx, t - clip.start, length(clip))
  const [x, y] = [(fx.x ?? 0.5) - 0.5 + m.dx, (fx.y ?? 0.5) - 0.5 + m.dy]
  return { transform: `translate(${x * 100}%, ${y * 100}%) ${css3d(fx, W, H)}rotate(${fx.rotation ?? 0}deg) scale(${m.scale * (fx.scale ?? 1)})`, opacity: m.alpha * (fx.opacity ?? 1), filter: lookOf(undefined, m.white) }
}

// Looks are remembered: a LUT is some 36,000 sums, too many to repeat on every frame.
const looks = new Map<string, Look | null>()
// The clip's own colour and key, plus the colour of adjustment layers over it (`over`, nearest first).
function lookFor(clip: Clip, asset: Asset, W: number, H: number, fill: boolean, t: number, over: Clip[]): Look | null {
  const own = clip.fx?.color
  const above = over.filter((c) => c.fx?.color)
  if (!own && !above.length && !clip.fx?.key) return null
  const p = placed(clip, asset, W, H, fill, t)
  const key = JSON.stringify([own, clip.fx?.key, above.map((c) => [c.fx!.color, c.fx!.mask]), above.some((c) => c.fx!.mask) && [p.cx, p.cy, p.w, p.h, p.sx, p.sy, p.angle]])
  let made = looks.get(key)
  if (made === undefined) {
    const [w, h] = [480, Math.max(1, Math.round((480 * p.h) / p.w))]
    const masked = above.filter((c) => c.fx!.mask)
    const chain = [own, ...above.filter((c) => !c.fx!.mask).map((c) => c.fx!.color)].filter(Boolean) as Colour[]
    const locals = [
      ...localPasses(own, w, h),
      // A masked adjustment layer's mask is in frame space; it is brought into the picture's.
      ...masked.flatMap((c) => {
        const lut = baseLut([c.fx!.color!])
        if (!lut) return []
        const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h })
        const ctx = canvas.getContext('2d')!
        ctx.translate(w / 2, h / 2)
        ctx.scale(w / (p.w * p.sx), h / (p.h * p.sy))
        ctx.rotate(-p.angle)
        ctx.translate(-p.cx, -p.cy)
        ctx.drawImage(drawMask(W, H, { mask: c.fx!.mask }), 0, 0)
        return [{ lut, mask: canvas.toDataURL('image/png') }]
      }),
    ]
    const base = chain.length ? baseLut(chain) : null
    const spatial = spatialOf(own)
    const keyed = keyRow(clip.fx?.key)
    made = base || locals.length || keyed || Object.values(spatial).some(Boolean) ? { base: { lut: base }, locals, spatial, key: keyed } : null
    if (looks.size > 30) looks.clear()
    looks.set(key, made)
  }
  return made
}

// An adjustment layer: everything drawn under it, changed by its effect and colour.
function Adjust({ clip, W, H, t }: { clip: Clip; W: number; H: number; t: number }) {
  // Its own fades set how strong it is; coming in, going out and zooms move the picture under it instead.
  const m = motion({ fadeIn: clip.fx?.fadeIn, fadeOut: clip.fx?.fadeOut }, t - clip.start, length(clip))
  const { white } = motion({ enter: clip.fx?.enter, exit: clip.fx?.exit }, t - clip.start, length(clip))
  const shape = masked(clip.fx) ? shapeOf(clip.fx, 960, Math.round((960 * H) / W)) : undefined
  const effect = EFFECTS[clip.fx?.effect ?? '']?.css
  const filter = effect || undefined
  return <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: (clip.fx?.opacity ?? 1) * m.alpha, backdropFilter: filter, background: white ? `rgba(255,255,255,${white})` : undefined, maskImage: shape && `url(${shape.mask})`, maskSize: '100% 100%' }} />
}

// Typing happens on the text itself. Enter or clicking away keeps it, Escape puts the old words back.
function Editable({ text, save, style, className, box, multiline }: { text: string; save(v: string | null): void; style: React.CSSProperties; className: string; box: string; multiline?: boolean }) {
  const el = useRef<HTMLDivElement>(null)
  const cancelled = useRef(false)
  useEffect(() => {
    el.current!.textContent = text
    el.current!.focus()
    getSelection()!.selectAllChildren(el.current!)
  }, [])
  return (
    <div ref={el} className={`${className} editing`} data-box={box} style={style} contentEditable="plaintext-only" role="textbox" aria-label="Text on video" suppressContentEditableWarning
      onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
      onBlur={(e) => save(cancelled.current ? null : e.currentTarget.innerText.replace(/\n$/, ''))}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape') cancelled.current = true
        if (e.key === 'Escape' || (e.key === 'Enter' && (!multiline || e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing)) e.currentTarget.blur()
      }} />
  )
}

function CaptionCanvas({ format, words, look, t, place, width, height }: { format?: CaptionFormat;  words: Spoken[]; look: CaptionLook; t: number; place(row: number): CaptionSpot; width: number; height: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [loaded, setLoaded] = useState(0)
  useEffect(() => { void document.fonts.load(fontOf(look, 40)).then(() => setLoaded((n) => n + 1), () => {}) }, [look])
  useEffect(() => {
    const ctx = canvas.current!.getContext('2d')!
    ctx.clearRect(0, 0, width, height)
    for (const page of pagesAt(words, look, t, format)) drawCaption(ctx, page.look ?? look, page.words, page.active, { ...(page.style ?? place(page.row)), page: page.page, left: page.left }, width, height, page.stair, page.age, page.times)
  }, [words, look, t, width, height, place, loaded, format])
  const mono = pagesAt(words, look, t, format).some((p) => ((p.look ?? look) as PosterLook).mono)
  return <canvas ref={canvas} width={width} height={height} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', backdropFilter: mono ? 'grayscale(1)' : undefined }} />
}

// A text wearing a caption style, painted in its layer's place so layers above cover it.
function Said({ clip, t, W, H }: { clip: Clip; t: number; W: number; H: number }) {
  const words = useMemo(() => saidOf(clip), [clip])
  const place = useCallback(() => words[0].style, [words])
  const look = captionLookOf(clip.graphic!.look)
  return look && words.length ? <CaptionCanvas words={words} look={look} t={t - clip.start} place={place} width={W} height={H} /> : null
}

// One media element per layer, all kept on the playhead. Video elements are silent; sound comes from audio layers.
// ponytail: a layer swaps files on one element, so a cut can hitch briefly; preload a second element if it shows.
export default function Preview(props: Props) {
  const copyOf = (clip: Clip) => { const job = clipJob(props.project, clip); return job ? rendered.get(jobKey(job))?.url : undefined }
  const { annotating, markArea, marks, pin, write, unpin, dropTemplate, editTemplate, act, cropping, setCropping, status, stop, project, t, playing, toggle, quality, setQuality, proxies, tool, setTool, selected, select, apply, preview, jump, word: picked, words: pickedWords, selectWord, maskEdit, setMaskEdit, picker } = props
  const layerCopy = (clip: Clip) => { const job = layerJob(props.project, clip); return job ? rendered.get(jobKey(job))?.url : undefined }
  const media = useRef(new Map<string, HTMLMediaElement>())
  const sought = useRef(new WeakMap<HTMLMediaElement, number>())
  const stage = useRef<HTMLElement>(null)
  const screen = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(0) // percent of the real frame size, 0 = fit
  const [view, setView] = useState({ x: 0, y: 0 }) // where the hand has dragged the canvas; the video itself does not move
  const [drawing, setDrawing] = useState<{ left: string; top: string; width: string; height: string } | null>(null)
  const [typing, setTyping] = useState('') // clip id of the text being edited, or "asset:index" of a caption
  const [box, setBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null)
  const [W, H] = frameSize(project)
  // Captions with a look are drawn on the canvas, word by word; the rest are plain text cut as the format says.
  const styled = captions(project).map((w) => ({ ...w, style: wordStyle(project, w) }))
  const looked = styled.filter((w) => captionLookOf(w.style.look))
  const showing = [...shownAs(styled.filter((w) => !captionLookOf(w.style.look)), project.captionFormat), ...looked.map((w) => ({ ...w, keys: [`${w.asset}:${w.index}`] }))].filter((c) => t >= c.start && t < c.end)
  const chosenWord = showing.find((c) => picked && c.asset === picked.asset && c.index === picked.index)
  const look = looked.length ? captionLookOf(looked[0].style.look) : undefined
  const videoTracks = project.tracks.filter((x) => x.kind === 'video').reverse() // bottom first
  // Adjustment layers over layer `i` colour what is under them.
  const above = (i: number) => videoTracks.slice(i + 1).flatMap((x) => {
    const c = live(project.tracks, x) ? clipAt(project.clips, x.id, t) : undefined
    return c?.graphic?.type === 'adjust' ? [{ ...c, fx: active(c.fx) }] : []
  })
  // How the adjustment layers over layer `i` move its picture.
  const carried = (i: number): React.CSSProperties | undefined => {
    let [x, y, sx, sy, alpha] = [0, 0, 1, 1, 1]
    for (const c of above(i)) {
      const fx = c.fx
      const m = motion({ enter: fx?.enter, exit: fx?.exit, zoom: fx?.zoom, face: fx?.face }, t - c.start, length(c))
      const flip = EFFECTS[fx?.effect ?? '']?.flip ?? [1, 1]
      ;[x, y, sx, sy, alpha] = [x + m.dx, y + m.dy, sx * m.scale * flip[0], sy * m.scale * flip[1], alpha * m.alpha]
    }
    return x || y || sx !== 1 || sy !== 1 || alpha !== 1 ? { transform: `translate(${x * 100}%, ${y * 100}%) scale(${sx}, ${sy})`, opacity: alpha } : undefined
  }
  const images = useRef(new Map<string, HTMLImageElement>())
  // A caption with a look is painted far from the size of its plain words, so its box is measured off the paint.
  const painted = useMemo(() => {
    const boxes: Record<number, ReturnType<typeof paintedBox>> = {}
    if (!look) return boxes
    const scratch = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d', { willReadFrequently: true })!
    for (const page of pagesAt(looked, look, t, project.captionFormat)) {
      scratch.clearRect(0, 0, W, H)
      drawCaption(scratch, page.look ?? look, page.words, page.active, { ...(page.style ?? captionStyle(project, page.row)), page: page.page }, W, H, page.stair, 10, page.times?.map(() => 0))
      boxes[page.row] = paintedBox(scratch, W, H)
    }
    return boxes
    // Pages change with the words on screen, not with every frame.
  }, [project, W, H, showing.map((w) => `${w.asset}:${w.index}`).join()])

  useEffect(() => {
    for (const track of project.tracks) {
      const el = media.current.get(track.id)
      if (!el) continue
      const found = clipAt((track.kind === 'audio' ? heard(project) : project).clips, track.id, t)
      const clip = found?.graphic ? undefined : found
      const asset = clip && project.assets.find((a) => a.id === clip.assetId)
      const on = live(project.tracks, track)
      // A rendered adjustment layer plays like a clip of its own.
      const layer = found?.graphic && track.kind === 'video' ? layerCopy(found) : undefined
      if (layer) {
        if (el.getAttribute('src') !== layer) el.src = layer
        el.muted = true
        const want = Math.max(0, t - found!.start)
        if (playing ? Math.abs(el.currentTime - want) > 0.3 && !el.seeking : Math.abs(el.currentTime - want) > 0.001) el.currentTime = want
        if (playing) void el.play().catch(() => {})
        else el.pause()
        continue
      }
      if (!clip || !asset || asset.image) { el.pause(); continue }
      // A sound effect is heard through a processed copy of the file, made by the same ffmpeg filter as the export.
      const job = track.kind === 'video' ? clipJob(project, clip) : null
      const made = job ? rendered.get(jobKey(job)) : undefined
      const url = made?.url || proxies[track.kind === 'video' ? `${asset.id}:${quality}` : audioKey(project, clip)?.key ?? ''] || asset.url
      const changed = el.getAttribute('src') !== url
      if (changed) el.src = url
      el.muted = track.kind === 'video' || !on
      el.volume = Math.min(1, valueOf(clip, 'volume', t) * fadeGain(clip.fx, t - clip.start, length(clip)))
      el.playbackRate = clip.speed ?? 1
      const want = clip.in - (made?.from ?? 0) + Math.max(0, t - clip.start) * (clip.speed ?? 1)
      const off = Math.abs(el.currentTime - want)
      // Seeking again before a slow seek has caught up would loop for ever and play no sound.
      const settled = performance.now() - (sought.current.get(el) ?? 0) > 2000
      if (changed || (playing ? off > 0.3 && !el.seeking && settled : off > 0.001)) {
        el.currentTime = want
        sought.current.set(el, performance.now())
      }
      if (playing) void el.play().catch(() => {})
      else el.pause()
    }
  })

  const ref = (id: string) => (el: HTMLMediaElement | null) => {
    if (el) media.current.set(id, el)
    else media.current.delete(id)
  }

  // Wheel over the player zooms the picture; middle-drag (or the hand tool) moves it.
  useEffect(() => {
    const el = screen.current!
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      if (e.ctrlKey || e.metaKey) return
      setZoom((z) => Math.round(Math.max(10, Math.min(800, (z || (frame.current!.offsetWidth / W) * 100) * Math.exp(-e.deltaY / 900)))))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [W])

  const pan = (e: ReactPointerEvent) => {
    e.preventDefault()
    const [x0, y0, from] = [e.clientX, e.clientY, view]
    drag((m) => setView({ x: from.x + m.clientX - x0, y: from.y + m.clientY - y0 }))
  }

  // Pointer position as a fraction of the frame.
  const point = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = frame.current!.getBoundingClientRect()
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]
  }

  // Follow the pointer and record one undo step; a press that never moved runs `plain`.
  const reshape = (e: ReactPointerEvent, make: (x: number, y: number, m: PointerEvent) => Project, plain?: () => void) => {
    const [x0, y0] = [e.clientX, e.clientY]
    let result: Project | null = null
    drag(
      (m) => {
        if (!result && Math.hypot(m.clientX - x0, m.clientY - y0) < 4) return
        preview((result = make(...point(m), m)))
      },
      () => (result ? apply(project, result) : plain?.()),
    )
  }

  const withClip = (clip: Clip, change: Partial<Clip>): Project => ({ ...project, clips: project.clips.map((c) => (c === clip ? { ...c, ...change } : c)) })
  const withGraphic = (clip: Clip, graphic: Graphic) => withClip(clip, { graphic })

  // Everything selected, clips and captions alike, moved by the same distance in the frame.
  const together = (dx: number, dy: number): Project => {
    const words = { ...project.words }
    for (const w of captions(project, true)) {
      if (!pickedWords.has(`${w.asset}:${w.index}`)) continue
      const at = wordStyle(project, w)
      words[w.asset] = words[w.asset].map((o, i) => (i === w.index ? { ...o, style: { ...o.style, x: at.x + dx, y: at.y + dy } } : o))
    }
    return {
      ...project, words,
      clips: project.clips.map((c) => {
        if (!selected.has(c.id) || project.tracks.find((x) => x.id === c.track)?.kind !== 'video') return c
        if (c.graphic) return { ...c, graphic: moveBy(c.graphic, dx, dy) }
        return setFx(c, { x: (fxAt(c, t)?.x ?? 0.5) + dx, y: (fxAt(c, t)?.y ?? 0.5) + dy }, t)
      }),
    }
  }

  const down = (e: ReactPointerEvent) => {
    if (e.button === 1 || (e.button === 0 && tool === 'hand')) return pan(e)
    if (e.button !== 0) return
    const [x, y] = point(e)
    // Asked to point something out: a box, or a click.
    if (picker) {
      e.preventDefault()
      const rect = (m: { clientX: number; clientY: number }) => { const [x2, y2] = point(m); return [Math.min(x, x2), Math.min(y, y2), Math.abs(x2 - x), Math.abs(y2 - y)] as const }
      return drag(
        (m) => { const [a, b, c, d] = rect(m); setDrawing({ left: `${a * 100}%`, top: `${b * 100}%`, width: `${c * 100}%`, height: `${d * 100}%` }) },
        (m) => { setDrawing(null); picker.done(...rect(m)) },
      )
    }
    if (objecting) return setUi({ 'object.points': JSON.stringify([...points, [x, y, ui['object.tool'] === 'Remove' ? 0 : 1]]) })
    if (tool === 'zoom') {
      const now = zoom || Math.round((frame.current!.offsetWidth / W) * 100)
      return setZoom(Math.round(Math.max(10, Math.min(800, now * (e.altKey ? 0.8 : 1.25)))))
    }
    if (tool === 'text' || tool === 'vtext') {
      e.preventDefault()
      const rect = (x2: number, y2: number) => ({ x: (x + x2) / 2, y: (y + y2) / 2, w: Math.abs(x2 - x), h: Math.abs(y2 - y) })
      // Drag out a box to type inside it; a plain click starts free text at that point.
      return drag(
        (m) => {
          const r = rect(...point(m))
          setDrawing({ left: `${(r.x - r.w / 2) * 100}%`, top: `${(r.y - r.h / 2) * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` })
        },
        (m) => {
          setDrawing(null)
          const r = rect(...point(m))
          const boxed = tool === 'text' && r.w > 0.03 && r.h > 0.03
          const made = addGraphic(project, boxed
            ? { type: 'text', ...r, box: true, align: 'left', size: 0.06, color: '#ffffff', text: '' }
            : { type: 'text', x, y, w: 0.4, h: 0.1, size: 0.08, color: '#ffffff', text: 'Text', vertical: tool === 'vtext' }, t)
          apply(project, made.project)
          select(new Set([made.id]))
          setTyping(made.id)
          setTool('select')
        },
      )
    }
    if (tool === 'rect' || tool === 'ellipse' || tool === 'polygon' || tool === 'triangle' || tool === 'star') {
      let result: { project: Project; id: string } | null = null
      return drag(
        (m) => {
          let [x2, y2] = point(m)
          if (m.shiftKey) {
            const side = Math.max(Math.abs(x2 - x) * W, Math.abs(y2 - y) * H)
            x2 = x + (Math.sign(x2 - x) * side) / W
            y2 = y + (Math.sign(y2 - y) * side) / H
          }
          result = addGraphic(project, { type: tool, x: (x + x2) / 2, y: (y + y2) / 2, w: Math.abs(x2 - x), h: Math.abs(y2 - y), size: 0.012, color: '#6d8dff' }, t)
          preview(result.project)
        },
        () => {
          if (!result) return
          apply(project, result.project)
          select(new Set([result.id]))
          setTool('select')
        },
      )
    }

    // Selection: drag a picture, shape or text to move it; click text to type in it.
    const hit = (e.target as Element).closest<HTMLElement>('[data-clip]')?.dataset.clip
    const clip = project.clips.find((c) => c.id === hit)
    selectWord(null)
    if (!clip) return select(new Set())
    e.preventDefault()
    const one = new Set(linked(project.clips, clip.id))
    // Pressing one of several selected things moves all of them.
    if (selected.has(clip.id) && (pickedWords.size || [...selected].some((id) => !one.has(id)))) return reshape(e, (x2, y2) => together(x2 - x, y2 - y))
    select(one)
    const g = clip.graphic
    reshape(e, (x2, y2) => {
      const [dx, dy] = [x2 - x, y2 - y]
      if (g) return withGraphic(clip, moveBy(g, dx, dy))
      return withClip(clip, { fx: setFx(clip, { x: (fxAt(clip, t)?.x ?? 0.5) + dx, y: (fxAt(clip, t)?.y ?? 0.5) + dy }, t).fx })
    })
  }

  const pressCaption = (e: ReactPointerEvent, w: (typeof showing)[number]) => {
    if (e.button !== 0 || tool !== 'select') return
    e.stopPropagation()
    e.preventDefault()
    if (w.keys.some((k) => pickedWords.has(k)) && (selected.size || pickedWords.size > w.keys.length)) {
      const [x0, y0] = point(e)
      return reshape(e, (x2, y2) => together(x2 - x0, y2 - y0))
    }
    select(new Set())
    selectWord({ asset: w.asset, index: w.index })
    const style = captionStyle(project, w.row)
    const at = wordStyle(project, w)
    const [x, y] = point(e)
    // Dragging places the whole caption layer, unless this caption (or all of them) was given its own place.
    reshape(e, (x2, y2) => {
      const moved = { x: at.x + x2 - x, y: at.y + y2 - y }
      if (w.style?.x !== undefined || w.style?.y !== undefined || 'accent' in (captionLookOf(at.look) ?? {})) return { ...project, words: { ...project.words, [w.asset]: project.words[w.asset].map((o, i) => (i === w.index ? { ...o, style: { ...o.style, ...moved } } : o)) } }
      if (project.captionText?.x !== undefined || project.captionText?.y !== undefined) return { ...project, captionText: { ...project.captionText, ...moved } }
      return { ...project, captionStyle: { ...project.captionStyle, [w.row]: { ...style, ...moved } } }
    })
  }

  // The corner handles. Text and captions scale; shapes stretch about their centre.
  const showingClips = videoTracks.filter((x) => live(project.tracks, x)).flatMap((x) => clipAt(project.clips, x.id, t) ?? [])
  const shape = showingClips.find((c) => selected.has(c.id))
  // While the Inspector's Mask section is open, the mask's handles take the place of the clip's.
  const shapeAsset = shape && !shape.graphic ? project.assets.find((a) => a.id === shape.assetId) : undefined
  const whole = shape?.graphic?.type === 'adjust'
  const maskPlace = (c: Clip) => (whole ? { cx: W / 2, cy: H / 2, w: W, h: H, sx: 1, sy: 1, angle: 0 } : placed({ ...c, fx: active(fxAt(c, t)) }, shapeAsset!, W, H, project.scaling === 'fill', t))
  const localMask = maskEdit?.local
  const editMask = tool === 'select' && !playing && shape && (shapeAsset || whole) && maskEdit?.id === shape.id
    ? localMask === undefined ? active(shape.fx)?.mask : shape.fx?.color?.locals?.[localMask]?.mask : undefined
  const withMask = (mask: NonNullable<typeof editMask>) => (localMask === undefined ? { ...shape!.fx, mask }
    : { ...shape!.fx, color: { ...shape!.fx!.color, locals: shape!.fx!.color!.locals!.map((l, i) => (i === localMask ? { ...l, mask } : l)) } })
  const target = typing || editMask ? '' : shape?.id ?? (chosenWord ? `${chosenWord.asset}:${chosenWord.index}` : '')
  useLayoutEffect(() => {
    const el = target && frame.current!.querySelector(`[data-box="${target}"]`)
    let next: typeof box = null
    if (el) {
      const r = el.getBoundingClientRect()
      const f = frame.current!.getBoundingClientRect()
      next = { left: r.left - f.left, top: r.top - f.top, width: r.width, height: r.height }
    }
    if (JSON.stringify(next) !== JSON.stringify(box)) setBox(next)
  })

  const pressCorner = (e: ReactPointerEvent) => {
    e.stopPropagation()
    e.preventDefault()
    const f = frame.current!.getBoundingClientRect()
    const cx = f.left + box!.left + box!.width / 2
    const cy = f.top + box!.top + box!.height / 2
    const from = Math.hypot(e.clientX - cx, e.clientY - cy) || 1
    reshape(e, (_x, _y, m) => {
      const k = Math.max(0.05, Math.hypot(m.clientX - cx, m.clientY - cy) / from)
      if (!shape) {
        const style = captionStyle(project, chosenWord!.row)
        return { ...project, captionStyle: { ...project.captionStyle, [chosenWord!.row]: { ...style, size: Math.min(0.5, style.size * k) } } }
      }
      if (!shape.graphic) return withClip(shape, { fx: setFx(shape, { scale: Math.min(20, (fxAt(shape, t)?.scale ?? 1) * k) }, t).fx })
      const g = shape.graphic
      if (g.type === 'text') return withGraphic(shape, { ...g, size: Math.min(1, g.size * k), ...(g.box && { w: g.w * k, h: g.h * k }) })
      if (g.type === 'path') {
        const [px, py] = [(box!.left + box!.width / 2) / f.width, (box!.top + box!.height / 2) / f.height]
        return withGraphic(shape, { ...g, points: g.points!.map(([a, b]): [number, number] => [px + (a - px) * k, py + (b - py) * k]) })
      }
      if (m.shiftKey) return withGraphic(shape, { ...g, w: g.w * k, h: g.h * k })
      return withGraphic(shape, { ...g, w: Math.max(0.01, (Math.abs(m.clientX - cx) * 2) / f.width), h: Math.max(0.01, (Math.abs(m.clientY - cy) * 2) / f.height) })
    })
  }

  // The round handle above the box turns a picture, text or shape. Shift snaps to 15 degrees.
  const pressRotate = (e: ReactPointerEvent) => {
    e.stopPropagation()
    e.preventDefault()
    const f = frame.current!.getBoundingClientRect()
    const cx = f.left + box!.left + box!.width / 2
    const cy = f.top + box!.top + box!.height / 2
    const angle = (m: { clientX: number; clientY: number }) => (Math.atan2(m.clientY - cy, m.clientX - cx) * 180) / Math.PI
    const from = angle(e)
    const g = shape!.graphic
    const was = (g ? g.rotation : fxAt(shape!, t)?.rotation) ?? 0
    reshape(e, (_x, _y, m) => {
      let now = was + angle(m) - from
      if (m.shiftKey) now = Math.round(now / 15) * 15
      now = Math.round(((((now + 180) % 360) + 360) % 360) - 180)
      return g ? withGraphic(shape!, { ...g, rotation: now }) : withClip(shape!, { fx: setFx(shape!, { rotation: now }, t).fx })
    })
  }

  // The side handles resize the box itself: text wraps to the new width, shapes stretch. The other side stays put.
  const pressEdge = (e: ReactPointerEvent, edge: 'l' | 'r' | 't' | 'b') => {
    e.stopPropagation()
    e.preventDefault()
    const f = frame.current!.getBoundingClientRect()
    const g = shape!.graphic!
    const k = g.scale ?? 1
    const angle = ((g.rotation ?? 0) * Math.PI) / 180
    const across = edge === 'l' || edge === 'r'
    const sign = edge === 'r' || edge === 'b' ? 1 : -1
    const [ux, uy] = across ? [Math.cos(angle), Math.sin(angle)] : [-Math.sin(angle), Math.cos(angle)]
    const size = drawGraphic(scratch, g, W, H)
    const was = across ? size.w : size.h
    const [x0, y0] = [e.clientX, e.clientY]
    reshape(e, (_x, _y, m) => {
      const moved = (((m.clientX - x0) * ux + (m.clientY - y0) * uy) * W) / f.width
      const now = Math.max(20, was + (sign * moved) / k)
      const shift = (sign * (now - was) * k) / 2
      return withGraphic(shape!, {
        ...g, ...(g.type === 'text' && { box: true }), w: across ? now / W : size.w / W, h: across ? size.h / H : now / H,
        x: g.x + (shift * ux) / W, y: g.y + (shift * uy) / H,
      })
    })
  }
  const sides = shape?.graphic && shape.graphic.type !== 'path' && !shape.graphic.vertical

  // Cropping shows the whole picture with the new edges drawn over it.
  const cropped = shape && shape.id === cropping && shapeAsset ? shape : undefined
  useEffect(() => { if (cropping && !selected.has(cropping)) setCropping('') }, [selected, cropping])
  let cropBox: Box | undefined
  if (cropped) {
    const p = placed({ ...cropped, fx: active(fxAt(cropped, t)) }, shapeAsset!, W, H, project.scaling === 'fill', t)
    const [w, h] = [p.w * Math.abs(p.sx), p.h * Math.abs(p.sy)]
    cropBox = { left: ((p.cx - w / 2) * 100) / W, top: ((p.cy - h / 2) * 100) / H, width: (w * 100) / W, height: (h * 100) / H, angle: (p.angle * 180) / Math.PI, flipX: p.sx < 0, flipY: p.sy < 0 }
  }

  // Picking the object to cut out: clicks on the picture are stored on the clip.
  const ui = shape?.fx?.ui ?? {}
  const objecting = !!ui['object.editing']
  const points: [number, number, number][] = objecting && ui['object.points'] ? JSON.parse(String(ui['object.points'])) : []
  const setUi = (change: Record<string, number | string | boolean>) => apply(project, withClip(shape!, { fx: { ...shape!.fx, ui: { ...ui, ...change } } }))
  useEffect(() => { if (objecting) stop() }, [objecting])

  // The box you type in looks like the drawn text.
  const typingStyle = (g: Graphic): React.CSSProperties => {
    const look = textLook(g, W, H)
    return {
      ...textStyle(g.x, g.y, g.size, g.color), fontFamily: look.family, fontWeight: look.weight, fontStyle: g.italic ? 'italic' : undefined,
      textDecoration: g.underline ? 'underline' : undefined, textTransform: g.caps ? 'uppercase' : undefined, textAlign: look.align,
      lineHeight: g.leading ?? 1.2, letterSpacing: `${g.tracking ?? 0}em`, background: g.background ?? undefined,
      WebkitTextStroke: look.stroke ? `${look.stroke.width * 2}em ${look.stroke.color}` : '0',
      textShadow: g.shadow ? `.08em .08em .1em ${g.shadow}` : undefined, rotate: `${g.rotation ?? 0}deg`, scale: String(g.scale ?? 1),
      ...(g.box && { width: `${g.w * 100}%`, minHeight: `${g.h * 100}%`, whiteSpace: 'pre-wrap' }),
    }
  }

  const textStyle = (x: number, y: number, size: number, color: string): React.CSSProperties =>
    ({ left: `${x * 100}%`, top: `${y * 100}%`, fontSize: `${(size * 100 * Math.min(W, H)) / W}cqw`, color })

  const typed = project.clips.find((c) => c.id === typing)

  return (
    <main ref={stage}>
      <div className="screen" ref={screen} onPointerDown={(e) => { if (e.target === e.currentTarget && (e.button === 1 || tool === 'hand')) pan(e) }}>
        <div
          ref={frame}
          data-frame=""
          className={`frame tool-${tool}${objecting ? ' picking' : ''}`}
          style={{ width: zoom ? (W * zoom) / 100 : `min(100cqw, ${(100 * W) / H}cqh)`, aspectRatio: `${W} / ${H}`, translate: `${view.x}px ${view.y}px` }}
          onPointerDown={(e) => {
            if (!annotating || e.button !== 0) return down(e)
            e.preventDefault()
            const [x, y] = point(e)
            if (!markArea) return pin(x, y)
            window.addEventListener('pointerup', (up) => {
              const clamp = (v: number) => Math.max(0, Math.min(1, v))
              const [x1, y1] = point(up).map(clamp)
              const [w, h] = [Math.abs(x1 - x), Math.abs(y1 - y)]
              // A click without a drag is a point.
              if (w > 0.02 && h > 0.02) pin(Math.min(x, x1), Math.min(y, y1), w, h)
              else pin(x, y)
            }, { once: true })
          }}
          onDragOver={(e) => { if (e.dataTransfer.types.includes('stock')) e.preventDefault() }}
          onDrop={(e) => {
            const item = JSON.parse(e.dataTransfer.getData('stock') || '{}')
            if (!item.template) return
            e.preventDefault()
            e.stopPropagation()
            dropTemplate(item.template, ...point(e))
          }}
          onDoubleClick={(e) => {
            if (tool !== 'select') return
            const target = e.target as HTMLElement
            const id = target.closest<HTMLElement>('[data-clip]')?.dataset.clip
            if (project.clips.find((c) => c.id === id)?.graphic?.type === 'text') setTyping(id!)
            if (project.clips.find((c) => c.id === id)?.graphic?.type === 'template') editTemplate()
            const caption = target.closest<HTMLElement>('.caption')?.dataset.box
            if (caption) setTyping(caption)
            // A picture or video is picked by double-clicking it; the top one under the pointer wins.
            const picture = project.clips.find((c) => c.id === id)
            if (picture && !picture.graphic) { select(new Set([picture.id])); selectWord(null) }
          }}
        >
          {marks.map((m, i) => m.x !== undefined && Math.abs(m.t - t) < 0.5 && (
            <Fragment key={m.id}>
            {m.w !== undefined && <div className="mark-box" style={{ left: `${m.x * 100}%`, top: `${m.y! * 100}%`, width: `${m.w * 100}%`, height: `${m.h! * 100}%` }} />}
            <div className="pin" style={{ left: `${m.x * 100}%`, top: `${m.y! * 100}%` }} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
              <b>{i + 1}</b>
              <input autoFocus aria-label={`Note ${i + 1} on the video`} placeholder="Write what to change" value={m.note ?? ''} onChange={(e) => write(m.id, e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur() }} />
              <button aria-label={`Remove note ${i + 1}`} onClick={() => unpin(m.id)}>×</button>
            </div>
            </Fragment>
          ))}
          <div className="picture">
            {videoTracks.map((x, i) => {
              const found = clipAt(project.clips, x.id, t)
              const at = found && active(fxAt(found, t))
              const clip = found && { ...found, fx: found.id === cropped?.id ? { ...at, crop: undefined } : at }
              const asset = clip && project.assets.find((a) => a.id === clip.assetId)
              const on = live(project.tracks, x)
              const made = clip && asset && on ? place(clip, asset, W, H, project.scaling === 'fill', t) : undefined
              const style = made?.style ?? { visibility: 'hidden' as const }
              const hit = (shown: boolean) => (shown && on ? { 'data-clip': clip!.id, 'data-box': clip!.id } : {})
              const look = made && asset ? lookFor(clip!, asset, W, H, project.scaling === 'fill', t, above(i)) : null
              // A graded picture is drawn by GradeCanvas; the element under it only supplies the frames.
              const layer = on && clip?.graphic ? layerCopy(found!) : undefined
              const source = layer ? { left: 0, top: 0, width: '100%', height: '100%' } : look ? { ...style, visibility: 'hidden' as const } : style
              return (
                <Fragment key={x.id}>
                <div className="layer" style={carried(i)}>
                  <video ref={ref(x.id)} muted preload="auto" style={asset?.image ? { visibility: 'hidden' } : source} {...hit(!!asset && !asset.image && !look)} />
                  {asset?.image && <img ref={(el) => { if (el) images.current.set(x.id, el) }} src={copyOf(clip!) ?? asset.url} alt="" draggable={false} style={source} {...hit(!look)} />}
                  {look && <GradeCanvas look={look} style={style} source={() => (asset!.image ? images.current.get(x.id) : (media.current.get(x.id) as HTMLVideoElement | undefined))} {...hit(true)} />}
                  {made?.line && <img src={made.line.src} alt="" style={made.line.style} />}
                  {clip?.graphic?.type === 'template' && on && <Motion clip={clip} t={t} style={moved(clip, t, W, H)} />}
                  {clip?.graphic && clip.graphic.type !== 'adjust' && clip.graphic.type !== 'template' && on && <Drawing g={clip.graphic} W={W} H={H} id={clip.id} hidden={clip.id === typing} style={{ ...moved(clip, t, W, H), ...(clip.graphic.look && { opacity: 0 }) }} />}
                  {clip?.graphic?.type === 'text' && clip.graphic.look && on && clip.id !== typing && <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', ...moved(clip, t, W, H) }}><Said clip={clip} t={t} W={W} H={H} /></div>}
                </div>
                  {clip?.graphic?.type === 'adjust' && on && <Adjust clip={clip} W={W} H={H} t={t} />}
                </Fragment>
              )
            })}
          </div>
          {picker && <div className="pick-hint">{picker.hint}</div>}
          {drawing && <div className="drawing" style={drawing} />}
          {typed?.graphic && (
            <Editable key={typed.id} className="onvideo" multiline box={typed.id} text={typed.graphic.text ?? ''} style={typingStyle(typed.graphic)}
              save={(value) => {
                setTyping('')
                const text = (value ?? typed.graphic!.text ?? '').trim()
                // A box left empty is not kept.
                if (!text) apply(project, { ...project, clips: project.clips.filter((c) => c !== typed) })
                else if (text !== typed.graphic!.text) apply(project, withGraphic(typed, { ...typed.graphic!, text }))
              }} />
          )}
          {look && <CaptionCanvas format={project.captionFormat} words={looked} look={look} t={t} place={(row) => captionStyle(project, row)} width={W} height={H} />}
          {showing.map((w) => {
            const id = `${w.asset}:${w.index}`
            const s = wordStyle(project, w)
            const style = textStyle(s.x, s.y, s.size, s.color ?? '#fff')
            if (s.font) style.fontFamily = `'${s.font}', 'Nirmala UI', sans-serif`
            if (s.outline || s.width !== undefined) style.WebkitTextStroke = `${s.width === undefined ? '.14em' : `${(200 * s.width * Math.min(W, H)) / 1080 / W}cqw`} ${s.outline ?? '#000'}`
            // With a look chosen the words are drawn on the canvas; this box is only for selecting and editing.
            const at = captionLookOf(s.look) && typing !== id ? painted[w.row] : null
            if (captionLookOf(s.look) && typing !== id) Object.assign(style, { color: 'transparent', textShadow: 'none', WebkitTextStroke: '0' })
            if (at) Object.assign(style, { left: `${at.x * 100}%`, top: `${at.y * 100}%`, width: `${at.w * 100}%`, height: `${at.h * 100}%`, overflow: 'hidden' })
            return typing === id && w.keys.length === 1 ? (
              <Editable key={id} className="onvideo" box={id} text={w.text} style={style}
                save={(value) => { setTyping(''); if (value !== null) { const next = editWord(project, w.asset, w.index, value); if (next !== project) apply(project, next) } }} />
            ) : (
              <div key={id} className="onvideo caption" data-box={id} style={style} onPointerDown={(e) => pressCaption(e, w)}>{w.text}</div>
            )
          })}
          {editMask && (
            <MaskControls
              placed={maskPlace(shape!)} mask={editMask} W={W} H={H}
              dot={(6 * W) / (frame.current?.offsetWidth || W)} node={maskEdit!.node} setNode={(node) => setMaskEdit({ ...maskEdit!, id: shape!.id, node })}
              drag={(e, make) => {
                if (e.button !== 0) return
                e.stopPropagation()
                e.preventDefault()
                const p = maskPlace(shape!)
                reshape(e, (x, y) => withClip(shape!, { fx: withMask(make(...toPicture(p, x * W, y * H))) }))
              }}
              add={(e) => {
                e.stopPropagation()
                e.preventDefault()
                const [x, y] = point(e)
                return toPicture(maskPlace(shape!), x * W, y * H)
              }}
              change={(mask) => apply(project, withClip(shape!, { fx: withMask(mask) }))}
            />
          )}
          {points.map(([px, py, add], i) => <i key={i} className={add ? 'point' : 'point remove'} style={{ left: `${px * 100}%`, top: `${py * 100}%` }} />)}
          {cropped && cropBox && (
            <Cropper key={cropped.id} box={cropBox} start={cropped.fx?.crop ?? { l: 0, t: 0, r: 0, b: 0 }} cancel={() => setCropping('')}
              done={(crop: Cut) => { apply(project, withClip(cropped, { fx: { ...cropped.fx, crop: crop.l || crop.t || crop.r || crop.b ? crop : undefined } })); setCropping('') }} />
          )}
          {box && target && !cropped && !objecting && (
            <div className="handles" style={box}>
              {['nw', 'ne', 'sw', 'se'].map((c) => <i key={c} className={c} onPointerDown={pressCorner} />)}
              {shape && shape.graphic?.type !== 'path' && <i className="rot" title="Drag to rotate (Shift: 15 degree steps)" onPointerDown={pressRotate} />}
              {sides && (['l', 'r', 't', 'b'] as const).map((c) => <i key={c} className={c} onPointerDown={(e) => pressEdge(e, c)} />)}
            </div>
          )}
        </div>
      </div>
      {box && target && !cropped && !objecting && !playing && tool === 'select' && shape && (
        <ClipBar act={act} media={!shape.graphic}  />
      )}
      {objecting && (
        <ObjectBar tool={String(ui['object.tool'] ?? 'Add')} points={points.length}
          pick={(v) => setUi({ 'object.tool': v })}
          useFrame={() => { setUi({ 'object.frame': t, 'object.points': '[]' }); status(`Picking on the frame at ${timecode(t, project.fps || 30)}.`) }}
          cancel={() => setUi({ 'object.editing': false, 'object.points': '[]' })}
          done={() => { setUi({ 'object.editing': false }); status('Object cutout needs an AI model that is not installed yet, so nothing was cut. Your points are saved.') }} />
      )}
      {project.tracks.filter((x) => x.kind === 'audio').map((x) => <audio key={x.id} ref={ref(x.id)} preload="auto" />)}
      {props.full && <input className="seekline" type="range" aria-label="Position" min={0} max={duration(project.clips) || 1} step={0.001} value={t} onChange={(e) => props.seek(+e.target.value)} />}
      <div className="view">
        {props.full && <>
          <Dropdown title="Frame shape" value={project.ratio} options={RATIO_NAMES.some(([v]) => v === project.ratio) ? RATIO_NAMES : [...RATIO_NAMES, [project.ratio, `${W}×${H}`]]} set={props.ratio} />
          <button title="Import media" aria-label="Import media" onClick={props.addMedia}><Plus /></button>
        </>}
        <output className="now">{timecode(t, project.fps || 30)}<span> / {timecode(duration(project.clips), project.fps || 30)}</span></output>
        <Dropdown title="Preview zoom" value={zoom} options={ZOOMS} set={(z) => { setZoom(z); setView({ x: 0, y: 0 }) }} />
        <span className="transport">
          <button title="Previous cut" onClick={() => jump(-1)}><SkipBack /></button>
          <button title="Play / pause (Space)" onClick={toggle}>{playing ? <Pause /> : <Play />}</button>
          <button title="Next cut" onClick={() => jump(1)}><SkipForward /></button>
          <button title="Repeat" aria-label="Repeat" aria-pressed={props.loop} onClick={() => props.setLoop(!props.loop)}><Repeat /></button>
        </span>
        <Dropdown title="Preview quality (lower is smoother)" value={quality} options={QUALITY} set={setQuality} />
        <button title="Full screen" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : stage.current!.requestFullscreen())}><Maximize /></button>
        {props.full && <>
          <button title="Save this frame as a picture" aria-label="Save this frame as a picture" onClick={() => {
            const r = frame.current!.getBoundingClientRect()
            select(new Set())
            // Two frames later the selection handles are gone from the screen.
            requestAnimationFrame(() => requestAnimationFrame(() => void window.api.snapshot({ x: r.x, y: r.y, width: r.width, height: r.height }).catch((e: Error) => status(e.message))))
          }}><Camera /></button>
          <button className="export" onClick={props.save} disabled={!props.canSave}><Download /> Export</button>
        </>}
      </div>
    </main>
  )
}
