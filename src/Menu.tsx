import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

// label, what it does (or the rows of a submenu), shortcut, disabled, ticked. null draws a line.
export type Item = [label: string, run: (() => void) | Item[], shortcut?: string, disabled?: boolean, checked?: boolean] | null

// Put a flyout next to its row, on whichever side and height keeps it on screen.
const beside = (el: HTMLDivElement | null) => {
  if (!el) return
  const row = el.parentElement!.getBoundingClientRect()
  el.style.left = `${row.right + el.offsetWidth > innerWidth ? row.left - el.offsetWidth : row.right}px`
  el.style.top = `${Math.max(4, Math.min(row.top - 4, innerHeight - el.offsetHeight - 4))}px`
}

export function Items({ items, close }: { items: Item[]; close(): void }) {
  const [open, setOpen] = useState('')
  return (
    <>
      {items.map((item, i) => {
        if (!item) return <hr key={i} />
        const [label, run, shortcut, disabled, checked] = item
        const sub = Array.isArray(run)
        return (
          <div key={label} className="row" onPointerEnter={() => setOpen(sub && !disabled ? label : '')}>
            <button role={checked === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={checked} aria-haspopup={sub || undefined} aria-expanded={sub ? open === label : undefined}
              disabled={disabled} onClick={() => { if (sub) return setOpen(label); close(); run() }}>
              <i>{checked ? '✓' : ''}</i>{label}<kbd>{sub ? '›' : shortcut}</kbd>
            </button>
            {sub && open === label && <div className="menu fly" role="menu" ref={beside}><Items items={run} close={close} /></div>}
          </div>
        )
      })}
    </>
  )
}

// A small popup at a screen point, kept inside the window; closes on Escape or a press elsewhere.
export default function Menu({ x, y, onClose, children }: { x: number; y: number; onClose(): void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = box.current!
    el.style.left = `${Math.max(4, Math.min(x, innerWidth - el.offsetWidth - 4))}px`
    el.style.top = `${Math.max(4, Math.min(y, innerHeight - el.offsetHeight - 4))}px`
  }, [x, y])
  useEffect(() => {
    const away = (e: Event) => { if (!box.current!.contains(e.target as Node)) onClose() }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('pointerdown', away, true)
    addEventListener('keydown', esc)
    return () => { removeEventListener('pointerdown', away, true); removeEventListener('keydown', esc) }
  }, [onClose])
  return <div className="menu" ref={box} role="menu" onPointerDown={(e) => e.stopPropagation()}>{children}</div>
}
