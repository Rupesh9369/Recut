// Project settings: the timeline's frame (Master Settings) and the exported colour space (Color Management).
import { useEffect, useRef, useState } from 'react'
import { Palette, SlidersHorizontal, X } from 'lucide-react'
import { frameSize, type Project } from './project'

const RATIOS: [string, string, number][] = [['16:9', '16:9 Landscape', 16 / 9], ['9:16', '9:16 Reel / Short', 9 / 16], ['1:1', '1:1 Square', 1], ['4:5', '4:5 Portrait', 4 / 5]]
const HEIGHTS: [number, string][] = [[720, '720p'], [1080, '1080p'], [1440, '1440p'], [2160, '4K']]
const even = (v: number) => Math.max(16, Math.min(7680, Math.round(v) || 16)) & ~1
// The shorter side is the "p" number.
const sized = (aspect: number, short: number) => (aspect >= 1 ? [even(short * aspect), even(short)] : [even(short), even(short / aspect)])

export type ProjectChange = Pick<Project, 'ratio' | 'fps' | 'scaling' | 'colour'> & { everywhere?: boolean }

export default function ProjectSettings({ name, project, onSave, onClose }: { name: string; project: Project; onSave(s: ProjectChange): void; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [page, setPage] = useState<'master' | 'colour'>('master')
  const [W, H] = frameSize(project)
  const [auto, setAuto] = useState(project.ratio === 'auto')
  const [size, setSize] = useState([W, H])
  const [fps, setFps] = useState(project.fps ?? 0)
  const [everywhere, setEverywhere] = useState(false)
  const [scaling, setScaling] = useState(project.scaling ?? 'fit')
  const [colour, setColour] = useState(project.colour ?? 'rec709')
  const [managed, setManaged] = useState(!project.colour)
  useEffect(() => dialog.current!.showModal(), [])
  const short = Math.min(...size)
  const ratio = auto ? 'auto' : RATIOS.find(([, , a]) => Math.abs(size[0] / size[1] - a) < 0.01)?.[0] ?? 'custom'
  const pickRatio = (v: string) => {
    setAuto(v === 'auto')
    const found = RATIOS.find(([id]) => id === v)
    if (found) setSize(sized(found[2], short))
  }
  const row = (title: string, about: string, control: React.ReactNode) => (
    <label className="set-row"><span><b>{title}</b><small>{about}</small></span>{control}</label>
  )
  return (
    <dialog ref={dialog} className="project-settings" onClose={onClose}>
      <nav>
        <h3>Project Settings<small>{name}</small></h3>
        <button type="button" aria-pressed={page === 'master'} onClick={() => setPage('master')}><SlidersHorizontal /> Master Settings</button>
        <button type="button" aria-pressed={page === 'colour'} onClick={() => setPage('colour')}><Palette /> Color Management</button>
      </nav>
      <form onSubmit={(e) => {
        e.preventDefault()
        onSave({ ratio: auto ? 'auto' : `${even(size[0])}x${even(size[1])}`, fps: fps || undefined, scaling, colour: managed ? undefined : colour, everywhere })
      }}>
        <header><h2>{page === 'master' ? 'Master Settings' : 'Color Management'}</h2><button type="button" aria-label="Close" onClick={onClose}><X /></button></header>
        <div className="set-body">
          {page === 'master' ? <>
            <h4>Timeline Format</h4>
            {row('Aspect Ratio', 'Match the first clip automatically or lock to a fixed aspect ratio.', (
              <select value={ratio} onChange={(e) => pickRatio(e.target.value)}>
                <option value="auto">Original</option>
                {RATIOS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                <option value="custom">Custom</option>
              </select>
            ))}
            {ratio === 'custom' && row('Frame size', 'Width × height in pixels.', (
              <span className="pair">{[0, 1].map((i) => <input key={i} type="number" aria-label={i ? 'Height' : 'Width'} min={16} max={7680} value={size[i]} onChange={(e) => setSize(size.map((v, k) => (k === i ? +e.target.value : v)))} />)}</span>
            ))}
            {row('Resolution', auto ? `Follows the first clip: ${W} × ${H}.` : `${size[0]} × ${size[1]}`, (
              <select disabled={auto} value={HEIGHTS.some(([h]) => h === short) ? short : 0} onChange={(e) => setSize(sized(size[0] / size[1], +e.target.value))}>
                {HEIGHTS.map(([h, label]) => <option key={h} value={h}>{label}</option>)}
                {!HEIGHTS.some(([h]) => h === short) && <option value={0}>Custom</option>}
              </select>
            ))}
            {row('Frame Rate', 'Playback and export frame rate for this timeline.', (
              <select value={fps} onChange={(e) => setFps(+e.target.value)}>
                <option value={0}>Auto (30 fps)</option>
                {[24, 25, 30, 50, 60].map((f) => <option key={f} value={f}>{f} fps</option>)}
              </select>
            ))}
            {project.timelines.length > 1 && row('Apply to all timelines', `Otherwise only "${project.timelines.find((s) => s.id === project.active)?.name}" changes.`, <input type="checkbox" role="switch" checked={everywhere} onChange={(e) => setEverywhere(e.target.checked)} />)}
            <h4>Image Scaling</h4>
            {row('Media Scaling', 'How footage of another shape sits in the frame.', (
              <select value={scaling} onChange={(e) => setScaling(e.target.value as 'fit' | 'fill')}>
                <option value="fit">Fit (show everything)</option>
                <option value="fill">Fill (crop the edges)</option>
              </select>
            ))}
          </> : <>
            <h4>Color Space &amp; Transforms</h4>
            {row('Automatic color management', 'Export as SDR Rec.709, right for almost every video.', <input type="checkbox" role="switch" checked={managed} onChange={(e) => setManaged(e.target.checked)} />)}
            {row('Color processing mode', 'HDR is not supported.', <select disabled><option>SDR</option></select>)}
            {row('Output Color Space', 'Written into the exported file. Picture values are not converted.', (
              <select disabled={managed} value={managed ? 'rec709' : colour} onChange={(e) => setColour(e.target.value as 'rec709' | 'srgb')}>
                <option value="rec709">Rec.709</option>
                <option value="srgb">sRGB</option>
              </select>
            ))}
          </>}
        </div>
        <footer><button type="button" onClick={onClose}>Cancel</button><button className="ok">Save</button></footer>
      </form>
    </dialog>
  )
}
