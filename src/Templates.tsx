// OpenChatCut's motion graphic templates: the gallery, the editable preview and the page a hidden window renders
// frame by frame (see electron/template.cjs).
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { X } from 'lucide-react'
import { Player, Thumbnail } from '@remotion/player'
import * as React from 'react'
import { AbsoluteFill, Audio, Easing, Img, Sequence, Video, interpolate, interpolateColors, random, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion'
import list from './occ/templates.json'
import built from './occ/templates.js'

export type Template = { id: string; name: string; category: string; about: string; width: number; height: number; fps: number; frames: number; props: Record<string, unknown>; fields: { key: string; type: string; label: string }[]; thumb?: string }
export const TEMPLATES = list as Template[]
const scope = { React, useCurrentFrame, useVideoConfig, interpolate, interpolateColors, spring, Easing, random, Img, Video, Audio, Sequence, AbsoluteFill, staticFile }
const made = new Map<string, React.ComponentType<{ item: unknown }>>()
const component = (t: Template) => made.get(t.id) ?? made.set(t.id, (built as Record<string, (s: typeof scope) => React.ComponentType<{ item: unknown }>>)[t.id](scope)).get(t.id)!
const shown = (t: Template, props: Record<string, unknown>) => ({
  component: component(t), inputProps: { item: { props, width: t.width, height: t.height } },
  durationInFrames: t.frames, fps: t.fps, compositionWidth: t.width, compositionHeight: t.height,
})

// The page of the hidden window: one frame at full size on a see-through background.
export function renderFrames(id: string, props: Record<string, unknown>) {
  const t = TEMPLATES.find((x) => x.id === id)!
  document.documentElement.style.background = document.body.style.background = 'transparent'
  const root = createRoot(document.getElementById('root')!)
  const painted = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
  Object.assign(window, {
    frame: async (n: number) => {
      flushSync(() => root.render(<Thumbnail {...shown(t, { ...t.props, ...props })} frameToDisplay={n} style={{ width: t.width, height: t.height }} />))
      await document.fonts.ready
      await Promise.all([...document.images].map((i) => i.decode().catch(() => {})))
      await painted()
    },
  })
}

const CATEGORIES = ['All', ...new Set(TEMPLATES.map((t) => t.category))]
const title = (s: string) => s.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase())

// One frame of a template, filling its box in the viewer; drawn live, so a change shows at once.
export function TemplateFrame({ id, props, seconds }: { id: string; props: Record<string, unknown>; seconds: number }) {
  const t = TEMPLATES.find((x) => x.id === id)
  if (!t) return null
  const frame = Math.max(0, Math.min(t.frames - 1, Math.floor(seconds * t.fps)))
  return <Thumbnail {...shown(t, { ...t.props, ...props })} frameToDisplay={frame} style={{ width: '100%', height: '100%' }} />
}

// A template's texts and colours. It sits in the Inspector.
export function TemplateFields({ template: t, props, set }: { template: Template; props: Record<string, unknown>; set(key: string, value: unknown): void }) {
  // Some templates list no fields; their settings themselves are then the fields.
  const fields = t.fields.length ? t.fields : Object.entries(t.props).map(([key, v]) => ({ key, label: key, type: typeof v === 'number' ? 'number' : String(v).startsWith('#') ? 'color' : 'text' }))
  return (
    <div className="template-fields">
      {!fields.length && <p className="hint">This template has its text and colours built in; only its place and size can be changed.</p>}
      {fields.map((f) => (
        <label key={f.key}><span>{f.label}</span>
          <input type={f.type === 'color' ? 'color' : f.type === 'number' ? 'number' : 'text'} value={String(props[f.key] ?? t.props[f.key] ?? '')}
            onChange={(e) => set(f.key, f.type === 'number' ? Number(e.target.value) : e.target.value)} />
        </label>
      ))}
    </div>
  )
}

// A template picked in the library: it plays here and can be changed before it goes on the timeline.
export function TemplateDraft({ id, add, close }: { id: string; add(props: Record<string, unknown>): void; close(): void }) {
  const t = TEMPLATES.find((x) => x.id === id)!
  const [props, setProps] = useState<Record<string, unknown>>(t.props)
  return (
    <div className="template-draft">
      <header><h4 title={t.name}>{t.name}</h4><button aria-label="Close" onClick={close}><X /></button></header>
      <Player {...shown(t, props)} numberOfSharedAudioTags={0} autoPlay loop controls={false} style={{ width: '100%', aspectRatio: `${t.width} / ${t.height}`, maxHeight: '36vh' }} />
      <button className="export" onClick={() => add(props)}>Add to timeline</button>
      <TemplateFields template={t} props={props} set={(k, v) => setProps({ ...props, [k]: v })} />
    </div>
  )
}

export default function Gallery({ search, open }: { search: string; open(id: string): void }) {
  const [category, setCategory] = useState('All')
  const q = search.toLowerCase()
  const found = TEMPLATES.filter((t) => (category === 'All' || t.category === category) && `${t.name} ${t.category} ${t.about}`.toLowerCase().includes(q))
  return (
    <>
      <div className="chips-row">{CATEGORIES.map((c) => <button key={c} aria-pressed={category === c} onClick={() => setCategory(c)}>{title(c)}</button>)}</div>
      <div className="tiles wide">
        {found.map((t) => (
          <button key={t.id} className="tile template" title={t.about} draggable onDragStart={(e) => e.dataTransfer.setData('stock', JSON.stringify({ template: t.id }))} onClick={() => open(t.id)}>
            <span className="art">{t.thumb && <img src={t.thumb} alt="" loading="lazy" />}</span>
            <span>{t.name}</span>
          </button>
        ))}
      </div>
    </>
  )
}
