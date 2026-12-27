// Effects as a split view: groups on the left, tiles on the right.
import { useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, Search, Star } from 'lucide-react'
import { EFFECTS } from './fx'

export const FX_GROUPS: Record<string, string[]> = {
  Trending: ['warm', 'vivid', 'faded', 'mono', 'blur'],
  Basic: ['mono', 'sepia', 'vivid', 'invert', 'blur'],
  Light: ['bright', 'dark', 'warm', 'cool'],
  Retro: ['sepia', 'faded', 'mono'],
  Distort: ['mirror', 'upside', 'invert', 'blur'],
}
const read = (key: string): string[] => { try { return (JSON.parse(localStorage.getItem(key) ?? '[]') as string[]).filter((k) => k in EFFECTS) } catch { return [] } }

export default function EffectsTab({ tile, none }: { tile(value: string, name: string, applied: () => void): ReactNode; none: ReactNode }) {
  const [group, setGroup] = useState('Trending')
  const [open, setOpen] = useState(true)
  const [search, setSearch] = useState('')
  const [saved, setSaved] = useState(() => read('fx-saved'))
  const [recent, setRecent] = useState(() => read('fx-recent'))
  const keep = (key: string, list: string[], set: (l: string[]) => void) => { localStorage.setItem(key, JSON.stringify(list)); set(list) }
  const values = search ? Object.keys(EFFECTS) : group === 'Saved' ? saved : group === 'Recent' ? recent : FX_GROUPS[group]
  const shown = values.filter((v) => EFFECTS[v].name.toLowerCase().includes(search.toLowerCase()))
  const side = (name: string) => <button key={name} aria-pressed={!search && group === name} onClick={() => { setGroup(name); setSearch('') }}>{name}</button>
  return (
    <div className="split">
      <nav aria-label="Effect groups">
        {['Saved', 'Recent'].map(side)}
        <button className="head" aria-expanded={open} onClick={() => setOpen(!open)}>Video FX {open ? <ChevronDown /> : <ChevronRight />}</button>
        {open && Object.keys(FX_GROUPS).map(side)}
      </nav>
      <div>
        <div className="stock-search"><Search /><input aria-label="Search effects" placeholder="Search effects" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <div className="stock-scroll">
          <div className="tiles">
            {!search && group !== 'Saved' && none}
            {shown.map((v) => (
              <div key={v} className="fx-cell">
                {tile(v, EFFECTS[v].name, () => keep('fx-recent', [v, ...recent.filter((r) => r !== v)].slice(0, 12), setRecent))}
                <button title={saved.includes(v) ? 'Remove from Saved' : 'Save'} aria-label={`Save ${EFFECTS[v].name}`} aria-pressed={saved.includes(v)}
                  onClick={() => keep('fx-saved', saved.includes(v) ? saved.filter((s) => s !== v) : [...saved, v], setSaved)}><Star /></button>
              </div>
            ))}
          </div>
          {!shown.length && <p>{group === 'Saved' && !search ? 'Star an effect to keep it here.' : 'Nothing here yet.'}</p>}
        </div>
      </div>
    </div>
  )
}
