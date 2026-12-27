import { useRef, useState } from 'react'
import { GripVertical, Maximize, Pause, Play, X } from 'lucide-react'
import { carrying } from './drag'
import { timecode } from './TimelineView'
import type { Asset } from './project'

// A file from the media pool, played on its own. In and Out mark the part that a drag takes to the timeline.
export default function SourceViewer({ asset, startAt }: { asset: Asset; startAt?: number }) {
  const media = useRef<HTMLVideoElement>(null)
  const [t, setT] = useState(startAt ?? 0)
  const [playing, setPlaying] = useState(false)
  const [marks, setMarks] = useState<{ in?: number; out?: number }>({})
  const from = marks.in ?? 0
  const to = marks.out ?? asset.duration
  const pct = (v: number) => `${(v / asset.duration) * 100}%`
  const toggle = () => { const m = media.current!; if (m.paused) void m.play(); else m.pause() }
  // A new In after the Out (or the other way round) drops the older mark.
  const markIn = () => setMarks((m) => ({ in: t, out: m.out !== undefined && m.out > t ? m.out : undefined }))
  const markOut = () => setMarks((m) => ({ in: m.in !== undefined && m.in < t ? m.in : undefined, out: t }))
  const drag = {
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.setData('asset', asset.id)
      e.dataTransfer.effectAllowed = 'copy'
      carrying.ids = [asset.id]
      carrying.range = to - from < asset.duration - 0.01 && to - from > 0.04 ? [from, to] : undefined
    },
    onDragEnd: () => { carrying.ids = []; carrying.range = undefined },
  }
  return (
    <div className="source" tabIndex={-1} onKeyDown={(e) => {
      const key = e.key.toLowerCase()
      const run = key === 'i' ? markIn : key === 'o' ? markOut : key === ' ' ? toggle : null
      if (!run || e.ctrlKey || e.metaKey) return
      e.preventDefault()
      e.stopPropagation()
      run()
    }}>
      <div className="source-screen" onClick={toggle} title="Click to play or pause; drag to the timeline" {...drag}>
        <video ref={media} src={asset.url} autoPlay={startAt === undefined} poster={asset.kind === 'audio' ? undefined : asset.thumb}
          onLoadedMetadata={(e) => { if (startAt !== undefined) e.currentTarget.currentTime = startAt }}
          onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
        {asset.kind === 'audio' && <span>{asset.name}</span>}
      </div>
      <div className="source-bar">
        <span className="range" style={{ left: pct(from), width: pct(to - from) }} />
        <input type="range" aria-label="Position" min={0} max={asset.duration} step={0.01} value={t} onChange={(e) => { setT(+e.target.value); media.current!.currentTime = +e.target.value }} />
      </div>
      <div className="source-controls">
        <output className="now">{timecode(t)}</output>
        <button title="Mark in (I)" onClick={markIn}>In</button>
        <button title="Play / pause (Space)" aria-label="Play" onClick={toggle}>{playing ? <Pause /> : <Play />}</button>
        <button title="Mark out (O)" onClick={markOut}>Out</button>
        {(marks.in !== undefined || marks.out !== undefined) && <button title="Clear in and out" aria-label="Clear marks" onClick={() => setMarks({})}><X /></button>}
        <span className="part" title="Drag to the timeline" {...drag}><GripVertical /> {timecode(to - from)}</span>
        <button title="Full screen" aria-label="Full screen" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : media.current!.parentElement!.requestFullscreen())}><Maximize /></button>
      </div>
    </div>
  )
}
