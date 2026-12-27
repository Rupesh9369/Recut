// The .recut project file: saving, the question on the way out, and opening one.
import { choose, tell } from './ask'
import { createProject, markFile, packProject, projects, unsaved } from './project'

export async function saveProject(id: string, saveAs = false): Promise<string | null> {
  const entry = projects().find((e) => e.id === id)!
  const file = await window.api.recutSave(saveAs ? '' : entry.file ?? '', entry.name, packProject(id))
  if (file) markFile(id, file)
  return file
}

// False means stay: the question or the save window was cancelled, or writing failed.
export async function askSave(id: string): Promise<boolean> {
  if (!unsaved(id)) return true
  const answer = (['save', 'later', 'cancel'] as const)[await choose(`Save "${projects().find((e) => e.id === id)!.name}" to a .recut file?`, ['Save', "Don't save file", 'Cancel'], { detail: 'Your work stays in Recut either way.' })]
  if (answer === 'later') markFile(id)
  if (answer !== 'save') return answer === 'later'
  try { return !!(await saveProject(id)) } catch (e) { await tell(`Could not save: ${(e as Error).message}`); return false }
}

export async function openRecut(): Promise<string | null> {
  const got = await window.api.recutOpen()
  if (!got) return null
  const id = createProject(got.name, got.project)
  markFile(id, got.file)
  if (got.missing) await tell(`${got.missing} media file${got.missing > 1 ? 's were' : ' was'} not found. Put them in the same folder as the .recut file and open it again.`)
  return id
}
