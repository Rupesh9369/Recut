// A render plan made ready for ffmpeg: motion graphic templates rendered, text and colours turned into pictures and LUTs.
import { rasterise } from './graphics'
import { TEMPLATES } from './Templates'
import type { renderPlan } from './project'
import type { Fx, Graphic } from './timeline'

type Plan = ReturnType<typeof renderPlan>

async function withTemplates(plan: Plan) {
  const video: object[] = []
  for (const item of plan.video as { graphic?: Graphic; start: number; end: number; lead?: number; whole?: [number, number]; fx?: Fx }[]) {
    const g = item.graphic
    if (g?.type !== 'template') { video.push(item); continue }
    const t = TEMPLATES.find((x) => x.id === g.template!.id)
    if (!t) throw new Error(`Template ${g.text} is missing.`)
    const path = await window.api.template(t.id, g.template!.props)
    const lead = item.lead ?? 0
    video.push({
      // Past the template's end its last frame stays, as in the preview.
      path, in: Math.min(lead, (t.frames - 1) / t.fps), out: lead + item.end - item.start, start: item.start, volume: 0, speed: 1, alpha: true, hold: true,
      size: [t.width, t.height], ...(item.whole && { whole: item.whole }),
      fx: { ...item.fx, x: g.x, y: g.y, scale: g.scale ?? 1, rotation: g.rotation ?? 0, opacity: g.opacity ?? 1, fit: 'fit' },
    })
  }
  return { ...plan, video }
}

export const exportPlan = async (plan: Plan) => rasterise(await withTemplates(plan))
