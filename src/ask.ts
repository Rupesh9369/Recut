// Recut's own question box, in place of the system one.
// Resolves with the index of the button pressed; Escape picks the last one.
export function choose(message: string, buttons: string[], { detail = '', danger = false } = {}): Promise<number> {
  return new Promise((resolve) => {
    const box = document.createElement('dialog')
    box.className = 'ask'
    const add = <K extends keyof HTMLElementTagNameMap>(to: HTMLElement, tag: K, text = '') => Object.assign(to.appendChild(document.createElement(tag)), { textContent: text })
    add(box, 'h3', 'Recut')
    add(box, 'p', message)
    if (detail) add(box, 'small', detail)
    const row = add(box, 'div')
    const done = (i: number) => { box.close(); box.remove(); resolve(i) }
    const made = buttons.map((label, i) => {
      const b = add(row, 'button', label)
      if (i === 0 && buttons.length > 1) b.className = danger ? 'danger' : 'primary'
      b.onclick = () => done(i)
      return b
    })
    box.addEventListener('cancel', (e) => { e.preventDefault(); done(buttons.length - 1) })
    // Editor shortcuts must not act behind the question.
    box.addEventListener('keydown', (e) => e.stopPropagation())
    document.body.append(box)
    box.showModal()
    // Enter must not delete by accident.
    made[danger ? made.length - 1 : 0].focus()
  })
}

export const ask = async (message: string, ok = 'Continue', danger = false) => (await choose(message, [ok, 'Cancel'], { danger })) === 0
export const tell = async (message: string) => void (await choose(message, ['OK']))
