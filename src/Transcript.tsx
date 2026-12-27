import { useState } from 'react'
import { AudioLines, Download, Search, Trash2 } from 'lucide-react'
import { captionGroups, captionLayer, captionRows, spoken, chosenFormat, editWord, type Caption, type Project } from './project'
import { toSrt, lines } from './srt'

type Props = { hearing: { name: string; done: number }[]; project: Project; t: number; seek(t: number): void; transcribe(): void; importSrt(): void; edit(change: (p: Project) => Project): void }
const stamp = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

import { FORMAT } from './CaptionFields'
import type { CaptionFormat } from './captionFormat'

const PRESETS: [CaptionFormat['mode'], string, string][] = [['auto', 'Auto', 'As the style sets'], ['word', 'Word by word', 'one'], ['count', 'Few words', 'two or three'], ['chars', 'By length', 'fits a line'], ['paragraph', 'Paragraph', 'whole sentence'], ['stair', 'Stair steps', 'builds up']]

export default function Transcript({ hearing, project, t, seek, transcribe, importSrt, edit }: Props) {
  const [view, setView] = useState<'segments' | 'paragraphs'>(() => (localStorage.getItem('transcript-view') === 'paragraphs' ? 'paragraphs' : 'segments'))
  const show = (v: 'segments' | 'paragraphs') => { localStorage.setItem('transcript-view', v); setView(v) }
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState('')
  // Paragraphs run on until a longer pause.
  const chosen = chosenFormat(project)
  const [draft, setDraft] = useState<CaptionFormat | null>(null)
  const picked = draft ?? chosen ?? { ...FORMAT, ...project.captionFormat, mode: 'auto' as const }
  const all = view === 'paragraphs' ? lines(spoken(project), 80, 1.2) : chosen ? captionGroups(spoken(project), chosen) : lines(spoken(project))
  const found = all.filter((l) => l.map((w) => w.text).join(' ').toLowerCase().includes(search.toLowerCase()))
  const speech = project.assets.some((a) => a.hasAudio && !project.words[a.id])
  const id = (w: Caption) => `${w.asset}-${w.index}-${w.start}`
  const save = () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([toSrt(chosen ? captionGroups(spoken(project), chosen) : lines(spoken(project)))], { type: 'application/x-subrip' }))
    link.download = 'transcript.srt'
    link.click()
    URL.revokeObjectURL(link.href)
  }
  const word = (w: Caption) => {
    if (editing !== id(w)) return (
      <button key={id(w)} aria-pressed={t >= w.start && t < w.end} title="Click to go there, double-click to correct" onClick={() => seek(w.start)} onDoubleClick={() => setEditing(id(w))}>{w.text}</button>
    )
    const done = (value: string) => { setEditing(''); edit((p) => editWord(p, w.asset, w.index, value)) }
    return <input key={id(w)} autoFocus aria-label="Word" defaultValue={w.text} size={Math.max(3, w.text.length)} onFocus={(e) => e.target.select()} onBlur={(e) => done(e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = w.text; e.currentTarget.blur() } }} />
  }
  return (
    <div className="transcript">
      {!!all.length && <div className="presets" role="radiogroup" aria-label="Captions as">
        {PRESETS.map(([mode, name, hint]) => <button key={mode} role="radio" aria-checked={picked.mode === mode} onClick={() => setDraft({ ...picked, mode })}><b>{name}</b><small>{hint}</small></button>)}
        {(picked.mode === 'count' || picked.mode === 'stair') && <label>{picked.mode === 'stair' ? 'Steps' : 'Words'}<input type="number" min={1} max={12} value={picked.words || ''} onChange={(e) => setDraft({ ...picked, words: +e.target.value })} /></label>}
        {picked.mode === 'chars' && <label>Characters<input type="number" min={8} max={80} value={picked.chars || ''} onChange={(e) => setDraft({ ...picked, chars: +e.target.value })} /></label>}
        {draft && <button className="apply" disabled={captionRows(project) > 9} onClick={() => { edit((p) => captionLayer(p, draft)); setDraft(null) }}>Apply on a new layer (C{captionRows(project) + 1})</button>}
      </div>}
      {hearing.map((h) => <div key={h.name} className="progress" role="progressbar" aria-valuenow={Math.floor(h.done * 100)}><u style={{ width: `${h.done * 100}%` }} /><span>Transcribing {h.name} · {Math.floor(h.done * 100)}%</span></div>)}
      {speech && !hearing.length && <button className="transcribe" onClick={transcribe}><AudioLines /> Transcribe the sound</button>}
      <div className="views chips-row">
        {(['segments', 'paragraphs'] as const).map((v) => <button key={v} aria-pressed={view === v} onClick={() => show(v)}>{v === 'segments' ? 'Segments' : 'Paragraphs'}</button>)}
        <button onClick={importSrt}>Import SRT</button>
      </div>
      {!all.length
        ? <p>{project.assets.some((a) => a.hasAudio) ? 'No words on this timeline yet.' : 'Import a video or audio with speech, or an .srt file.'}</p>
        : <>
          <div className="row">
            <span className="stock-search"><Search /><input aria-label="Search the transcript" placeholder="Search words" value={search} onChange={(e) => setSearch(e.target.value)} /></span>
            <button title="Save as .srt" aria-label="Save as srt" onClick={save}><Download /></button>
          </div>
          <div className={`said ${view}`}>
            {found.map((line) => (
              <section key={id(line[0])} className={t >= line[0].start && t < line.at(-1)!.end ? 'on' : undefined}>
                <button className="when" onClick={() => seek(line[0].start)}>{stamp(line[0].start)}</button>
                <p>{line.map(word)}</p>
                <button className="drop" title="Remove this line from the captions (Ctrl+Z undoes)" aria-label="Remove line" onClick={() => edit((p) => line.reduce((acc: Project, w) => editWord(acc, w.asset, w.index, ''), p))}><Trash2 /></button>
              </section>
            ))}
            {!found.length && <p>Nothing matches.</p>}
          </div>
        </>}
    </div>
  )
}
