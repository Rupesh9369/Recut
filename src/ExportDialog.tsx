// What to export: asked every time Export is pressed, and remembered for the next.
import { useState } from 'react'
import { Captions, Check, Download, Film, FolderOpen, X } from 'lucide-react'
import type { CaptionFile } from './srt'

export type ExportSettings = { what: 'video' | 'captions'; size: number; fps: number; format: 'mp4' | 'mov'; codec: 'h264' | 'hevc'; quality: 'high' | 'medium' | 'small'; bitrate: number; captions: boolean; sidecar: boolean; captionType: CaptionFile; all?: boolean }
const FIRST: ExportSettings = { what: 'video', size: 0, fps: 0, format: 'mp4', codec: 'h264', quality: 'high', bitrate: 192, captions: true, sidecar: false, captionType: 'srt' }
const stored = (): ExportSettings => { try { return { ...FIRST, ...JSON.parse(localStorage.getItem('export') ?? '{}') } } catch { return FIRST } }
const modal = (d: HTMLDialogElement | null) => { if (d && !d.open) d.showModal() }

export default function ExportDialog({ width, height, fps, seconds, captions, start, close }: { width: number; height: number; fps: number; seconds: number; captions: number; start(s: ExportSettings): void; close(): void }) {
  const [s, set] = useState(stored)
  const what = captions ? s.what : 'video'
  const sized = (short: number) => {
    const k = (short || Math.min(width, height)) / Math.min(width, height)
    return `${Math.round((width * k) / 2) * 2} × ${Math.round((height * k) / 2) * 2}`
  }
  const pick = <K extends keyof ExportSettings>(label: string, key: K, options: [ExportSettings[K], string][]) => (
    <label><span>{label}</span>
      <select value={String(s[key])} onChange={(e) => set({ ...s, [key]: options.find(([v]) => String(v) === e.target.value)![0] })}>
        {options.map(([v, name]) => <option key={String(v)} value={String(v)}>{name}</option>)}
      </select>
    </label>
  )
  const tick = (label: string, key: 'captions' | 'sidecar' | 'all') => (
    <label><span>{label}</span><input type="checkbox" role="switch" checked={!!s[key]} onChange={(e) => set({ ...s, [key]: e.target.checked })} /></label>
  )
  const types = () => pick('Caption file', 'captionType', [['srt', 'SRT (YouTube, Premiere)'], ['vtt', 'VTT (web players)'], ['txt', 'Text only']])
  return (
    <dialog ref={modal} className="export-box" aria-label="Export settings" onClose={close}>
      <h3>Export</h3>
      <p>{Math.floor(seconds / 60)}:{String(Math.round(seconds % 60)).padStart(2, '0')} · {what === 'video' ? `${sized(s.size)} · ${s.fps || fps || 30} fps` : `${captions} caption words`}</p>
      <div className="what" role="group" aria-label="What to export">
        <button type="button" aria-pressed={what === 'video'} onClick={() => set({ ...s, what: 'video' })}><Film /> Video</button>
        <button type="button" aria-pressed={what === 'captions'} disabled={!captions} title={captions ? undefined : 'No captions on this timeline yet'} onClick={() => set({ ...s, what: 'captions' })}><Captions /> Captions only</button>
      </div>
      <div className="fields">
        {what === 'video' ? <>
          {pick('Resolution', 'size', [[0, `Same as timeline (${sized(0)})`], ...[2160, 1440, 1080, 720, 480].map((n): [number, string] => [n, `${n}p (${sized(n)})`])])}
          {pick('Frame rate', 'fps', [[0, `Same as timeline (${fps || 30})`], [24, '24'], [25, '25'], [30, '30'], [50, '50'], [60, '60']])}
          {pick('Format', 'format', [['mp4', 'MP4'], ['mov', 'MOV']])}
          {pick('Codec', 'codec', [['h264', 'H.264 (plays everywhere)'], ['hevc', 'HEVC / H.265 (smaller file)']])}
          {pick('Quality', 'quality', [['high', 'High'], ['medium', 'Medium'], ['small', 'Small file']])}
          {pick('Audio', 'bitrate', [[128, '128 kbps'], [192, '192 kbps'], [320, '320 kbps']])}
          {tick('All three shapes: 9:16, 1:1, 16:9 (faces followed)', 'all')}
          {!!captions && <>
            {tick('Captions on the video', 'captions')}
            {tick('Also save a caption file', 'sidecar')}
            {s.sidecar && types()}
          </>}
        </> : types()}
      </div>
      <form method="dialog">
        <button>Cancel</button>
        <button type="button" className="primary" onClick={() => { localStorage.setItem('export', JSON.stringify(s)); close(); start({ ...s, what }) }}><Download /> {what !== 'video' ? 'Save captions' : s.all ? 'Choose folder and export' : 'Export video'}</button>
      </form>
    </dialog>
  )
}

export function ExportProgress({ job, close }: { job: { done: number; out?: string; error?: string }; close(): void }) {
  const busy = !job.out && !job.error
  const percent = Math.round(job.done * 100)
  return (
    <dialog ref={modal} className="export-box export-progress" aria-label="Export progress" onCancel={(e) => { if (busy) e.preventDefault() }} onClose={close}>
      <div className={`ring${job.out ? ' ok' : job.error ? ' bad' : ''}`} style={{ '--done': `${busy ? percent : 100}%` } as React.CSSProperties}>
        <div role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>{job.out ? <Check /> : job.error ? <X /> : `${percent}%`}</div>
      </div>
      <h3>{job.out ? 'Export finished' : job.error ? 'Export failed' : percent ? 'Exporting…' : 'Getting ready…'}</h3>
      <p>{job.out?.split(/[\\/]/).pop() ?? job.error ?? 'Keep Recut open until this is done.'}</p>
      <div className="row">
        {busy && percent > 0 && <button type="button" onClick={() => void window.api.exportCancel()}>Cancel export</button>}
        {job.out && <button type="button" onClick={() => void window.api.reveal(job.out!)}><FolderOpen /> Show in folder</button>}
        {!busy && <button type="button" className="primary" onClick={close}>Done</button>}
      </div>
    </dialog>
  )
}
