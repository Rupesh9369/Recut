import { useState, type ReactNode } from 'react'
import { Items, type Item } from './Menu'

export type { Item }

// Menus open on hover (or click) and close when the pointer leaves.
export default function MenuBar({ menus, home, children }: { menus: [string, Item[]][]; home(): void; children?: ReactNode }) {
  const [open, setOpen] = useState('')
  return (
    <header className="menubar" onKeyDown={(e) => e.key === 'Escape' && setOpen('')}>
      <div><button className="app-mark" title="Home" onClick={home}><img src="./logo.svg" alt="" width="18" height="18" /> Recut</button></div>
      {menus.map(([name, items]) => (
        <div key={name} onPointerEnter={() => setOpen(name)} onPointerLeave={() => setOpen('')}>
          <button aria-haspopup="menu" aria-expanded={open === name} onClick={() => setOpen(name)}>{name}</button>
          {open === name && <div className="pop" role="menu"><Items items={items} close={() => setOpen('')} /></div>}
        </div>
      ))}
      {children}
    </header>
  )
}
