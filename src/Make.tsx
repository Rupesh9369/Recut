// Download a video from a link and add it to the media.
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { X } from 'lucide-react'

export const make = () => dispatchEvent(new CustomEvent('recut:link'))

export default function Make() {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const show = () => { setSaid(''); setOpen(true) }
    addEventListener('recut:link', show)
    return () => removeEventListener('recut:link', show)
  }, [])
  useEffect(() => { if (open && !dialog.current!.open) dialog.current!.showModal() }, [open])
  const go = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
    setBusy(true)
    setSaid('Downloading…')
    try {
      await window.api.fetchLink({ url: v.url, from: v.from, to: v.to })
      setSaid('Added to your media.')
    } catch (error) {
      setSaid((error as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    }
    setBusy(false)
  }
  if (!open) return null
  return (
    <dialog ref={dialog} className="make" onClose={() => setOpen(false)}>
      <form onSubmit={(e) => void go(e)}>
        <header><h4>Video from a link</h4><button type="button" aria-label="Close" onClick={() => dialog.current!.close()}><X /></button></header>
        <input name="url" type="url" required autoFocus placeholder="Paste the video link" />
        <div><input name="from" placeholder="From (0:10)" aria-label="From" /><input name="to" placeholder="To (0:25)" aria-label="To" /></div>
        <small>Leave the times empty for the whole video. Download only what you have the right to use.</small>
        {said && <p role="status">{said}</p>}
        <footer><button className="export" disabled={busy}>{busy ? 'Working…' : 'Download'}</button></footer>
      </form>
    </dialog>
  )
}
