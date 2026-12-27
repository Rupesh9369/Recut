// The faces of a project: chat, timeline, and scenes as frames.
export type Mode = 'studio' | 'edit' | 'storyboard'
const MODES: [Mode, string][] = [['studio', 'Studio'], ['edit', 'Edit'], ['storyboard', 'Storyboard']]

export default function Modes({ mode, set }: { mode: Mode; set(mode: Mode): void }) {
  return (
    <nav className="modes" aria-label="Mode">
      {MODES.map(([id, name]) => <button key={id} aria-pressed={mode === id} onClick={() => id !== mode && set(id)}>{name}</button>)}
    </nav>
  )
}
