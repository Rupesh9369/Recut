// Every scene of the open timeline as a frame, with what is said and written during it.
import { spoken, graphicName, type Project } from './project'
import { end } from './timeline'
import { timecode } from './TimelineView'

export default function Storyboard({ project, show }: { project: Project; show(t: number): void }) {
  const picture = new Set(project.tracks.filter((t) => t.kind === 'video' && !t.hidden).map((t) => t.id))
  const scenes = project.clips.filter((c) => picture.has(c.track) && !c.graphic).sort((a, b) => a.start - b.start)
  const words = spoken(project)
  return (
    <section className="storyboard" aria-label="Storyboard">
      <header><b>Storyboard</b><small>{scenes.length} scene{scenes.length === 1 ? '' : 's'}</small></header>
      {!scenes.length && <p>Put a video or picture on the timeline to see its scenes here.</p>}
      <div>
        {scenes.map((c, i) => {
          const a = project.assets.find((x) => x.id === c.assetId)!
          const speed = c.speed ?? 1
          // A word belongs to the scene whose stretch of the same file it starts in.
          const said = words.filter((w) => w.asset === c.assetId && w.start >= c.in && w.start < c.in + (end(c) - c.start) * speed).map((w) => w.text).join(' ')
          const texts = project.clips.filter((t) => t.graphic?.type === 'text' && t.start < end(c) && end(t) > c.start).map((t) => graphicName(t.graphic!))
          return (
            <button key={c.id} onClick={() => show(c.start)} title={`${a.name}: open here in Edit`}>
              {a.image ? <img src={a.url} alt="" /> : <video src={`${a.url}#t=${(c.in + 0.1).toFixed(2)}`} preload="metadata" muted />}
              <span><b>{i + 1}</b><small>{timecode(c.start, project.fps || 30)} · {(end(c) - c.start).toFixed(1)}s</small></span>
              {said && <p>{said}</p>}
              {texts.map((t, n) => <em key={n}>Text: {t}</em>)}
            </button>
          )
        })}
      </div>
    </section>
  )
}
