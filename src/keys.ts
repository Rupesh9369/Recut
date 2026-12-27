// The keys of editors people already know. They come before this editor's own keys.
export type EditorStyle = 'own' | 'capcut' | 'premiere' | 'resolve' | 'fcp'
export type KeyAction = 'select' | 'razor' | 'cut' | 'trimStart' | 'trimEnd'

export const EDITOR_STYLES: { id: EditorStyle; name: string; keys: Record<string, KeyAction>; hint: string }[] = [
  { id: 'own', name: 'Start fresh', keys: {}, hint: 'V select, X razor, C cut' },
  { id: 'capcut', name: 'CapCut', keys: { a: 'select', b: 'razor', 'ctrl+b': 'cut', q: 'trimStart', w: 'trimEnd' }, hint: 'A select, B split tool, Ctrl+B split, Q/W trim' },
  { id: 'premiere', name: 'Premiere Pro', keys: { c: 'razor', 'ctrl+k': 'cut', q: 'trimStart', w: 'trimEnd' }, hint: 'V select, C razor, Ctrl+K cut, Q/W trim' },
  { id: 'resolve', name: 'DaVinci Resolve', keys: { a: 'select', b: 'razor', 'ctrl+b': 'cut' }, hint: 'A select, B blade, Ctrl+B split' },
  { id: 'fcp', name: 'Final Cut Pro', keys: { a: 'select', b: 'razor', 'ctrl+b': 'cut', 'alt+[': 'trimStart', 'alt+]': 'trimEnd' }, hint: 'A select, B blade, Ctrl+B cut, Alt+[ ] trim' },
]

export const editorStyle = () => (localStorage.getItem('editor-style') ?? 'own') as EditorStyle
export const styleKey = (style: EditorStyle, key: string, mod: boolean, alt: boolean) =>
  EDITOR_STYLES.find((s) => s.id === style)?.keys[`${mod ? 'ctrl+' : ''}${alt ? 'alt+' : ''}${key}`]
