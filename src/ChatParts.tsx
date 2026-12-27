// How the chat draws a request's files, the AI's plan and its answer, and an export in progress.
import { Check, FileText, LoaderCircle, Music, Play, FolderOpen, Square } from 'lucide-react'
import type { ReactNode } from 'react'

export type Sent = { id: string; name: string; url: string; thumb: string; kind: string; image?: boolean; path: string; duration?: number; reference?: boolean; note?: string }
export type Job = { done: number; out?: string; error?: string }

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`

export function FileCard({ file }: { file: Sent }) {
  const sound = file.kind === 'audio'
  return (
    <span className="file-card" title={file.name}>
      <span className="icon">{file.thumb ? <img src={file.thumb} alt="" /> : sound ? <Music /> : <FileText />}</span>
      <span>
        <small>{file.reference ? 'Reference' : 'File'} · {file.image ? 'Image' : sound ? 'Audio' : 'Video'}{!file.image && file.duration ? ` · ${clock(file.duration)}` : ''}</small>
        <b>{file.note || file.name}</b>
      </span>
    </span>
  )
}

const bold = (text: string) => text.split('**').map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part))

// The little of Markdown the agents use: headings, lists, tables and bold.
export function Reply({ text }: { text: string }) {
  const out: ReactNode[] = []
  let items: ReactNode[] = []
  let ordered = false
  const flush = () => {
    if (items.length) out.push(ordered ? <ol key={out.length}>{items}</ol> : <ul key={out.length}>{items}</ul>)
    items = []
  }
  let rows: string[][] = []
  const table = () => {
    if (rows.length) out.push(
      <div className="table" key={out.length}><table>
        <thead><tr>{rows[0].map((c, i) => <th key={i}>{bold(c)}</th>)}</tr></thead>
        <tbody>{rows.slice(1).map((r, n) => <tr key={n}>{r.map((c, i) => <td key={i}>{bold(c)}</td>)}</tr>)}</tbody>
      </table></div>)
    rows = []
  }
  for (const line of text.split('\n')) {
    if (line.trim().startsWith('|')) {
      flush()
      // The row of dashes under the header only marks it as one.
      if (!/^[\s|:-]+$/.test(line)) rows.push(line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()))
      continue
    }
    table()
    const item = /^\s*(?:([-*•])|\d+[.)])\s+(.*)/.exec(line)
    if (item) {
      if (items.length && ordered === !!item[1]) flush()
      ordered = !item[1]
      items.push(<li key={items.length}>{bold(item[2])}</li>)
      continue
    }
    flush()
    const head = /^#{1,4}\s+(.*)/.exec(line)
    if (head) out.push(<h4 key={out.length}>{head[1]}</h4>)
    else if (line.trim()) out.push(<p key={out.length}>{bold(line)}</p>)
  }
  flush()
  table()
  return <div className="reply">{out}</div>
}

export function Steps({ steps, current, now, stop }: { steps: string[]; current: number; now?: string; stop(): void }) {
  return (
    <div className="plan" aria-live="polite">
      <header><LoaderCircle className="spin" /><b key={current}>{steps[current] ?? 'Finishing up'}</b><button onClick={stop}><Square /> Stop</button></header>
      {now && <small className="now-doing">{now}…</small>}
      {steps.length > 1 && (
        <ol>
          {steps.map((s, i) => <li key={i} className={i < current ? 'done' : i === current ? 'now' : undefined}>{i < current ? <Check /> : i === current ? <LoaderCircle className="spin" /> : <i>{i + 1}</i>}<span>{s}</span></li>)}
        </ol>
      )}
    </div>
  )
}

export function WatchCut({ watch }: { watch(): void }) {
  return <button className="watch" onClick={watch}><Play /> Watch cut</button>
}

export function ExportCard({ job, close }: { job: Job; close(): void }) {
  const percent = Math.round(job.done * 100)
  return (
    <div className={`export-card${job.out ? ' ok' : job.error ? ' bad' : ''}`} role="status">
      <header><b>{job.out ? 'Export finished' : job.error ? 'Export failed' : percent ? 'Exporting your video' : 'Getting ready…'}</b><span>{job.out || job.error ? '' : `${percent}%`}</span></header>
      <div className="bar" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${job.out ? 100 : percent}%` }} /></div>
      <small>{job.out?.split(/[\\/]/).pop() ?? job.error ?? 'Keep Recut open until this is done.'}</small>
      <div>
        {!job.out && !job.error && percent > 0 && <button onClick={() => void window.api.exportCancel()}>Cancel</button>}
        {job.out && <button onClick={() => void window.api.reveal(job.out!)}><FolderOpen /> Show in folder</button>}
        {(job.out || job.error) && <button onClick={close}>Dismiss</button>}
      </div>
    </div>
  )
}
