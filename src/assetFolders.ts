// The user's files as folders: what they grouped themselves, and one for every project. Only places are kept.
import { projects } from './project'

export type Folder = { id: string; name: string; paths: string[]; kind: 'recent' | 'mine' | 'loose' | 'project' }

const read = <T>(key: string, empty: T): T => { try { return JSON.parse(localStorage.getItem(key) ?? '') ?? empty } catch { return empty } }
export const loose = () => read<string[]>('my-assets', [])
export const mine = () => read<{ name: string; paths: string[] }[]>('asset-folders', [])
export const keepLoose = (paths: string[]) => localStorage.setItem('my-assets', JSON.stringify([...new Set(paths)]))
export const keepMine = (list: { name: string; paths: string[] }[]) => localStorage.setItem('asset-folders', JSON.stringify(list))

// Names the user gave to files in these lists; the file itself keeps its own.
export const names = () => read<Record<string, string>>('asset-names', {})
export const rename = (path: string, name: string) => localStorage.setItem('asset-names', JSON.stringify({ ...names(), [path]: name }))
const gone = () => read<string[]>('asset-hidden', [])
// Out of every list, "Recent" and the project ones too.
export function forget(path: string) {
  keepLoose(loose().filter((p) => p !== path))
  keepMine(mine().map((f) => ({ ...f, paths: f.paths.filter((p) => p !== path) })))
  localStorage.setItem('asset-hidden', JSON.stringify([...new Set([...gone(), path])]))
}

export function folders(): Folder[] {
  const made: Folder[] = projects().map((p) => ({
    id: `p:${p.id}`, name: p.name, kind: 'project',
    paths: [...new Set(read<{ assets?: { path?: string }[] }>(`vid-editor-p:${p.id}`, {}).assets?.flatMap((a) => (a.path ? [a.path] : [])) ?? [])],
  }))
  const own: Folder[] = mine().map((f) => ({ id: `m:${f.name}`, name: f.name, kind: 'mine', paths: f.paths }))
  const recent = [...new Set([...loose().slice().reverse(), ...made.flatMap((f) => f.paths.slice().reverse())])].slice(0, 9)
  const hidden = new Set(gone())
  return [
    { id: 'recent', name: 'Recent', kind: 'recent' as const, paths: recent },
    ...own,
    { id: 'loose', name: 'My files', kind: 'loose' as const, paths: loose() },
    ...made,
  ].map((f) => ({ ...f, paths: f.paths.filter((p) => !hidden.has(p)) })).filter((f) => f.kind !== 'project' || f.paths.length)
}

// Files added to one of the user's folders, or to "My files".
export function addTo(folder: string, paths: string[]) {
  localStorage.setItem('asset-hidden', JSON.stringify(gone().filter((p) => !paths.includes(p))))
  if (!folder.startsWith('m:')) return keepLoose([...loose(), ...paths])
  keepMine(mine().map((f) => (`m:${f.name}` === folder ? { ...f, paths: [...new Set([...f.paths, ...paths])] } : f)))
}
export function takeFrom(folder: string, path: string) {
  if (folder === 'loose') return keepLoose(loose().filter((p) => p !== path))
  keepMine(mine().map((f) => (`m:${f.name}` === folder ? { ...f, paths: f.paths.filter((p) => p !== path) } : f)))
}
