import { metadata } from './media'
import { createProject, fromPremiere, type Premiere } from './project'

// Reads one .prproj, finds its media on this PC and saves it as a new project.
export async function importPremiere(file: string) {
  const data = await window.api.readPremiere(file)
  const paths = [...new Set(data.sequences.flatMap((s) => [...s.video, ...s.audio].flat().map((c) => c.path)))]
  const found = await Promise.allSettled((await window.api.probe(paths)).flatMap((p) => (p.kind === 'subtitle' ? [] : [metadata(p)])))
  const assets = found.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
  if (!assets.length) throw new Error('None of the media files of that project could be opened.')
  const id = createProject(data.name, fromPremiere(data, assets))
  return { id, missing: paths.length - assets.length, skipped: data.skipped }
}
