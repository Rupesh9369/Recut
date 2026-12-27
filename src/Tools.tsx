import { useCallback, useState } from 'react'
import {
  ArrowLeftFromLine, ArrowLeftRight, ArrowRightFromLine, ChevronsLeftRight, Circle, FoldHorizontal, Gauge, Hand, Hexagon,
  MousePointer2, MoveHorizontal, Slice, Square, Star, TextCursor, Triangle, Type, ZoomIn, type LucideIcon,
} from 'lucide-react'
import Menu from './Menu'

export type Tool =
  | 'select' | 'forward' | 'backward' | 'ripple' | 'roll' | 'rate' | 'razor' | 'slip' | 'slide'
  | 'rect' | 'ellipse' | 'polygon' | 'triangle' | 'star' | 'hand' | 'zoom' | 'text' | 'vtext'

// [tool, name, shortcut, icon]. Tools in one group share a button.
type Entry = [Tool, string, string, LucideIcon]
const GROUPS: Entry[][] = [
  [['select', 'Selection', 'V', MousePointer2]],
  [['razor', 'Razor', 'X', Slice]],
  [['rect', 'Rectangle', 'G', Square], ['ellipse', 'Ellipse', 'E', Circle], ['polygon', 'Polygon', 'O', Hexagon], ['triangle', 'Triangle', 'I', Triangle], ['star', 'Star', 'W', Star]],
  [['text', 'Text', 'T', Type], ['vtext', 'Vertical text', 'Shift+T', TextCursor]],
  [['hand', 'Hand', 'H', Hand], ['zoom', 'Zoom', 'Z', ZoomIn]],
]
// Editing tools without a button of their own: the keyboard picks them, and the button shows while one is on.
const HIDDEN: Entry[] = [
  ['forward', 'Track select forward', 'A', ArrowRightFromLine], ['backward', 'Track select backward', 'Shift+A', ArrowLeftFromLine],
  ['ripple', 'Ripple edit', 'B', ChevronsLeftRight], ['roll', 'Rolling edit', 'N', FoldHorizontal], ['rate', 'Rate stretch', 'R', Gauge],
  ['slip', 'Slip', 'Y', MoveHorizontal], ['slide', 'Slide', 'U', ArrowLeftRight],
]

export const toolForKey = (key: string, shift: boolean) =>
  [...GROUPS.flat(), ...HIDDEN].find(([, , k]) => k === (shift ? `Shift+${key.toUpperCase()}` : key.toUpperCase()))?.[0]

export default function Tools({ tool, setTool, all }: { tool: Tool; setTool(t: Tool): void; all: boolean }) {
  const [shown, setShown] = useState<Tool[]>(() => GROUPS.map((g) => g[0][0]))
  const [fly, setFly] = useState<{ group: number; x: number; y: number } | null>(null)
  const close = useCallback(() => setFly(null), [])
  const extra = HIDDEN.filter(([t]) => t === tool)
  return (
    <div className="tools" role="toolbar" aria-label="Tools">
      {[...GROUPS, ...(extra.length ? [extra] : [])].map((group, i) => {
        // Folded away: only picking and text, plus whatever tool is on.
        if (!all && i !== 0 && i !== 3 && !group.some(([t]) => t === tool)) return null
        // The button shows the active tool of its group, or the one last used.
        const [id, name, key, Icon] = group.find(([t]) => t === tool) ?? group.find(([t]) => t === shown[i]) ?? group[0]
        const open = (el: HTMLElement) => { const r = el.getBoundingClientRect(); setFly({ group: i, x: r.left, y: r.bottom + 4 }) }
        return (
          <button
            key={i}
            className={group.length > 1 ? 'more' : ''}
            aria-pressed={tool === id}
            title={`${name} (${key})${group.length > 1 ? ' - click again for more' : ''}`}
            onClick={(e) => (tool === id && group.length > 1 ? open(e.currentTarget) : setTool(id))}
            onContextMenu={(e) => { e.preventDefault(); if (group.length > 1) open(e.currentTarget) }}
          >
            <Icon />
          </button>
        )
      })}
      {fly && (
        <Menu x={fly.x} y={fly.y} onClose={close}>
          {GROUPS[fly.group].map(([id, name, key, Icon]) => (
            <button key={id} role="menuitem" onClick={() => { setTool(id); setShown((s) => s.map((x, i) => (i === fly.group ? id : x))); close() }}>
              <Icon /> {name} <kbd>{key}</kbd>
            </button>
          ))}
        </Menu>
      )}
    </div>
  )
}
