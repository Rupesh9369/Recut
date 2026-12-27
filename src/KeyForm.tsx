// One service's key: typed here, stored encrypted, never shown again.
import { useEffect, useState } from 'react'
import logo from './logos/ai33.png'

const REFERRAL = 'https://ai33.pro/?r=53090'

export default function KeyForm({ name, label, saved, done }: { name: 'ai33' | 'deepgram' | 'eleven' | 'openrouter'; label: string; saved: boolean; done(): void }) {
  const [key, setKey] = useState('')
  const [error, setError] = useState('')
  const keep = (value: string) => window.api.setSettings({ [`${name}Key`]: value }).then(() => { setKey(''); setError(''); done() }, (e) => setError((e as Error).message.replace(/^.*Error: /, '')))
  return (
    <form className="key-form" onSubmit={(e) => { e.preventDefault(); if (key.trim()) void keep(key) }}>
      <input type="password" autoComplete="off" aria-label={`${label} API key`} placeholder={saved ? 'Key saved. Paste a new one' : 'Paste your API key'} value={key} onChange={(e) => setKey(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
      <button type="submit" disabled={!key.trim()}>Save</button>
      {saved && <button type="button" onClick={() => void keep('')}>Remove</button>}
      {error && <p role="alert">{error}</p>}
    </form>
  )
}

export function Ai33({ saved, done }: { saved: boolean; done(): void }) {
  const [credits, setCredits] = useState('')
  useEffect(() => {
    setCredits('')
    if (saved) void window.api.credits().then((n) => setCredits(`${n.toLocaleString()} credits left`), (e) => setCredits((e as Error).message.replace(/^.*Error: /, '')))
  }, [saved])
  return (
    <>
      <div className="ai33">
        <img src={logo} alt="" width="20" height="20" />
        <b>AI33 Pro</b>
        <button type="button" title="Opens ai33.pro with a referral link" onClick={() => void window.api.updateOpen(REFERRAL)}>{saved ? 'Buy credits' : 'Get a key'} ↗</button>
      </div>
      <p className="ai33-note">{saved ? credits : 'Add your key to use these.'} Referral link.</p>
      <KeyForm name="ai33" label="AI33 Pro" saved={saved} done={done} />
    </>
  )
}
