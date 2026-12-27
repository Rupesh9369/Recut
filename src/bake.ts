// Renders effects, LUTs and transitions into a copy of a clip's file. ffmpeg decodes and encodes in the main
// process; each frame passes through a WebGL canvas here.
import { createGlRuntime } from './occ/runtime'
import { fxPasses } from './occ/fx/uniforms'
import { FX_EFFECTS } from './occ/fx/shaderEffects'
import { LUT_EFFECTS } from './occ/fx/lutEffects'
import { parseCube, primeCube } from './occ/fx/cube'
import { GLSL_TRANSITIONS } from './occ/transitions'
import sony from './occ/luts/Sony_Slog3_s709.cube?raw'
import canon from './occ/luts/CinemaGamut_CanonLog3-to-Canon709_33_Ver.1.0.cube?raw'
import type { Job } from './process'

const ALL = { ...FX_EFFECTS, ...LUT_EFFECTS }
const cubes: Record<string, string> = { 'builtin:slog3-s709': sony, 'builtin:canon-log3-709': canon }

export function makeRenderer(width: number, height: number) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  const gl = createGlRuntime(canvas)
  const flat = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true })!
  const still = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d')!
  return (frame: ImageData | HTMLCanvasElement, job: Pick<Job, 'options'>, seconds: number, from?: ImageData, progress = 1) => {
    let picture: ImageData | HTMLCanvasElement = frame
    const { shader, transition } = job.options
    if (transition && from && progress < 1) {
      const def = GLSL_TRANSITIONS[transition.type]
      gl.render(def.frag, from, picture, progress, def.uniforms({ time: seconds, aspect: width / height, direction: 'left' }))
      still.clearRect(0, 0, width, height)
      still.drawImage(canvas, 0, 0)
      picture = still.canvas
    }
    const def = shader && ALL[`builtin:${shader.id}`]
    if (def) {
      if (def.cube) primeCube(def.cube, parseCube(cubes[def.id]))
      gl.renderFxChain(fxPasses([{ def, overrides: shader.values }], seconds), picture)
      picture = canvas
    }
    if (picture instanceof ImageData) return picture
    flat.clearRect(0, 0, width, height)
    flat.drawImage(picture, 0, 0)
    return flat.getImageData(0, 0, width, height)
  }
}

export async function bake(job: Job, onProgress: (done: number) => void) {
  const api = window.api.bake
  const session = await api.start(job)
  if (session.made) return session.made
  const { id, width, height, total } = session
  try {
    const render = makeRenderer(width, height)
    const image = (bytes: Uint8Array) => new ImageData(new Uint8ClampedArray(bytes), width, height)
    const seconds = job.options.transition?.seconds ?? 0
    let before: ImageData | undefined
    for (let n = 0; ; n++) {
      const next = await api.next(id)
      if (!next) break
      const frame = image(next.frame)
      // A transition goes from the picture as it was at its start to the picture as it is now.
      if (seconds) before ??= frame
      const progress = seconds ? n / Math.max(1, total - 1) : 1
      const out = render(frame, job, n / job.fps, before, progress)
      await api.write(id, new Uint8Array(out.data.buffer))
      onProgress(Math.min(1, (n + 1) / total))
    }
    return await api.end(id)
  } catch (e) {
    await api.cancel(id)
    throw e
  }
}
