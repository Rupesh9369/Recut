// What the preview and the export need to show a clip's colour settings.
import { colourChain, cubeText, passes, spatialOf, type Colour, type Spatial } from './grade'
import { cubes } from './cubes'
import { LOOKS, drawMask } from './look'

// `chain`: the clip's settings, then those of adjustment layers over it.
export function baseLut(chain: Colour[]) {
  return colourChain(chain.flatMap((c) => passes(c, LOOKS)), cubes())
}
export function localPasses(c: Colour | undefined, w: number, h: number) {
  return (c?.locals ?? []).filter((l) => !l.hidden).slice(0, 3).flatMap((l) => {
    const lut = colourChain([l.colour], cubes(), undefined, l.key ? l.keyColor ?? '#00ff00' : undefined)
    return lut ? [{ lut, mask: l.mask ? drawMask(w, h, { mask: l.mask }).toDataURL('image/png') : undefined }] : []
  })
}
export type Graded = { lut?: string; spatial: Spatial; locals: { lut: string; mask?: string }[] }
export function gradeForExport(c: Colour | undefined, w: number, h: number): Graded | undefined {
  if (!c) return undefined
  const lut = baseLut([c])
  const locals = localPasses(c, w, h).map((l) => ({ lut: cubeText(l.lut), mask: l.mask }))
  const spatial = spatialOf(c)
  return lut || locals.length || Object.values(spatial).some(Boolean) ? { ...(lut && { lut: cubeText(lut) }), spatial, locals } : undefined
}
