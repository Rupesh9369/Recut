// A learned style opened up: its recipe and the files the AI kept, to look through.
import { useEffect, useRef, useState } from 'react'
import { Download, FolderOpen, Trash2, Upload, X } from 'lucide-react'
import { ask, tell } from './ask'
import { Reply } from './ChatParts'
import type { Style } from './StyleMenu'

type Opened = Awaited<ReturnType<typeof window.api.openStyle>>

export default function StyleView({ start, close }: { start: string; close(): void }) {
  const [list, setList] = useState<Style[] | null>(null)
  const [id, setId] = useState('')
  const [style, setStyle] = useState<Opened | null>(null)
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    box.current!.showModal()
    void window.api.styles().then((all) => { setList(all); setId((all.find((s) => s.name === start) ?? all[0])?.id ?? '') })
  }, [])
  useEffect(() => { if (id) void window.api.openStyle(id).then(setStyle) }, [id])
  const fail = (e: unknown) => tell((e as Error).message.replace(/^.*Error: /, ''))
  const bring = async () => {
    // A style tells the AI what to run, so where it came from matters.
    if (!await ask('A style is instructions and scripts the AI follows on your computer. Only import styles from people you trust.', 'Choose file')) return
    try {
      const made = await window.api.importStyle()
      if (made) { setList(await window.api.styles()); setId(made.id) }
    } catch (e) { void fail(e) }
  }
  const share = async () => {
    try {
      const file = await window.api.exportStyle(id)
      if (file) void window.api.reveal(file)
    } catch (e) { void fail(e) }
  }
  const remove = async () => {
    if (!await ask(`Delete the style "${list!.find((s) => s.id === id)!.name}"? This cannot be undone.`, 'Delete', true)) return
    const rest = await window.api.removeStyle(id)
    setList(rest)
    setStyle(null)
    setId(rest[0]?.id ?? '')
  }
  return (
    <dialog ref={box} className="style-view" onClose={close} onKeyDown={(e) => e.stopPropagation()}>
      <header>
        <b>Your styles</b>
        <button onClick={() => void bring()}><Download /> Import</button>
        <button disabled={!id} onClick={() => void share()}><Upload /> Export</button>
        <button disabled={!id} onClick={() => void remove()}><Trash2 /> Delete</button>
        <button title="Close" aria-label="Close" onClick={close}><X /></button>
      </header>
      <nav>{list?.map((s) => <button key={s.id} aria-pressed={s.id === id} onClick={() => setId(s.id)}>{s.cover && <img src={s.cover} alt="" />}<span>{s.name}</span></button>)}</nav>
      <section>
        {list && !list.length && <p>No styles yet. Type /recreate with a video you like.</p>}
        {style && (
          <>
            <h5>Assets <small>{style.files.length}</small></h5>
            {!style.files.length && <p>This style kept no frames, so the AI cannot see what it looked like. Learn it again with /recreate.</p>}
            <div className="style-files">
              {style.files.map((f) => (
                <figure key={f.path}>
                  {/\.(png|jpe?g|webp|gif)$/i.test(f.name) ? <a href={f.url} onClick={(e) => { e.preventDefault(); e.currentTarget.parentElement!.classList.toggle('big') }}><img src={f.url} alt={f.name} /></a>
                    : /\.(mp4|webm|mov)$/i.test(f.name) ? <video src={f.url} controls preload="metadata" />
                    : /\.(mp3|wav|m4a|ogg|aac|flac)$/i.test(f.name) ? <audio src={f.url} controls preload="metadata" />
                    : null}
                  <button title="Show in folder" onClick={() => void window.api.reveal(f.path)}><FolderOpen /> <span>{f.name}</span></button>
                </figure>
              ))}
            </div>
            <h5>Recipe</h5>
            <Reply text={style.recipe} />
          </>
        )}
      </section>
    </dialog>
  )
}
