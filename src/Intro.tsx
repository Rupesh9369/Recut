import { useEffect } from 'react'

// The intro's sound is made here, so there is no file to ship or license. Times match the CSS animation.
function sound() {
  const ctx = new AudioContext()
  const out = ctx.createGain()
  out.gain.value = 0.5
  out.connect(ctx.destination)
  const t = ctx.currentTime + 0.05
  const env = (peak: number, at: number, rise: number, fall: number) => {
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t + at)
    g.gain.exponentialRampToValueAtTime(peak, t + at + rise)
    g.gain.exponentialRampToValueAtTime(0.0001, t + at + rise + fall)
    g.connect(out)
    return g
  }
  const tone = (type: OscillatorType, from: number, to: number, peak: number, at: number, rise: number, fall: number) => {
    const o = ctx.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(from, t + at)
    o.frequency.exponentialRampToValueAtTime(to, t + at + rise + fall)
    o.connect(env(peak, at, rise, fall))
    o.start(t + at)
    o.stop(t + at + rise + fall)
  }
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
  noise.getChannelData(0).forEach((_, i, data) => (data[i] = Math.random() * 2 - 1))
  const whoosh = (from: number, to: number, peak: number, at: number, rise: number, fall: number) => {
    const s = ctx.createBufferSource()
    s.buffer = noise
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = 1.4
    filter.frequency.setValueAtTime(from, t + at)
    filter.frequency.exponentialRampToValueAtTime(to, t + at + rise + fall)
    s.connect(filter).connect(env(peak, at, rise, fall))
    s.start(t + at)
    s.stop(t + at + rise + fall)
  }
  whoosh(200, 2400, 0.25, 0.1, 1.4, 0.15) // the outline is drawn
  whoosh(7000, 1500, 0.7, 1.58, 0.04, 0.25) // the cut
  tone('sine', 140, 42, 0.9, 1.75, 0.02, 0.9) // the halves land
  ;[261.6, 329.6, 392, 587.3].forEach((f, i) => tone('triangle', f, f, 0.14, 2.3 + i * 0.08, 0.12, 2.3))
  tone('sine', 1568, 1568, 0.08, 3.3, 0.02, 1) // the shine
  return () => void ctx.close()
}

// Plays over the app on every start: a play triangle is drawn, cut once and slid apart into the logo. A click skips it.
export default function Intro({ done }: { done(): void }) {
  useEffect(() => {
    const stop = sound()
    const timer = setTimeout(done, 5000)
    return () => { clearTimeout(timer); stop() }
  }, [])
  return (
    <div className="intro" onClick={done} role="img" aria-label="recut.pro">
      <div className="intro-stage">
        <svg viewBox="96 90 320 350">
          <circle className="ring" cx="256" cy="265" r="150" />
          <path className="outline" pathLength="1" d="M160 114 398 252Q420 265 398 271L160 408Z" />
          <path className="top" d="M160 102 398 240Q408 247 400 253L160 253Z" />
          <path className="bottom" d="M160 277 398 277Q406 278 398 283L160 420Z" />
          <path className="cut" d="M60 265H452" />
        </svg>
        <b>{[...'recut.pro'].map((c, i) => <span key={i} style={{ animationDelay: `${2.3 + i * 0.07}s` }}>{c}</span>)}</b>
      </div>
    </div>
  )
}
