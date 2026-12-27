// What "/" offers in the chat box: learn a style from a video, or edit in one already learned.
import { useEffect, useState } from 'react'
import { Copy, Sparkles, Trash2 } from 'lucide-react'
import { ask } from './ask'

export type Style = { id: string; name: string; cover?: string }

export default function StyleMenu({ learn, copy, choose }: { learn(): void; copy(): void; choose(s: Style): void }) {
  const [list, setList] = useState<Style[]>([])
  useEffect(() => void window.api.styles().then(setList), [])
  const remove = async (s: Style) => {
    if (await ask(`Delete the style "${s.name}"? This cannot be undone.`, 'Delete', true)) setList(await window.api.removeStyle(s.id))
  }
  return (
    <div className="style-menu">
      <button onClick={learn}><Sparkles /> <span><b>/recreate</b><small>Clone the style of a video</small></span></button>
      <button onClick={copy}><Copy /> <span><b>/copy this style</b><small>Edit your video like a reference video</small></span></button>
      <h5>Your styles</h5>
      {list.map((s) => (
        <div key={s.id}>
          <button onClick={() => choose(s)}>{s.cover ? <img src={s.cover} alt="" /> : <Sparkles />} <span><b>/{s.name}</b></span></button>
          <button className="del" title={`Delete ${s.name}`} aria-label={`Delete ${s.name}`} onClick={() => void remove(s)}><Trash2 /></button>
        </div>
      ))}
      {!list.length && <p>No styles yet. Use /recreate with a video you like.</p>}
    </div>
  )
}
