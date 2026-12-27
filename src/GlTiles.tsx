// Library tiles for the shader effects, LUTs and GL transitions, drawn by the same shaders that render the clip.
import { useEffect, useState } from 'react'
import { makeRenderer } from './bake'
import type { Stock } from './fx'

const [W, H] = [160, 90]
let render: ReturnType<typeof makeRenderer> | undefined
const stills = new Map<string, string>()
const out = Object.assign(document.createElement('canvas'), { width: W, height: H })

// A frame of the user's footage, or a drawn scene when there is none yet.
async function frame(sample: string | undefined, other: boolean) {
  const ctx = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d')!
  const sky = ctx.createLinearGradient(0, 0, W, H)
  sky.addColorStop(0, other ? '#3b0764' : '#0ea5e9')
  sky.addColorStop(1, other ? '#f97316' : '#fde68a')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = other ? '#fff' : '#14532d'
  ctx.beginPath()
  if (other) ctx.arc(W * 0.6, H * 0.5, H * 0.28, 0, 7)
  else { ctx.moveTo(0, H); ctx.lineTo(W * 0.35, H * 0.35); ctx.lineTo(W * 0.75, H) }
  ctx.fill()
  if (sample && !other) {
    const img = new Image()
    img.src = sample
    await img.decode().then(() => ctx.drawImage(img, 0, 0, W, H), () => {})
  }
  return ctx.getImageData(0, 0, W, H)
}

async function draw(kind: Stock, value: string, sample: string | undefined, progress: number) {
  render ??= makeRenderer(W, H)
  const a = await frame(sample, false)
  const picture = kind === 'gltransition'
    ? render(await frame(undefined, true), { options: { transition: { type: value, seconds: 1 } } }, progress, a, progress)
    : render(a, { options: { shader: { id: value } } }, 1.3)
  out.getContext('2d')!.putImageData(picture, 0, 0)
  return out.toDataURL('image/jpeg', 0.8)
}

// Frames are drawn one at a time, so a grid of tiles never stalls the window.
let queue: Promise<unknown> = Promise.resolve()
const next = <T,>(job: () => Promise<T>) => (queue = queue.then(() => new Promise((r) => setTimeout(r))).then(job, job)) as Promise<T>

export default function GlArt({ kind, value, sample, play }: { kind: Stock; value: string; sample?: string; play?: boolean }) {
  const key = `${kind}|${value}|${sample?.length ?? 0}`
  const [src, setSrc] = useState(() => stills.get(key))
  useEffect(() => {
    let live = true
    if (play && kind === 'gltransition') {
      let at = 0
      const timer = setInterval(() => void next(() => draw(kind, value, sample, (at = (at + 0.06) % 1.3) > 1 ? 1 : at)).then((s) => live && setSrc(s)), 60)
      return () => { live = false; clearInterval(timer) }
    }
    const made = stills.get(key)
    if (made) setSrc(made)
    else void next(() => draw(kind, value, sample, 0.45)).then((s) => { stills.set(key, s); if (live) setSrc(s) })
    return () => { live = false }
  }, [key, play])
  return src ? <img className="gl-art" src={src} alt="" /> : null
}
