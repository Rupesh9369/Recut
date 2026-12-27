// Which clips need a rendered copy of their file, and the copies made so far.
import type { Asset, Project } from './project'
import type { Clip, Fx } from './timeline'

export type Process = {
  stabilize?: { level: 'min' | 'rec' | 'max'; crop: boolean }
  deflicker?: { mode: 'fluorescent' | 'timelapse'; strength: number }
  interpolate?: { fps: number }
  blur?: { amount: number; blend: number; direction: 'both' | 'forward' | 'backward' }
  chroma?: { color: string; strength: number; soften: number; spill: number }
  edge?: { feather: number; shrink: number; invert?: boolean }
  shader?: { id: string; values?: Record<string, number | number[]> }
  transition?: { type: string; seconds: number }
  stroke?: { style: 'solid' | 'dashed'; color: string; width: number; place: number }
}
export type Busy = Record<string, { label: string; done: number }>
export type Job = { input: string; image: boolean; fps: number; width: number; height: number; options: Process; source?: { path: string; start: number; length: number }
  // Effects and transitions render only the part in use. `plan`: an adjustment layer, whose input is rendered first.
  range?: { from: number; length: number }; plan?: object }

// `from` is the source time the copy starts at.
export const rendered = new Map<string, { path: string; url: string; from?: number }>()

// Null when the clip plays its own file.
export function jobFor(asset: Asset, fx: Fx | undefined, fps: number): Job | null {
  const o = fx?.process
  if (!o || asset.kind !== 'video') return null
  // An edge or a line needs something see-through: a cut-out, or a chroma key.
  const see = !!(asset.from || o.chroma)
  const { edge, stroke, ...rest } = o
  const options: Process = { ...rest, ...(see && edge && (edge.feather || edge.shrink || edge.invert) && { edge }), ...(see && stroke && { stroke }) }
  if (!Object.keys(options).length) return null
  if (asset.image && !see && !options.shader) return null
  const source = asset.from && (options.edge || options.stroke || options.chroma) ? asset.from : undefined
  return { input: asset.path, image: !!asset.image, fps, width: asset.width, height: asset.height, options, ...(source && { source }) }
}
// The job for a clip on the timeline.
export function clipJob(p: Project, clip: Clip): Job | null {
  const asset = p.assets.find((a) => a.id === clip.assetId)
  if (!asset) return null
  const job = jobFor(asset, clip.fx, p.fps || 30)
  if (!job) return null
  delete job.options.transition
  if (!job.options.shader) return Object.keys(job.options).length ? job : null
  const from = asset.image ? 0 : Math.floor(clip.in)
  job.range = { from, length: asset.image ? 0 : Math.min(asset.duration || clip.out, Math.ceil(clip.out)) - from }
  return job
}
export const jobKey = (job: Job) => JSON.stringify(job)
