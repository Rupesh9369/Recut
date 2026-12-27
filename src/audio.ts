// Which audio settings reach a sound clip, and what is sent to the renderer for them.
import type { Project } from './project'
import type { Clip } from './timeline'

export type Bag = Record<string, number | string | boolean>
export type Stack = Bag[]

// Null when nothing is set, so the clip plays its own file.
export function audioStack(p: Project, clip: Clip): Stack | null {
  const layers = [clip.fx?.audio, p.tracks.find((t) => t.id === clip.track)?.audio, p.audio].map((s) => s ?? {})
  return layers.some((s) => s.mute === true || Number(s.volume) || Number(s.pan) || Object.keys(s).some((k) => k.endsWith('.on') && s[k] === true)) ? layers : null
}

// The preview's processed copy of a sound is looked up by this; null plays the file itself.
export function audioKey(p: Project, clip: Clip): { key: string; stack: Stack | null } | null {
  const stack = audioStack(p, clip)
  return stack || clip.fx?.sound ? { stack, key: `${clip.assetId}:sound:${clip.fx?.sound ?? ''}:${JSON.stringify(stack)}` } : null
}
