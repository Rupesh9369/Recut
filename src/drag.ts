// What is being dragged out of the media pool; the browser hides it until it is let go.
export const carrying: { ids: string[]; range?: [number, number] } = { ids: [] }

// Follow the pointer until it is released.
// With a scroller, holding the pointer at its edge scrolls it, and the drag is told again where the pointer is.
export function drag(onMove: (e: PointerEvent) => void, onUp?: (e: PointerEvent) => void, scroller?: { el: HTMLElement; left: number; top: number }) {
  let last: PointerEvent | null = null
  let first: PointerEvent | null = null
  const note = (e: PointerEvent) => { last = e; first ??= e }
  const timer = scroller && window.setInterval(() => {
    if (!last) return
    const { el, left, top } = scroller
    const r = el.getBoundingClientRect()
    // Only toward the edge the pointer is being taken to.
    const speed = (past: number, going: number) => (past > 0 && going > 8 ? Math.min(24, 4 + past / 3) : 0)
    const dx = speed(last.clientX - (r.right - 36), last.clientX - first!.clientX) - speed(r.left + left + 36 - last.clientX, first!.clientX - last.clientX)
    const dy = speed(last.clientY - (r.bottom - 28), last.clientY - first!.clientY) - speed(r.top + top + 28 - last.clientY, first!.clientY - last.clientY)
    const [x, y] = [el.scrollLeft, el.scrollTop]
    el.scrollLeft += dx
    el.scrollTop += dy
    if (el.scrollLeft !== x || el.scrollTop !== y) onMove(last)
  }, 30)
  if (scroller) addEventListener('pointermove', note)
  const up = (e: PointerEvent) => {
    clearInterval(timer)
    removeEventListener('pointermove', note)
    removeEventListener('pointermove', onMove)
    removeEventListener('pointerup', up)
    removeEventListener('pointercancel', up)
    onUp?.(e)
  }
  addEventListener('pointermove', onMove)
  addEventListener('pointerup', up)
  addEventListener('pointercancel', up)
}

// Drag a one-line strip sideways with the mouse; a drag is not a click.
export function swipe(e: { currentTarget: HTMLElement; clientX: number; button: number }) {
  if (e.button !== 0) return
  const el = e.currentTarget
  const [x, from] = [e.clientX, el.scrollLeft]
  let moved = false
  const swallow = (c: Event) => c.stopPropagation()
  drag(
    (m) => { if ((moved ||= Math.abs(m.clientX - x) > 4)) el.scrollLeft = from - (m.clientX - x) },
    () => {
      if (!moved) return
      el.addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() => el.removeEventListener('click', swallow, { capture: true }))
    },
  )
}
