// The Plugins page beside the Viewer. ponytail: listing only; installing runs other people's code, so it needs a sandbox first.
import { useState } from 'react'
import { ChevronDown, Download, FolderOpen, Package, Plus, Puzzle } from 'lucide-react'

export default function Plugins() {
  const [open, setOpen] = useState(false)
  return (
    <section className="plugins">
      <header>
        <b>Installed plugins <small>0</small></b>
        <div>
          <button aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}><Plus /> Install plugin <ChevronDown /></button>
          {open && (
            <div className="menu" role="menu">
              {([[Download, 'Install from GitHub'], [Package, 'Install package'], [FolderOpen, 'Install directory']] as const).map(([Icon, label]) => <button key={label} role="menuitem" disabled title="Coming soon"><Icon /> {label}</button>)}
              <small>Coming soon</small>
            </div>
          )}
        </div>
      </header>
      <div className="none"><Puzzle /><p>No project plugins installed.</p></div>
    </section>
  )
}
