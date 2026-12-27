// The small timeline under the studio's video: scrub the cut, pick a stretch when Select is on, or open the full editor.
import { useRef, useState, type PointerEvent } from 'react'
import { AudioLines, Film, Layers, MessageSquarePlus, SquareDashedMousePointer, SquarePen, Type } from 'lucide-react'
import Meter from './Meter'
import { captions, type Project } from './project'
import { captionLookOf } from './captionDraw'
import { lines } from './srt'
import { end, length } from './timeline'
import { PEAKS, type Mark, type Strip } from './TimelineView'

type Props = { project: Project; t: number; playing: boolean; duration: number; peaks: Record<string, number[]>; strips: Record<string, Strip>; marks: Mark[]; seek(t: number): void; mark(at: number, to?: number): void; open(): void }

export default function StudioTimeline({ project, t, playing, duration, peaks, strips, marks, seek, mark, open }: Props) {
  const [drag, setDrag] = useState<[number, number] | null>(null)
  const [selecting, setSelecting] = useState(false)
  const area = useRef<HTMLDivElement>(null)
  const total = duration || 1
  const pct = (s: number) => `${(Math.max(0, Math.min(total, s)) / total) * 100}%`
  const at = (e: { clientX: number }) => {
    const r = area.current!.getBoundingClientRect()
    return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * total
  }
  // Dragging moves the playhead. With Select on, one drag picks a stretch instead and makes a mark of it.
  const down = (e: PointerEvent) => {
    if (e.button !== 0 || !duration) return
    const from = at(e)
    seek(from)
    // A press on the video may be the start of carrying it to the AI, so it is left to the browser.
    if ((e.target as Element).closest('[draggable="true"]')) return
    e.preventDefault()
    const move = (m: globalThis.PointerEvent) => { if (selecting) setDrag([from, at(m)]); seek(at(m)) }
    const up = (u: globalThis.PointerEvent) => {
      window.removeEventListener('pointermove', move)
      setDrag(null)
      const to = at(u)
      if (selecting && Math.abs(to - from) > total / 100) { mark(Math.min(from, to), Math.max(from, to)); setSelecting(false) }
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up, { once: true })
  }
  // About six labelled seconds along the top.
  const step = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find((s) => total / s <= 7) ?? 1200
  const ticks = duration ? Array.from({ length: Math.floor(total / step) + 1 }, (_, i) => i * step).filter((s) => s < total * 0.95) : []
  const on = (kind: 'video' | 'audio') => project.clips.filter((c) => !c.disabled && project.tracks.find((x) => x.id === c.track)?.kind === kind)
  // A still picture or see-through video shown over footage (a logo, an animation) is a graphic, not part of the video.
  const media = on('video').filter((c) => !c.graphic)
  const still = (id: string) => { const a = project.assets.find((a) => a.id === id); return !!(a?.image || a?.alpha) }
  const stills = media.some((c) => !still(c.assetId)) ? media.filter((c) => still(c.assetId)) : []
  const pictures = media.filter((c) => !stills.includes(c))
  // The whole video of this timeline, as the files behind it.
  const footage = [...new Set(pictures.map((c) => c.assetId))]
  const words = lines(captions(project), 5, 0.4)
  // Titles and shapes get a layer of their own above the footage.
  const graphics = [...on('video').filter((c) => c.graphic), ...stills]
  const name = (Icon: typeof Film, label: string, count: number) => <span className={label.toLowerCase()}><Icon /> {label} <em>{count}</em></span>
  const look = captionLookOf(project.captionLook ?? captions(project)[0]?.style?.look)
  const picked: [number, number][] = [...marks.flatMap((m): [number, number][] => (m.to === undefined ? [] : [[m.t, m.to]])), ...(drag ? [[Math.min(...drag), Math.max(...drag)] as [number, number]] : [])]
  // Loudness across a clip, as bars.
  const wave = (assetId: string, from: number, long: number) => {
    const all = peaks[assetId]
    if (!all?.length) return ''
    const n = Math.max(1, Math.round((long / total) * 130))
    return Array.from({ length: n }, (_, i) => {
      const a = Math.floor((from + (long * i) / n) * PEAKS)
      const loud = Math.max(0, ...all.slice(a, Math.floor(a + (long * PEAKS) / n) + 1))
      const h = Math.max(1, Math.min(1, loud) * 18)
      return `M${((i + 0.5) / n) * 100} ${10 - h / 2}v${h}`
    }).join('')
  }
  return (
    <div className="mini">
      <header>
        <small>Timeline</small>
        <button disabled={!duration} aria-pressed={selecting} title="Then drag on the timeline to pick a stretch" onClick={() => setSelecting(!selecting)}><SquareDashedMousePointer /> {selecting ? 'Drag to select' : 'Select'}</button>
        <button disabled={!duration} onClick={() => mark(t)}><MessageSquarePlus /> Comment here</button>
        <button onClick={open}><SquarePen /> Open in editor</button>
      </header>
      <div className="mrows">
        <div className="mnames">
          <span />
          {!!words.length && name(Type, 'Captions', words.length)}
          {!!graphics.length && name(Layers, 'Graphics', graphics.length)}
          {name(Film, 'Video', pictures.length)}
          {name(AudioLines, 'Audio', on('audio').length)}
        </div>
        <div className={selecting ? 'mlanes selecting' : 'mlanes'} ref={area} onPointerDown={down} onDoubleClick={open} title={selecting ? 'Drag over the part you mean' : 'Drag to move the playhead, drag the video into the AI box, double-click to edit'}>
          <div className="mruler">{ticks.map((s) => <span key={s} style={{ left: pct(s) }}>{`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`}</span>)}</div>
          {!!words.length && <div className="mlane mwords">{words.map((l, i) => {
            const said = l.map((w) => w.text).join(' ')
            const long = l.at(-1)!.end - l[0].start
            // A narrow block stays a plain bar; a couple of cut-off letters say nothing.
            return <i key={i} title={said} style={{ left: pct(l[0].start), width: pct(long) }}>{long / total > 0.08 ? said : ''}</i>
          })}</div>}
          {!!graphics.length && <div className="mlane mgraphics">{graphics.map((c) => {
            const said = c.graphic ? (c.graphic.type === 'text' ? c.graphic.text : '') : project.assets.find((a) => a.id === c.assetId)?.name ?? ''
            return <i key={c.id} title={said} style={{ left: pct(c.start), width: pct(length(c)) }}>{length(c) / total > 0.08 ? said : ''}</i>
          })}</div>}
          <div className="mlane mvideo">
            {pictures.map((c) => {
              const asset = project.assets.find((a) => a.id === c.assetId)
              const strip = strips[c.assetId]
              const thumb = (strip && strip.count === 1 ? strip.url : asset?.thumb) ?? ''
              return <i key={c.id} draggable={!selecting} onDragStart={(e) => { e.dataTransfer.setData('asset', footage.join(',')); e.dataTransfer.effectAllowed = 'copy' }} title={selecting ? undefined : 'Drag into the AI box to give it this video'} style={{ left: pct(c.start), width: pct(length(c)), backgroundImage: thumb ? `url("${thumb}")` : undefined }} />
            })}
            {look && <b>#{look.label.replace(/\s+/g, '')}</b>}
          </div>
          <div className="mlane maudio">
            {on('audio').map((c) => (
              <i key={c.id} style={{ left: pct(c.start), width: pct(end(c) - c.start) }}>
                <svg viewBox="0 0 100 20" preserveAspectRatio="none"><path d={wave(c.assetId, c.in, c.out - c.in)} /></svg>
              </i>
            ))}
          </div>
          {picked.map(([a, b], i) => <div key={i} className="mrange" style={{ left: pct(a), width: pct(b - a) }} />)}
          <div className="mhead" style={{ left: pct(t) }} />
        </div>
        <Meter project={project} t={t} playing={playing} peaks={peaks} />
      </div>
    </div>
  )
}
