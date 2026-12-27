import { useEffect, useRef, useState } from 'react'
import { drawCaption } from './captionDraw'
import { settles, type PosterLook } from './posterDraw'

// The library tile: captions over an upright talking video, moving under the pointer.
export default function LookCanvas({ look }: { look: PosterLook }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [over, setOver] = useState(false)
  useEffect(() => {
    const words = look.sample.split(' ')
    const long = (look.spoken ? words.length * 0.3 + 0.5 : settles(words.length, look)) + 1.2
    let frame = 0
    const start = performance.now()
    const draw = (now: number) => {
      const ctx = canvas.current!.getContext('2d')!
      ctx.clearRect(0, 0, 270, 480)
      // Below the face.
      drawCaption(ctx, look, words, 0, { x: 0.5, y: 0.72, size: Math.min(0.13, 0.17 / look.size) }, 270, 480, false, over ? ((now - start) / 1000) % long : Infinity, words.map((_, i) => i * 0.3))
      if (over) frame = requestAnimationFrame(draw)
    }
    draw(start)
    void document.fonts.ready.then(() => { if (!over && canvas.current) draw(start) })
    return () => cancelAnimationFrame(frame)
  }, [look, over])
  // A video is only made for the tile under the pointer: hundreds at once would not play.
  return (
    <span className="look" onPointerEnter={() => setOver(true)} onPointerLeave={() => setOver(false)}>
      {over ? <video src="./demos/caption-bg.mp4" poster="./demos/caption-bg.jpg" autoPlay muted loop playsInline /> : <img src="./demos/caption-bg.jpg" alt="" loading="lazy" />}
      <canvas ref={canvas} width={270} height={480} />
    </span>
  )
}
