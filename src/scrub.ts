// Press on any number box and pull sideways to change it; a plain click still types.
import { drag } from './drag.ts'

// Every few pixels is one step; the answer stays on the field's own grid and inside its limits.
export function scrubbed(from: number, px: number, step: number, min: string, max: string) {
  const value = from + Math.round(px / 3) * step
  const places = (String(step).split('.')[1] ?? '').length
  return +Math.max(min === '' ? -Infinity : +min, Math.min(max === '' ? Infinity : +max, value)).toFixed(places)
}

export function scrubNumbers() {
  addEventListener('pointerdown', (e) => {
    const at = e.target as HTMLElement
    const input = at.closest('label')?.querySelector<HTMLInputElement>('input[type=number]') ?? at.closest<HTMLInputElement>('input[type=number]')
    if (!input || input.disabled || e.button !== 0 || document.activeElement === input) return
    e.preventDefault()
    const [x, from, step] = [e.clientX, Number(input.value) || 0, Number(input.step) || 1]
    // React only notices a value written through the element's own setter.
    const write = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    let moved = false
    drag(
      (m) => {
        if (!(moved ||= Math.abs(m.clientX - x) > 3)) return
        document.body.classList.add('scrubbing')
        write.call(input, String(scrubbed(from, m.clientX - x, step, input.min, input.max)))
        input.dispatchEvent(new Event('input', { bubbles: true }))
      },
      () => {
        document.body.classList.remove('scrubbing')
        if (!moved) { input.focus(); input.select() }
      },
    )
  })
}
