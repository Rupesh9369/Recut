// Caption styles for the AI to use, found by name or mood.
import { useState } from 'react'
import { Search, X } from 'lucide-react'
import LookCanvas from './LookCanvas'
import { POSTER_LOOKS, type PosterLook } from './posterDraw'

export default function CaptionMenu({ chosen, choose }: { chosen?: string; choose(look: PosterLook | null): void }) {
  const [find, setFind] = useState('')
  const q = find.trim().toLowerCase()
  const styles = POSTER_LOOKS.filter((l) => `${l.label} ${l.mood} ${l.category}`.toLowerCase().includes(q))
  return (
    <div className="skill-menu">
      <h5>Caption style for the AI to use</h5>
      <label className="find"><Search /><input autoFocus aria-label="Search caption styles" placeholder="Search caption styles" value={find} onChange={(e) => setFind(e.target.value)} /></label>
      <div className="scroll">
        <div className="caption-picks">
          {styles.map((l) => <button key={l.id} title={l.mood} aria-pressed={chosen === l.id} onClick={() => choose(l)}><LookCanvas look={l} /><span>{l.label}</span></button>)}
        </div>
        {!styles.length && <p>Nothing matches.</p>}
      </div>
      {chosen && <button role="menuitem" onClick={() => choose(null)}><X /> No caption style</button>}
    </div>
  )
}
