import { fxAt, setFx, sourceTime, thin, withKeys, type Key, type Prop } from './anim'
import { active, toFrame, toPicture } from './look'
import type { Follow } from './VideoExtras'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AudioLines, Captions, Download, Gauge, Link2, Magnet, Maximize2, Pause, Play, Plus, Redo2, ChevronRight, Scissors, Settings as Gear, Undo2, Volume2, X, WandSparkles, ZoomIn, ZoomOut, Scan, SlidersHorizontal, MessageSquare, Film, Moon, Sun, Sparkles } from 'lucide-react'
import { type Clip, copies, cut, cut as cutClips, duration as durationOf, end, linked, move, newId, overwrite, remove, setSpeed, withLayer } from './timeline'
import {
  addCutout, addTimeline, captionKeys, keepCaptions, setCaptionLook, captionRows, captionsToText, staircase, unoverlap, deleteTimeline, editWord, frameSize, insert, load, openTimeline, projects, removeAssets as withoutAssets, renderPlan, restyle, save,
  type Asset, type Premiere, type Project, type Word,
} from './project'
import { captionGroups, captions, chosenFormat, spoken } from './project'
import { runTool, type Editor } from './mcp'
import { drag } from './drag'
import { rasterise, textBox } from './graphics'
import Properties from './Properties'
import type { AgentInfo } from './AgentBar'
import TimelineView, { LABEL, PEAKS, clampZoom, type Strip, type WordRef, timecode, type Mark } from './TimelineView'
import Tools, { toolForKey, type Tool } from './Tools'
import Library, { clock } from './Library'
import { applyStock, type Stock , migrate } from './fx'
import { MOTION } from './presets'
import ProjectSettings from './ProjectSettings'
import Meter from './Meter'
import Record, { type RecordKind } from './Record'
import { anyJob, dropAt, placeAt } from './project'
import { renameProject } from './project'
import Make from './Make'
import { PanelsTopLeft } from 'lucide-react'
import { parseSrt, placeSub, type Sub } from './project'
import Preview, { placed } from './Preview'
import Chat from './Chat'
import Menu, { Items, type Item } from './Menu'
import MenuBar from './MenuBar'
import Modes, { type Mode } from './Modes'
import Storyboard from './Storyboard'
import Plugins from './Plugins'
import { copy, freeze, nestOf, nestWith, paste, pasteLook, patchClips, rampWith, restoreForward, retouchWith, reverseWith, unnest, type Copied } from './actions'
import { makeProject, unsaved } from './project'
import { askSave, openRecut, saveProject } from './recut'
import { ask } from './ask'
import { addGraphic, ADJUSTMENT } from './project'
import LayerButtons from './LayerButtons'
import { dropFx, type Dragged } from './fx'
import { audioKey, type Stack } from './audio'
import { heard } from './timeline'
import { bake } from './bake'
import StudioTimeline from './StudioTimeline'
import { StudioSide, StudioScrub, StudioMarks, ProjectList } from './Studio'
import { setTheme, useTheme } from './theme'
import SourceViewer from './SourceViewer'
import TranscribeAsk, { type TranscribeOptions } from './TranscribeAsk'
import { exportPlan } from './exportPlan'
import { TEMPLATES, TemplateDraft } from './Templates'
import { jobKey, rendered, type Busy, type Job } from './process'
import Settings, { type Config, type Model } from './Settings'
import type { KeyChange } from './Settings'
import { metadata, type Probed } from './media'
import ExportDialog, { ExportProgress, type ExportSettings } from './ExportDialog'
import SmartTools from './SmartTools'
import { faces, runSmart } from './smartRun'
import { RATIOS, reframe } from './smart'
import { ExportCard } from './ChatParts'
import { captionFile, lines, type CaptionFile } from './srt'
import type { Graphic } from './timeline'
import { editorStyle, styleKey } from './keys'

declare global {
  interface Window {
    api: {
      pick(): Promise<string[]>
      window(action: 'new' | 'close' | 'destroy' | 'exit' | 'fullscreen' | 'displays' | 'move', arg?: number): Promise<{ id: number; name: string }[]>
      uiZoom(factor: number): void
      saveText(name: string, text: string): Promise<string | null>
      recutSave(file: string, name: string, text: string): Promise<string | null>
      recutOpen(): Promise<{ file: string; name: string; project: import('./project').Project; missing: number } | null>
      unsaved(flag: boolean): void
      onClosing(fn: () => void): () => void
      derive(job: { type: 'frame' | 'reverse' | 'ramp'; file: string; start: number; length?: number; video?: boolean; segments?: [number, number][] }): Promise<string>
      probe(files: string[]): Promise<(Probed | { kind: 'subtitle'; path: string; name: string; text: string })[]>
      findPremiere(): Promise<{ path: string; name: string; folder: string; time: number }[]>
      pickPremiere(): Promise<{ path: string; name: string; folder: string; time: number }[]>
      readPremiere(file: string): Promise<Premiere>
      projectFolder(name: string): Promise<string>
      projectOpen(dir?: string): Promise<void>
      libraryAdd(): Promise<{ types: Record<string, string>; items: import('./Packs').Pack[] }>
      fetchLink(what: { url: string; from: string; to: string }): Promise<string[]>
      trash(file: string): Promise<void>
      onMadeFile(fn: (file: string) => void): () => void
      peaks(file: string, rate: number, channel?: number): Promise<number[]>
      snapshot(rect: { x: number; y: number; width: number; height: number }): Promise<void>
      strip(file: string, duration: number): Promise<Strip>
      pathOf(file: File): string
      export(project: unknown, target?: string): Promise<string | null>
      onProgress(fn: (p: number) => void): () => void
      proxy(file: string, divisor: number): Promise<string>
      models(): Promise<Model[]>
      downloadModel(name: string): Promise<void>
      deleteModel(name: string): Promise<void>
      transcribe(file: string, translate?: boolean, engine?: string): Promise<Word[]>
      onTranscribeProgress(fn: (file: string, done: number) => void): () => void
      cutoutReady(): Promise<boolean>
      silences(file: string, noise: number, least: number): Promise<[number, number][]>
      trackFaces(job: { path: string; start: number; length: number; width: number; height: number }, download?: boolean): Promise<[number, number | null][]>
      chooseFolder(): Promise<string>
      cutout(job: unknown, download?: boolean): Promise<Probed>
      cancelCutout(): Promise<void>
      agentList(): Promise<AgentInfo[]>
      agentLogin(id: string): Promise<void>
      pickFolder(): Promise<string[]>
      screens(): Promise<{ id: string; name: string }[]>
      chooseScreen(id: string): Promise<void>
      saveRecording(kind: RecordKind, bytes: ArrayBuffer): Promise<string>
      reveal(file: string): Promise<void>
      exportCancel(): Promise<void>
      writeBeside(video: string, ext: string, text: string): Promise<string | null>
      fileInfo(file: string): Promise<[string, string][]>
      fxAudio(file: string, name: string, stack?: Stack | null): Promise<string>
      stockSearch(query: string, category: 'music' | 'sfx'): Promise<StockSound[]>
      stockWave(id: string): Promise<number[]>
      process(job: Job, key: string): Promise<{ path: string; url: string }>
      composite(plan: object): Promise<string>; nest(plan: object): Promise<string>; trackObject(job: { file: string; start: number; length: number; width: number; height: number; at: number; box: [number, number, number, number]; scale: boolean; planar: boolean }): Promise<[number, number, number, number, number][]>; eyeContact(job: { file: string; start: number; length: number; width: number; height: number; at: number; eyes: number[][]; fps: number; strength: number }): Promise<string>
      theme(theme: string): Promise<void>
      template(id: string, props: Record<string, unknown>): Promise<string>
      onTemplateProgress(fn: (done: number) => void): () => void
      bake: {
        start(job: Job): Promise<{ made?: { path: string; url: string }; id: string; width: number; height: number; total: number }>
        next(id: string): Promise<{ frame: Uint8Array; before?: Uint8Array } | null>
        write(id: string, frame: Uint8Array): Promise<void>
        end(id: string): Promise<{ path: string; url: string }>
        cancel(id: string): Promise<void>
      }
      onProcessProgress(fn: (e: { key: string; done: number }) => void): () => void
      mediaSearch(kind: string, query: string, page: number): Promise<StockMedia[]>
      stockAdd(item: StockSound | StockMedia): Promise<string>
      agentAsk(job: { agent: string; prompt: string; model?: string; effort?: string; fast?: boolean; image?: boolean; session?: string; solo?: boolean; files?: string[]; style?: string; learn?: boolean; allow?: 'all' | string[] }): Promise<void>
      dictate(bytes: ArrayBuffer): Promise<string>
      styles(): Promise<{ id: string; name: string; cover: string }[]>
      removeStyle(id: string): Promise<{ id: string; name: string; cover: string }[]>
      exportStyle(id: string): Promise<string>
      importStyle(): Promise<{ id: string; name: string } | null>
      openStyle(id: string): Promise<{ name: string; recipe: string; files: { name: string; path: string; url: string }[] }>
      updateCheck(): Promise<{ version: string; notes: string; url: string; required: boolean } | null>
      updateOpen(url: string): void
      agentStop(): Promise<void>
      onAgent(fn: (e: { steps?: string[]; current?: number; id?: string; path?: string; part?: number; type: string; text?: string; name?: string; message?: string; session?: string }) => void): () => void
      onCutoutProgress(fn: (p: number) => void): () => void
      settings(): Promise<Config>
      setSettings(change: KeyChange): Promise<Config>
      tools(): Promise<import('./Installs').Install[]>
      installTool(id: string): Promise<void>
      ollamaPull(name: string): Promise<void>
      onToolProgress(fn: (id: string, line: string) => void): () => void
      generate(name: string, args: Record<string, unknown>): Promise<string[]>
      credits(): Promise<number>
      library(): Promise<{ types: Record<string, string>; items: import('./Packs').Pack[] }>
      copy(text: string): Promise<void>
      onModelProgress(fn: (name: string, p: number) => void): () => void
      onMcpError(fn: (message: string) => void): () => void
      onMcpCall(fn: (id: string, name: string, args: Record<string, unknown>) => void): () => void
      mcpReply(id: string, ok: boolean, value: unknown): void
    }
  }
}

const LABELS: [string, string][] = [
  ['Violet', '#6e56cf'], ['Iris', '#5b5bd6'], ['Blue', '#0090ff'], ['Cerulean', '#00a2c7'], ['Teal', '#12a594'], ['Green', '#30a46c'], ['Forest', '#4d7c0f'],
  ['Yellow', '#f5d90a'], ['Mango', '#f76b15'], ['Rose', '#e5484d'], ['Magenta', '#d6409f'], ['Lavender', '#b197fc'], ['Tan', '#ad7f58'], ['Brown', '#7c4a1d'],
]

const stored = (key: string, fallback: number) => Number(localStorage.getItem(key)) || fallback

export type StockSound = { id: string; title: string; creator: string; seconds: number; url: string; type: string; license: string; credit: string; wave?: string }
export type StockMedia = { id: string; title: string; creator: string; thumb: string; url: string; type: string; credit: string; motion?: string; seconds?: number; sticker?: boolean }

const Stairs = () => <svg className="lucide" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 5h5v5h5v5h5v5h3" /></svg>
type Panel = 'ai' | 'media' | 'inspector' | 'timeline'
const PANELS: [Panel, string][] = [['ai', 'AI panel'], ['media', 'Media panel'], ['inspector', 'Inspector'], ['timeline', 'Timeline']]

export default function App({ id, onExit, onOpen }: { id: string; onExit(): void; onOpen(id: string): void }) {
  const [history, setHistory] = useState(() => ({ past: [] as Project[], now: migrate(load(id)), future: [] as Project[] }))
  const [name, setName] = useState(() => projects().find((p) => p.id === id)?.name ?? 'Project')
  const [naming, setNaming] = useState(false)
  const [hidden, setHidden] = useState<Panel[]>(() => JSON.parse(localStorage.getItem('hidden-panels') ?? '[]'))
  const [panels, setPanels] = useState<{ x: number; y: number } | null>(null)
  const [chatWidth, setChatWidth] = useState(() => stored('chat-width', 330))
  const [studio, setStudio] = useState(true)
  const [page, setPage] = useState<Exclude<Mode, 'studio'>>('edit')
  // Changing the face of the same project is not leaving it, so nothing asks to be saved.
  const go = (mode: Mode) => {
    setAnnotating(false)
    if (mode === 'studio') { setStudio(true); setView('Viewer') } else { setStudio(false); setPage(mode) }
  }
  const [moreTools, setMoreTools] = useState(false)
  const [looping, setLooping] = useState(false)
  const looped = useRef(false)
  looped.current = looping
  const theme = useTheme()
  // The studio lets the window's glass show through; the editor does not.
  useEffect(() => { document.documentElement.classList.toggle('glass', studio); return () => document.documentElement.classList.remove('glass') }, [studio])
  const [sideWidth, setSideWidth] = useState(() => stored('studio-side', 210))
  const [chatShare, setChatShare] = useState(() => stored('studio-chat', 0.5))
  const [sequence, setSequence] = useState(false)
  const [shortcuts, setShortcuts] = useState(false)
  const [t, setT] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [selected, setSelected] = useState(new Set<string>())
  const [maskEdit, setMaskEdit] = useState<{ id: string; node: number } | null>(null)
  const [picked, setPicked] = useState(new Set<string>()) // library selection
  const [folder, setFolder] = useState('')
  const [zoom, setZoom] = useState(20) // pixels per second
  const [height, setHeight] = useState(() => stored('timeline-height', 300))
  const [heights, setHeights] = useState<Record<string, number>>(() => JSON.parse(localStorage.getItem('layer-heights') ?? '{}'))
  const [libraryWidth, setLibraryWidth] = useState(() => stored('library-width', 320))
  const [inspectorWidth, setInspectorWidth] = useState(() => stored('inspector-width', 0)) // 0: follows the window
  const [tool, setTool] = useState<Tool>('select')
  const [word, setWord] = useState<WordRef | null>(null)
  const [pickedWords, setPickedWords] = useState<Set<string>>(() => new Set())
  // The captions a look or a change is meant for: the ones picked on the timeline, else the one clicked.
  const chosenWords = () => (pickedWords.size ? pickedWords : new Set(word ? captionKeys(latest.current, `${word.asset}:${word.index}`) : []))
  const [strips, setStrips] = useState<Record<string, Strip>>({})
  const stripped = useRef(new Set<string>())
  const [quality, setQuality] = useState(() => stored('preview-quality', 1))
  const [proxies, setProxies] = useState<Record<string, string>>({})
  const [status, setStatus] = useState('')
  const [annotating, setAnnotating] = useState(false)
  const [markArea, setMarkArea] = useState(false) // a mark is a dragged box rather than a point
  const [marks, setMarks] = useState<Mark[]>([])
  const writeNote = (id: string, note: string) => setMarks((all) => all.map((m) => (m.id === id ? { ...m, note } : m)))
  const clockTenths = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(1).padStart(4, '0')}`
  // A mark keeps a small picture of the frame it was made on.
  const addMark = (m: Omit<Mark, 'id' | 'thumb'>) => {
    let thumb = ''
    const video = [...document.querySelectorAll<HTMLVideoElement>('.stage .picture video')].find((v) => v.videoWidth && getComputedStyle(v).visibility !== 'hidden')
      ?? document.querySelector<HTMLVideoElement>('.stage .picture video')
    if (video?.videoWidth) {
      const canvas = document.createElement('canvas')
      canvas.width = 96
      canvas.height = Math.round((96 * video.videoHeight) / video.videoWidth)
      try { canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height); thumb = canvas.toDataURL('image/jpeg', 0.7) } catch { /* no picture to show */ }
    }
    setMarks((all) => [...all, { ...m, id: newId(), thumb }])
  }
  const [exporting, setExporting] = useState(false)
  const [magnet, setMagnet] = useState(true)
  const [settings, setSettings] = useState(false)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const [renaming, setRenaming] = useState('')
  const [peaks, setPeaks] = useState<Record<string, number[]>>({})
  const asked = useRef(new Set<string>())
  const off = (p: Panel) => hidden.includes(p)
  const closeMenu = useCallback(() => setMenu(null), [])
  const [popup, setPopup] = useState<{ x: number; y: number; items: Item[] } | null>(null)
  const closePopup = useCallback(() => setPopup(null), [])
  const [linkedSelection, setLinkedSelection] = useState(true)
  const [waves, setWaves] = useState(true)
  const [cropping, setCropping] = useState('')
  const [view, setView] = useState<'Viewer' | 'Plugins'>('Viewer')
  const [peekAt, setPeekAt] = useState<number>()
  const [libraryTab, setLibraryTab] = useState({ name: 'Media Pool', n: 0 })
  const [inspectorTab, setInspectorTab] = useState({ name: 'Video', n: 0 })
  const [displays, setDisplays] = useState<{ id: number; name: string }[]>([])
  const [uiSize, setUiSize] = useState(() => stored('interface-size', 100))
  const [tall, setTall] = useState(false)
  const clipboard = useRef<Copied[]>([])

  const project = history.now
  const { assets, clips, tracks } = project
  const duration = durationOf(clips)
  const latest = useRef(project)
  latest.current = project

  const commit = (before: Project, after: Project) => {
    latest.current = after
    setHistory((h) => ({ past: [...h.past.slice(-99), before], now: after, future: [] }))
  }
  const edit = (change: (p: Project) => Project) => {
    setPlaying(false)
    // Applied at once, not at the next render: the AI's tools read the project right after changing it.
    const now = latest.current
    const next = change(now)
    if (next !== now) commit(now, next)
  }
  const lastTweak = useRef({ key: '', at: 0 })
  const tweak = (key: string, after: Project) => {
    const now = performance.now()
    const same = lastTweak.current.key === key && now - lastTweak.current.at < 800
    lastTweak.current = { key, at: now }
    setPlaying(false)
    if (!same) return commit(latest.current, after)
    latest.current = after
    setHistory((h) => ({ ...h, now: after }))
  }
  const editClips = (change: (c: Clip[]) => Clip[]) =>
    edit((p) => {
      const next = change(p.clips)
      return next === p.clips ? p : { ...p, clips: next }
    })
  const undo = () => { setPlaying(false); setHistory((h) => (h.past.length ? { past: h.past.slice(0, -1), now: h.past.at(-1)!, future: [h.now, ...h.future] } : h)) }
  const redo = () => { setPlaying(false); setHistory((h) => (h.future.length ? { past: [...h.past, h.now], now: h.future[0], future: h.future.slice(1) } : h)) }

  const pickClips = (ids: Set<string>) => { setSelected(ids); setPicked(new Set()); if (ids.size) setWord(null) }
  const pickAssets = (ids: Set<string>) => { setPicked(ids); setSelected(new Set()) }
  useEffect(() => { if (!picked.size) setPeekAt(undefined) }, [picked])

  // One file picked in the media pool is shown in the viewer.
  const peek = picked.size === 1 && !playing ? assets.find((a) => picked.has(a.id)) : undefined
  const chosen = clips.filter((c) => selected.has(c.id))
  const has = chosen.length > 0
  // Cut the selection if there is one, otherwise every layer.
  const cutHere = (keep: 'both' | 'left' | 'right' = 'both') => editClips((c) => cut(c, t, has ? selected : null, keep))
  const duplicate = () => {
    if (!has) return
    const from = Math.min(...chosen.map((c) => c.start))
    const to = Math.max(...chosen.map(end))
    const added = copies(clips, selected).map((c) => ({ ...c, start: c.start + to - from }))
    const ids = new Set(added.map((c) => c.id))
    editClips((c) => overwrite([...c, ...added], ids))
    setSelected(ids)
  }
  const removeAssets = (ids: Set<string>) => {
    edit((p) => withoutAssets(keepCaptions(p, (c) => ids.has(c.assetId)), ids))
    setPicked(new Set())
    setStatus('Removed from the project (your files are untouched). Ctrl+Z brings it back.')
  }
  const erase = (ripple: boolean) => {
    if (word) {
      edit((p) => editWord(p, word.asset, word.index, ''))
      setWord(null)
    } else if (picked.size) removeAssets(picked)
    // Closing the gap cuts that stretch of the film out, so its captions go with it.
    else if (has) edit((p) => { const kept = ripple ? p : keepCaptions(p, (c) => selected.has(c.id)); return { ...kept, clips: remove(kept.clips, selected, ripple) } })
  }
  const change = (patch: Partial<Clip>) => editClips((c) => c.map((x) => (selected.has(x.id) ? { ...x, ...patch } : x)))
  // Linked clips share one id; unlinking gives each its own.
  const link = (together: boolean) => {
    const shared = newId()
    editClips((c) => c.map((x) => (selected.has(x.id) ? { ...x, link: together ? shared : newId() } : x)))
  }

  const seek = (x: number) => { setPlaying(false); setPicked(new Set()); setT(Math.max(0, x)) }
  const toggle = () => {
    if (!duration) return
    setPicked(new Set())
    if (!playing && t >= duration - 0.01) setT(0)
    setPlaying(!playing)
  }
  const jump = (dir: 1 | -1) => {
    const edges = [...new Set([0, ...clips.flatMap((c) => [c.start, end(c)])])].sort((a, b) => a - b)
    seek(dir > 0 ? edges.find((e) => e > t + 0.01) ?? duration : edges.findLast((e) => e < t - 0.01) ?? 0)
  }

  const addToTimeline = (list: Asset[]) =>
    edit((p) => list.reduce((acc, a) => ({ ...acc, clips: insert(acc, a).clips }), p))

  // Files chosen with Import wait in the media pool; `place` also puts them on the timeline.
  const add = async (files: string[], place = true): Promise<string> => {
    const fresh = files.filter((f) => f && !latest.current.assets.some((a) => a.path === f))
    if (!fresh.length) return 'Nothing new to import.'
    setStatus('Importing…')
    let message = ''
    // In the studio only an empty timeline takes a new file by itself; the AI's edits bring their own.
    const put = place && !(studio && latest.current.clips.length)
    try {
      const probed = await window.api.probe(fresh)
      const results = await Promise.allSettled(probed.filter((p) => p.kind !== 'subtitle').map((p) => metadata(p as Probed)))
      const ok = results.flatMap((r) => (r.status === 'fulfilled' ? [{ ...r.value, folder: folder || undefined }] : []))
      if (ok.length) edit((p) => ok.reduce((acc, a) => ({ ...acc, assets: [...acc.assets, a], clips: put ? insert(acc, a).clips : acc.clips }), p))
      // Subtitle files go the same way as other media.
      const titles = probed.flatMap((p) => {
        if (p.kind !== 'subtitle' || latest.current.subs?.some((s) => s.path === p.path)) return []
        const lines = parseSrt(p.text)
        return lines.length ? [{ sub: { id: newId(), name: p.name, path: p.path, at: 0, folder: folder || undefined }, lines }] : []
      })
      if (titles.length) edit((p) => (place
        ? titles.reduce((acc: Project, s) => placeSub(acc, s.sub, s.lines), { ...p, captionsOff: false })
        : { ...p, subs: [...(p.subs ?? []), ...titles.map((s) => ({ ...s.sub, on: '', lines: s.lines }))] }))
      const failed = fresh.length - ok.length - titles.length
      message = failed ? `${failed} file(s) could not be opened (unsupported format or codec).` : ''
    } catch (e) {
      message = `Import failed: ${(e as Error).message}`
    }
    setStatus(message)
    return message || `Imported ${fresh.length} file(s).`
  }
  // A recording is put where the playhead was when it started, on a layer that is free there.
  const recordAt = useRef(0)
  const recorded = async (kind: RecordKind, bytes: ArrayBuffer) => {
    setStatus('Saving the recording…')
    try {
      const file = await window.api.saveRecording(kind, bytes)
      const asset = await metadata((await window.api.probe([file]))[0] as Probed)
      edit((p) => placeAt({ ...p, assets: [...p.assets, asset] }, asset, recordAt.current))
      setStatus(`${asset.name} added at ${clock(recordAt.current)}.`)
    } catch (e) {
      setStatus((e as Error).message.replace(/^.*Error: /, ''))
    }
  }
  const importFiles = async () => { await add(await window.api.pick(), false) }

  const [hearing, setHearing] = useState<Record<string, number>>({}) // files being transcribed, 0 to 1
  // Words are kept per file, so captions follow the clips through every cut and move.
  const transcribeOne = async (assetId: string, { translate = false, captions = true, engine }: Partial<TranscribeOptions> & { engine?: string } = {}) => {
    const a = latest.current.assets.find((x) => x.id === assetId)
    if (!a) return
    if (!a.hasAudio) throw new Error(`${a.name} has no sound.`)
    const at = (done: number) => {
      setHearing((all) => ({ ...all, [a.id]: done }))
      setStatus(`Transcribing ${a.name}… ${Math.floor(done * 100)}%`)
    }
    at(0)
    const stop = window.api.onTranscribeProgress((file, done) => { if (file === a.path) at(done) })
    let words: Word[]
    try {
      words = await window.api.transcribe(a.path, translate, engine)
    } finally {
      stop()
      setHearing(({ [a.id]: _, ...rest }) => rest)
    }
    const next = { ...latest.current, words: { ...latest.current.words, [a.id]: words }, captionsOff: captions ? false : latest.current.captionsOff || !Object.keys(latest.current.words).length }
    const srt: Sub = { id: `srt:${a.id}`, name: `${a.name.replace(/\.[^.]+$/, '')}.srt`, path: '', at: 0, on: '', folder: a.folder, lines: words }
    // Captions that were held back when the file was placed show now.
    const show = (list: Project['clips']) => (captions ? list.map((c) => (c.assetId === a.id && c.noCaptions ? { ...c, noCaptions: undefined } : c)) : list)
    commit(latest.current, { ...next, clips: show(next.clips), timelines: next.timelines.map((s) => ({ ...s, clips: show(s.clips) })), subs: [...(next.subs ?? []).filter((s) => s.id !== srt.id), srt] })
    setStatus(`Transcribed ${a.name}: ${words.length} words.`)
  }
  const [asking, setAsking] = useState<Asset[] | null>(null)
  const transcribe = (list: Asset[]) => { if (list.length) setAsking(list) }
  const transcribeAll = async (list: Asset[], options: TranscribeOptions) => {
    try {
      for (const a of list) await transcribeOne(a.id, options)
      commit(latest.current, { ...latest.current, captionFormat: { ...options.format, exact: true } })
    } catch (e) {
      const message = (e as Error).message
      if (message.includes('NO_MODEL')) {
        setStatus('Download a Whisper model first, then transcribe again.')
        setSettings(true)
      } else setStatus(`Transcription failed: ${message}`)
    }
  }

  const addSubtitles = (list: Sub[]) => edit((p) => list.reduce((acc: Project, s) => placeSub(acc, s, acc.words[s.id]?.length ? acc.words[s.id] : s.lines ?? []), { ...p, captionsOff: false }))
  const applyFx = (kind: Stock, name: string) => {
    const next = applyStock(latest.current, selected, t, kind, name)
    if (!next) return setStatus(kind === 'sound' || kind === 'audiofade' ? 'Select a sound clip first.' : 'Select a video clip first.')
    setPlaying(false)
    setPicked(new Set()) // back from a file preview to the timeline, where the change shows
    commit(latest.current, next)
    setStatus(kind === 'effect' || kind === 'sound' ? '' : 'Applied. Press play to see it.')
  }
  // `drop` is where a dragged item was let go; a click uses the usual place.
  const addSound = async (item: StockSound, drop?: { at: number; track?: string }) => {
    setStatus(`Downloading ${item.title}…`)
    try {
      const file = await window.api.stockAdd(item)
      const known = latest.current.assets.find((a) => a.path === file)
      if (drop) {
        const asset = known ?? { ...(await metadata((await window.api.probe([file]))[0] as Probed)) }
        edit((p) => dropAt(p.assets.some((a) => a.id === asset.id) ? p : { ...p, assets: [...p.assets, asset] }, [asset], drop.at, drop.track))
      } else if (known) addToTimeline([known])
      else await add([file])
      setStatus(`${item.title} added. Credit: ${item.credit}`)
    } catch (e) {
      setStatus((e as Error).message.replace(/^.*Error: /, ''))
    }
  }
  // A stock picture or clip goes in at the playhead, above whatever is there.
  const addMedia = async (item: StockMedia, drop?: { at: number; track?: string }) => {
    const at = drop?.at ?? t
    setStatus(`Downloading ${item.title}…`)
    try {
      const file = await window.api.stockAdd(item)
      let asset = latest.current.assets.find((a) => a.path === file)
      if (!asset) asset = { ...(await metadata((await window.api.probe([file]))[0] as Probed)), ...(item.sticker && { cutout: true }) }
      const made = asset
      setPlaying(false)
      edit((p) => dropAt(p.assets.some((a) => a.id === made.id) ? p : { ...p, assets: [...p.assets, made] }, [made], at, drop?.track))
      setStatus(`${item.title} added. Credit: ${item.credit}`)
    } catch (e) {
      setStatus((e as Error).message.replace(/^.*Error: /, ''))
    }
  }
  // A motion graphic goes on the timeline as a layer of its own, drawn live; it is rendered when exporting.
  const addTemplate = (id: string, props: Record<string, unknown> = {}, at = t, place: { x: number; y: number } = { x: 0.5, y: 0.5 }) => {
    const template = TEMPLATES.find((x) => x.id === id)
    if (!template) throw new Error('No such template.')
    const [W, H] = frameSize(latest.current)
    const fit = Math.min(W / template.width, H / template.height)
    const made = addGraphic(latest.current, { type: 'template', text: template.name, template: { id, props }, ...place, w: (template.width * fit) / W, h: (template.height * fit) / H, color: '#ffffff', size: 0 }, at, template.frames / template.fps)
    setPlaying(false)
    commit(latest.current, made.project)
    pickClips(new Set([made.id]))
    setDraft('')
    showPanel('inspector')
    return made.id
  }
  const [draft, setDraft] = useState('') // a template open in the Inspector, not on the timeline yet
  useEffect(() => { if (selected.size) setDraft('') }, [selected])
  // Something from the library let go on the timeline, at `at`, maybe on a clip.
  const dropStock = (item: StockSound | StockMedia | Dragged, at: number, track?: string, clip?: string) => {
    if ('thumb' in item) return void addMedia(item, { at, track })
    if ('url' in item) return void addSound(item, { at, track })
    if ('motion' in item) return addMotion(item.motion, at)
    if ('template' in item) return void addTemplate(item.template, {}, at)
    if ('graphic' in item) return place(item.graphic, at)
    const made = dropFx(latest.current, ...item.fx, at, clip)
    if (!made) return setStatus(item.fx[0] === 'audiofade' ? 'Drop it on a sound clip.' : 'Drop it on a video clip.')
    setPlaying(false)
    commit(latest.current, made.project)
    pickClips(new Set([made.id]))
  }
  const addMotion = (name: string, at = t) => {
    const made = MOTION.find((m) => m.name === name)!
    let next = latest.current
    const ids = new Set<string>()
    for (const { fx, ...g } of made.layers) {
      const one = addGraphic(next, { x: 0.5, y: 0.5, w: 0.3, h: 0.3, color: '#ffffff', size: 0.08, ...g }, at, made.seconds)
      next = { ...one.project, clips: one.project.clips.map((c) => (c.id === one.id ? { ...c, fx } : c)) }
      ids.add(one.id)
    }
    setPlaying(false)
    commit(latest.current, next)
    pickClips(ids)
  }

  // Projects used to start as 16:9 whatever went into them; one that holds only upright video follows it.
  useEffect(() => {
    const videos = latest.current.clips.flatMap((c) => { const a = !c.graphic && latest.current.assets.find((x) => x.id === c.assetId); return a && a.kind === 'video' && a.width ? [a] : [] })
    if (latest.current.ratio === '1920x1080' && videos.length && videos.every((a) => a.height > a.width)) edit((p) => ({ ...p, ratio: 'auto' }))
  }, [clips, project.ratio])
  const [exportAsk, setExportAsk] = useState(false)
  const exportPart = useRef([0, 1]) // which of several exports is being written
  const exportVideo = () => { setPlaying(false); setExportAsk(true) }
  // What the export window shows while and after it works.
  const [job, setJob] = useState<{ done: number; out?: string; error?: string } | null>(null)
  const captionText = (kind: CaptionFile) => {
    const words = spoken(project)
    const format = chosenFormat(project)
    return captionFile(format ? captionGroups(words, format) : lines(words), kind)
  }
  const runExport = async ({ what, size, fps, format, codec, quality, bitrate, captions: burn, sidecar, captionType, all }: ExportSettings) => {
    if (what === 'captions') {
      try {
        const out = await window.api.saveText(`${name}.${captionType}`, captionText(captionType))
        if (out) setJob({ done: 1, out })
      } catch (e) {
        setJob({ done: 0, error: (e as Error).message })
      }
      return
    }
    const folder = all ? await window.api.chooseFolder() : ''
    if (all && !folder) return
    setExporting(true)
    setJob({ done: 0 })
    try {
      const write = async (p: Project, target?: string) => {
        const plan = renderPlan(p)
        if (!burn) plan.captions = []
        const out = await window.api.export({ ...(await exportPlan(plan)), ...(fps && { fps }), size, format, codec, quality, bitrate }, target)
        if (out && sidecar && spoken(p).length) await window.api.writeBeside(out, captionType, captionText(captionType))
        return out
      }
      let out: string | null = null
      if (!all) out = await write(project)
      else {
        const found = await faces(project, true)
        const [w, h] = frameSize(project)
        const sep = folder.includes('\\') ? '\\' : '/'
        const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')
        const base = `${folder}${sep}${name.replace(/[<>:"/\\|?*]/g, '').trim() || 'export'} ${stamp}`
        for (const [i, ratio] of RATIOS.entries()) {
          const [a, b] = ratio.split(':').map(Number)
          // The shape the timeline already has goes out exactly as it was made.
          const shaped = Math.abs(w / h - a / b) < 0.01 ? project : reframe(project, ratio, found)
          exportPart.current = [i, RATIOS.length]
          out = await write(shaped, `${base} ${ratio.replace(':', 'x')}.${format}`)
        }
      }
      setJob(out ? { done: 1, out } : null)
      setStatus(out ? `Saved: ${out}` : '')
    } catch (e) {
      const error = (e as Error).message.replace(/^.*?Error: /, '')
      setJob(error === 'Export cancelled.' ? null : { done: 0, error })
      setStatus(error === 'Export cancelled.' ? error : `Export failed: ${error}`)
    }
    exportPart.current = [0, 1]
    setExporting(false)
  }

  const [cutting, setCutting] = useState('') // the clip whose background is being removed
  const [cutDone, setCutDone] = useState(0)
  useEffect(() => window.api.onCutoutProgress((p) => { setCutDone(p); setStatus(p < 1 ? `Looking at the video ${Math.round(p * 100)}%` : '') }), [])

  // Clips with effects that need a render: one at a time, a moment after the last change.
  const [working, setWorking] = useState<{ key: string; done: number } | null>(null)
  const [renders, setRenders] = useState(0)
  const failed = useRef(new Set<string>())
  useEffect(() => window.api.onProcessProgress((e) => setWorking((w) => (w?.key === e.key ? e : w))), [])
  const waiting = project.clips.flatMap((c) => {
    const job = anyJob(project, c)
    return job && !rendered.has(jobKey(job)) && !failed.current.has(jobKey(job)) ? [{ clip: c.id, job, key: jobKey(job) }] : []
  })
  useEffect(() => {
    const next = waiting[0]
    if (!next || working) return
    const timer = setTimeout(async () => {
      setWorking({ key: next.key, done: 0 })
      try {
        const { shader, transition } = next.job.options
        const { plan, ...job } = next.job
        if (plan) job.input = await window.api.composite(await exportPlan(plan as ReturnType<typeof renderPlan>))
        rendered.set(next.key, shader || transition
          ? { ...await bake(job, (done) => setWorking({ key: next.key, done })), from: job.range?.from }
          : await window.api.process(next.job, next.key))
      } catch (e) {
        failed.current.add(next.key)
        setStatus(`Processing failed: ${(e as Error).message.replace(/^.*Error: /, '')}`)
      }
      setWorking(null)
      setRenders((n) => n + 1)
    }, 700)
    return () => clearTimeout(timer)
  }, [waiting[0]?.key, working?.key, renders])
  const busy: Busy = Object.fromEntries(waiting.map((w) => [w.clip, { label: w.job.options.transition ? 'Transition' : w.job.options.shader ? 'Effect' : w.job.options.chroma || w.job.source ? 'Cutout' : 'Video', done: working?.key === w.key ? working.done : 0 }]))
  if (cutting) busy[cutting] = { label: 'Auto cutout', done: cutDone }
  // A file being transcribed shows how far it has got on its picture, or on its sound if it has none.
  const heardOn = Object.fromEntries(clips.flatMap((c) => {
    const done = hearing[c.assetId]
    const picture = assets.find((a) => a.id === c.assetId)?.kind === 'video'
    return done === undefined || picture !== (tracks.find((x) => x.id === c.track)?.kind === 'video') ? [] : [[c.id, done]]
  }))
  // Magic selection: the people in a video or image clip, on their own layer above it.
  const removeBackground = async (clipId: string, download?: boolean) => {
    const now = latest.current
    const clip = now.clips.find((c) => c.id === clipId)
    const source = clip && now.assets.find((a) => a.id === clip.assetId)
    if (!clip || !source || source.kind !== 'video') throw new Error('Select a video or image clip.')
    setCutting(clipId)
    setCutDone(0)
    setStatus('Removing background...')
    try {
      const made = await window.api.cutout({
        path: source.path, start: clip.in, length: clip.out - clip.in, width: source.width, height: source.height, fps: now.fps || 30, image: !!source.image,
      }, download)
      const asset: Asset = {
        ...made, id: newId(), name: `${source.name.replace(/\.[^.]+$/, '')} cutout`, cutout: true, folder: source.folder,
        width: source.width, height: source.height, duration: source.image ? source.duration : clip.out - clip.in,
        from: { path: source.path, start: source.image ? 0 : clip.in, length: source.image ? 0 : clip.out - clip.in },
      }
      // The project may have been edited while this ran.
      const next = addCutout(latest.current, clipId, asset)
      commit(latest.current, next.project)
      if (next.id) setSelected(new Set([next.id]))
      setStatus('Background removed. The original is still on the layer below.')
    } catch (e) {
      const message = (e as Error).message
      setStatus(message.includes('CANCELLED') ? 'Background removal stopped.' : `Background removal failed: ${message}`)
      throw e
    } finally {
      setCutting('')
    }
  }
  const magic = async (id?: string) => {
    if (cutting) return void (await ask('Stop removing the background?', 'Stop') && window.api.cancelCutout())
    const clip = clips.find((c) => (id ? c.id === id : selected.has(c.id)) && !c.graphic && assets.find((a) => a.id === c.assetId)?.kind === 'video')
    if (!clip) return setStatus('Magic selection: select a video or image clip first.')
    const ready = await window.api.cutoutReady()
    if (!ready && !await ask('Magic selection needs a small AI model (about 25 MB), downloaded once from Hugging Face. Your video stays on this PC. Download it now?', 'Download')) return
    const seconds = clip.out - clip.in
    if (assets.find((a) => a.id === clip.assetId)?.image !== true && seconds > 20
      && !await ask(`This clip is ${Math.round(seconds)} seconds long and removing its background can take a long time. Cut a shorter piece first, or continue?`)) return
    await removeBackground(clip.id, !ready).catch(() => {})
  }

  const editor: Editor = {
    removeBackground,
    template: async (id, props, at) => addTemplate(id, props, at),
    project: () => latest.current,
    apply: (next) => { setPlaying(false); commit(latest.current, next) },
    time: () => t,
    seek,
    undo: () => { if (history.past.length) latest.current = history.past.at(-1)!; undo() },
    importFiles: add,
    transcribe: transcribeOne,
    menus: () => menus,
    select: (ids) => pickClips(new Set(ids)),
    show: (tab) => {
      if (tab.library) openLibrary(tab.library)
      if (tab.inspector) openInspector(tab.inspector)
      if (tab.viewer === 'Viewer' || tab.viewer === 'Plugins') setView(tab.viewer)
    },
    rename: (next) => { if (next) { setName(next); renameProject(id, next) } },
    derive: async (assetId, job) => {
      const a = latest.current.assets.find((x) => x.id === assetId)
      if (!a || a.image || a.cutout) throw new Error('That needs an ordinary video or sound file.')
      const file = await window.api.derive({ ...job, file: a.path, video: a.kind === 'video' })
      return fileAsset(file, `${a.name} ${job.type === 'frame' ? 'freeze frame' : 'reversed'}`)
    },
  }
  const editorRef = useRef(editor)
  editorRef.current = editor
  const quickTool = async (tool: string, args: Record<string, unknown> = {}) => {
    setStatus('Working...')
    try {
      const r = await runSmart(editorRef.current, tool, args, true)
      const done = 'cuts' in r ? (r.secondsRemoved ? `Removed ${r.secondsRemoved} s. Ctrl+Z puts it back.` : 'Nothing to remove.') : tool === 'auto_reframe' ? `Now ${r.ratio}${r.followedFaces ? ', following faces' : ''}. Ctrl+Z puts it back.` : 'Voice cleaned up. Ctrl+Z puts it back.'
      setStatus(done)
      return done
    } catch (e) {
      const error = (e as Error).message.replace(/^.*?Error: /, '')
      setStatus(error)
      void ask(error, 'OK')
      return error
    }
  }
  useEffect(() => window.api.onMcpCall(async (id, name, args) => {
    try {
      window.api.mcpReply(id, true, await runTool(editorRef.current, name, args))
    } catch (e) {
      window.api.mcpReply(id, false, (e as Error).message)
    }
  }), [])
  useEffect(() => window.api.onMcpError((m) => setStatus(`MCP server: ${m}`)), [])

  useEffect(() => {
    try { save(id, project) } catch { setStatus('Could not autosave the project.') }
    window.api.unsaved(unsaved(id))
  }, [project])

  // Leaving the timeline, the project or the window offers to write the .recut file first.
  const leaving = useRef(false)
  const leave = (go: () => void) => {
    if (leaving.current) return
    leaving.current = true
    void askSave(id).then((ok) => {
      leaving.current = false
      if (!ok) return
      window.api.unsaved(false)
      go()
    })
  }
  const closing = useRef(leave)
  closing.current = leave
  useEffect(() => {
    const stop = window.api.onClosing(() => closing.current(() => void window.api.window('destroy')))
    return () => { stop(); window.api.unsaved(false) }
  }, [])
  const exit = () => leave(onExit)
  // An empty id is a deleted project, which has nothing left to save.
  const openOther = (other: string) => (other ? leave(() => onOpen(other)) : onOpen(''))
  const toFile = (saveAs = false) => void saveProject(id, saveAs).then((file) => { if (file) { window.api.unsaved(false); setStatus(`Saved: ${file}`) } }, fail)
  const openFile = () => void openRecut().then((other) => { if (other) openOther(other) }, fail)

  // Waits for a slider to stop moving before rendering the sound.
  useEffect(() => {
    const timer = setTimeout(() => {
      for (const c of heard(project).clips) {
        const made = audioKey(project, c)
        const a = made ? assets.find((x) => x.id === c.assetId) : undefined
        if (!made || !a || !a.hasAudio || asked.current.has(made.key)) continue
        asked.current.add(made.key)
        window.api.fxAudio(a.path, c.fx?.sound ?? '', made.stack).then((url) => setProxies((all) => ({ ...all, [made.key]: url })), (e: Error) => setStatus(e.message))
      }
    }, 500)
    return () => clearTimeout(timer)
  }, [clips, assets, project.tracks, project.audio])

  // What was downloaded from a link goes into the media.
  const madeIn = useRef((_: string) => {})
  madeIn.current = (file) => void add([file], false)
  useEffect(() => window.api.onMadeFile((file) => madeIn.current(file)), [])
  useEffect(() => void window.api.projectOpen(load(id).dir), [id])

  useEffect(() => window.api.onProgress((one) => { const [i, n] = exportPart.current; const p = (i + one) / n; setJob((j) => j && !j.out && !j.error ? { done: p } : j); setStatus(`Exporting ${Math.round(p * 100)}%`) }), [])

  useEffect(() => {
    for (const a of assets) {
      if (!a.hasAudio || asked.current.has(a.id)) continue
      asked.current.add(a.id)
      window.api.peaks(a.path, PEAKS).then((p) => setPeaks((all) => ({ ...all, [a.id]: p }))).catch(() => {})
    }
  }, [assets])

  // Smaller preview copies, made one at a time.
  useEffect(() => {
    localStorage.setItem('preview-quality', String(quality))
    if (quality === 1) return
    let stop = false
    void (async () => {
      for (const a of assets) {
        const key = `${a.id}:${quality}`
        if (a.kind !== 'video' || a.image || a.cutout || proxies[key] || stop) continue
        setStatus(`Preparing lighter preview of ${a.name}…`)
        try {
          const url = await window.api.proxy(a.path, quality)
          setProxies((all) => ({ ...all, [key]: url }))
          setStatus('')
        } catch (e) {
          setStatus((e as Error).message)
        }
      }
    })()
    return () => { stop = true }
  }, [assets, quality])

  useEffect(() => localStorage.setItem('layer-heights', JSON.stringify(heights)), [heights])

  // Frames for the timeline, one video at a time.
  useEffect(() => {
    void (async () => {
      for (const a of assets) {
        if (a.kind !== 'video' || stripped.current.has(a.id)) continue
        stripped.current.add(a.id)
        if (a.image) { setStrips((all) => ({ ...all, [a.id]: { url: a.thumb, count: 1, cols: 1, rows: 1 } })); continue }
        try {
          const made = await window.api.strip(a.path, a.duration)
          // A short name for the picture: a megabyte of data in every tile's style made zooming crawl.
          const bytes = Uint8Array.from(atob(made.url.slice(made.url.indexOf(',') + 1)), (ch) => ch.charCodeAt(0))
          const strip = { ...made, url: URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' })) }
          setStrips((all) => ({ ...all, [a.id]: strip }))
        } catch { /* the clip just shows without pictures */ }
      }
    })()
  }, [assets])

  useEffect(() => { if (t > duration) setT(duration) }, [duration])

  useEffect(() => {
    if (!playing) return
    let from = performance.now() - t * 1000
    // The editor redraws once per video frame, not once per screen refresh: the same picture for far less work.
    const rate = Math.max(30, project.fps || 30)
    let shown = -1
    let frame = requestAnimationFrame(function tick(now) {
      let next = Math.max(0, (now - from) / 1000)
      if (next >= duration) {
        if (!looped.current) { setT(duration); setPlaying(false); return }
        from = now
        next = 0
      }
      if (Math.floor(next * rate) !== shown) { shown = Math.floor(next * rate); setT(next) }
      frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [playing, duration])

  // The panel last pressed: Ctrl+A acts inside it, and it is outlined.
  useEffect(() => {
    const press = (e: PointerEvent) => {
      const at = e.target as Element
      const area = at.closest('.timeline') ? 'timeline' : at.closest('.assets') ? 'pool' : ''
      if (area) document.body.dataset.area = area
    }
    addEventListener('pointerdown', press, true)
    return () => removeEventListener('pointerdown', press, true)
  }, [])

  const toolNow = useRef(tool)
  toolNow.current = tool
  useEffect(() => {
    const hold = (e: PointerEvent) => {
      if (e.button !== 1) return
      e.preventDefault() // no auto-scroll circle
      const before = toolNow.current
      setTool('hand')
      // The release can be missed outside the window, so any sign the button is up ends it.
      const release = (u?: Event) => {
        const p = u as PointerEvent | undefined
        if (p?.type === 'pointerup' && p.button !== 1) return
        if (p?.type === 'pointermove' && p.buttons & 4) return
        for (const type of ['pointerup', 'pointermove', 'pointerdown', 'blur']) removeEventListener(type, release, type !== 'blur')
        setTool(before)
      }
      setTimeout(() => { for (const type of ['pointerup', 'pointermove', 'pointerdown', 'blur']) addEventListener(type, release, type !== 'blur') })
    }
    addEventListener('pointerdown', hold, true)
    return () => removeEventListener('pointerdown', hold, true)
  }, [])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (settings || sequence) return
      const mod = e.ctrlKey || e.metaKey
      const k = e.key.toLowerCase()
      const field = e.target as HTMLInputElement
      // A field keeps its own keys; an empty one has nothing to undo, so Ctrl+Z there undoes the project's last change.
      if (field.matches('input:not([type=range]), textarea, select, [contenteditable]') && !(mod && (k === 'z' || k === 'y') && (field.matches('select') || field.value === ''))) return
      const styled = styleKey(editorStyle(), k, mod, e.altKey)
      const extra: Record<string, () => void> = {
        'ctrl+n': newProject, 'ctrl+shift+n': () => void window.api.window('new'), 'ctrl+w': () => void window.api.window('close'), 'ctrl+s': () => toFile(), 'ctrl+shift+s': () => toFile(true), 'ctrl+o': openFile,
        'ctrl+m': exportVideo, 'ctrl+x': cutSelection, 'ctrl+c': copySelection, 'ctrl+v': () => pasteClips(), 'ctrl+shift+v': () => pasteClips(true),
        'ctrl+alt+v': () => pasteFx('effects'), 'ctrl+alt+shift+v': () => void pasteText(), 'ctrl+k': () => split(false), 'ctrl+shift+k': () => split(true),
        'ctrl+l': () => link(!paired), 'shift+e': enable, 'shift+f': findInPool, f: matchFrame, s: () => setMagnet(!magnet), '\\': fitTimeline,
        f11: fullScreen, 'shift+(': () => setSequence(true), 'shift+9': () => setSequence(true), 'alt+backspace': () => erase(true),
      }
      const combo = `${mod ? 'ctrl+' : ''}${e.altKey ? 'alt+' : ''}${e.shiftKey ? 'shift+' : ''}${k}`
      if (styled === 'cut') cutHere()
      else if (styled === 'trimStart') cutHere('right')
      else if (styled === 'trimEnd') cutHere('left')
      else if (styled) setTool(styled)
      else if (extra[combo]) extra[combo]()
      else if (k === ' ') toggle()
      else if (mod && k === 'z') e.shiftKey ? redo() : undo()
      else if (mod && k === 'y') redo()
      else if (mod && k === 'a') pickClips(new Set(clips.map((c) => c.id)))
      else if (mod && k === 'd') duplicate()
      else if (mod && k === 'i') void importFiles()
      else if (!mod && k === 'c') cutHere()
      else if (!mod && !e.altKey && toolForKey(k, e.shiftKey)) setTool(toolForKey(k, e.shiftKey)!)
      else if (k === 'delete' || k === 'backspace') erase(e.shiftKey)
      else if (k === 'escape') { setSelected(new Set()); setPicked(new Set()); setWord(null); setTool('select') }
      else if (k === 'home') seek(0)
      else if (k === 'end') seek(duration)
      else if (k === '=' || k === '+') setZoom((z) => clampZoom(z * 1.25))
      else if (k === '-') setZoom((z) => clampZoom(z / 1.25))
      else if (k === 'arrowleft') seek(t - (e.shiftKey ? 1 : 1 / (project.fps || 30)))
      else if (k === 'arrowright') seek(t + (e.shiftKey ? 1 : 1 / (project.fps || 30)))
      else return
      e.preventDefault()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  })

  const resize = (e: React.PointerEvent) => {
    const y0 = e.clientY
    let next = height
    drag(
      (m) => setHeight((next = Math.max(160, Math.min(innerHeight - 220, height + y0 - m.clientY)))),
      () => localStorage.setItem('timeline-height', String(next)),
    )
  }

  // A side panel is dragged by its edge; what it gains, the viewer gives up, down to 330 px.
  const resizePanel = (panel: string, set: (w: number) => void, key: string, sign: 1 | -1) => (e: React.PointerEvent) => {
    const x0 = e.clientX
    const wide = (name: string) => document.querySelector<HTMLElement>(name)!.offsetWidth
    const from = wide(panel)
    const room = from + wide('.app main') - 330
    let next = from
    drag(
      (m) => set((next = Math.max(220, Math.min(room, from + sign * (m.clientX - x0))))),
      () => localStorage.setItem(key, String(next)),
    )
  }
  const speed = chosen.find((c) => !c.graphic)?.speed ?? 1

  // Volume applies to the selected sound.
  const audioIds = new Set(tracks.filter((x) => x.kind === 'audio').map((x) => x.id))
  const sounds = new Set(chosen.filter((c) => audioIds.has(c.track)).map((c) => c.id))
  const volume = clips.find((c) => sounds.has(c.id))?.volume

  const fitTimeline = () => setZoom(clampZoom((document.querySelector('.scroller')!.clientWidth - LABEL - 30) / (duration || 60)))
  // Footage chosen on the home screen.
  useEffect(() => {
    const files = JSON.parse(sessionStorage.getItem('first-files') ?? '[]')
    sessionStorage.removeItem('first-files')
    if (files.length) void add(files)
  }, [])
  // Notes belong to the timeline they were put on.
  useEffect(() => setMarks([]), [project.active])
  const toText = (keys: Set<string>) => {
    const made = captionsToText(latest.current, keys)
    if (!made.ids.size) return
    commit(latest.current, made.project)
    setWord(null)
    pickClips(made.ids)
    setStatus(made.project.clips.length > 180 ? 'Converted. Export cannot yet handle more than about 200 clips.' : '')
  }
  // The stair button: picked captions become texts first, since steps must be on screen together.
  const measure = (g: Graphic) => textBox(g, ...frameSize(latest.current))
  const stairs = (count: number) => {
    const made = pickedWords.size ? captionsToText(latest.current, pickedWords) : { project: latest.current, ids: new Set<string>() }
    const next = staircase(made.project, new Set([...selected, ...made.ids]), count, measure)
    if (!next.ids.size) return setStatus('Staircase: select two or more texts or captions, or one with several words.')
    commit(latest.current, next.project)
    setWord(null)
    pickClips(next.ids)
  }
  const showPanel = (p: Panel, on = true) => {
    const next = on ? hidden.filter((x) => x !== p) : [...new Set([...hidden, p])]
    setHidden(next)
    localStorage.setItem('hidden-panels', JSON.stringify(next))
  }
  const openInspector = (name: string) => { showPanel('inspector'); setInspectorTab((x) => ({ name, n: x.n + 1 })) }
  const openLibrary = (name: string) => { showPanel('media'); setLibraryTab((x) => ({ name, n: x.n + 1 })) }
  const apply = (next: Project) => { if (next !== latest.current) { setPlaying(false); commit(latest.current, next) } }
  const fail = (e: unknown) => setStatus((e as Error).message.replace(/^.*Error: /, ''))

  const media = chosen.filter((c) => !c.graphic)
  const picture = chosen.find((c) => tracks.find((x) => x.id === c.track)?.kind === 'video')
  const paired = chosen.length > 1 && chosen.every((c) => c.link === chosen[0].link)
  const off_ = has && chosen.every((c) => c.disabled)
  const copySelection = () => { if (has) { clipboard.current = copy(latest.current, selected); setStatus(`Copied ${selected.size} clip(s).`) } }
  const cutSelection = () => { if (has) { copySelection(); erase(false) } }
  const pasteClips = (push = false) => {
    const made = paste(latest.current, clipboard.current, t, push)
    if (!made.ids.size) return setStatus('Nothing to paste. Copy a clip first.')
    apply(made.project)
    pickClips(made.ids)
  }
  const pasteText = () => navigator.clipboard.readText().then((text) => text.trim() && place({ type: 'text', text: text.trim(), size: 0.06, w: 0.6, h: 0.2 }), fail)
  const pasteFx = (what: 'effects' | 'color') => apply(pasteLook(latest.current, selected, clipboard.current, what))
  const patchMedia = (make: (fx: NonNullable<Clip['fx']>, c: Clip) => Clip['fx'], only = selected) =>
    apply({ ...latest.current, clips: latest.current.clips.map((c) => (only.has(c.id) && !c.graphic ? { ...c, fx: make(c.fx ?? {}, c) } : c)) })
  const resetEffects = () => apply(patchClips(latest.current, selected, { fx: undefined }))
  const enable = () => apply(patchClips(latest.current, selected, { disabled: off_ ? undefined : true }))
  const addZoom = () => picture && patchMedia((fx) => ({ ...fx, zoom: 'inout' }), new Set([picture.id]))
  const matchFrame = () => {
    const c = media[0] ?? clips.find((x) => !x.graphic && t >= x.start && t < end(x))
    if (!c) return setStatus('Put the playhead on a clip first.')
    setPeekAt(c.in + Math.max(0, Math.min(end(c), t) - c.start) * (c.speed ?? 1))
    pickAssets(new Set([c.assetId]))
  }
  const findInPool = () => {
    const c = media[0]
    if (!c) return setStatus('Select a clip first.')
    openLibrary('Media Pool')
    setFolder(assets.find((a) => a.id === c.assetId)?.folder ?? '')
    setPeekAt(undefined)
    pickAssets(new Set([c.assetId]))
  }
  const fileAsset = async (file: string, name: string) => ({ ...(await metadata((await window.api.probe([file]))[0] as Probed)), name })
  const freezeFrame = async () => {
    const c = clips.find((x) => !x.graphic && t > x.start && t < end(x) && tracks.find((v) => v.id === x.track)?.kind === 'video' && (!has || selected.has(x.id)))
    const a = c && assets.find((x) => x.id === c.assetId)
    if (!c || !a || a.image) return setStatus('Put the playhead inside a video clip to freeze its frame.')
    try {
      const file = await window.api.derive({ type: 'frame', file: a.path, start: c.in + (t - c.start) * (c.speed ?? 1) })
      const made = freeze(latest.current, c.id, t, await fileAsset(file, `${a.name} freeze frame`))
      apply(made.project)
      pickClips(new Set([made.id]))
    } catch (e) { fail(e) }
  }
  const reverse = async () => {
    if (media.some((c) => c.forward)) return apply(restoreForward(latest.current, selected))
    try {
      // Picture and sound of one take share a file, so they are reversed into one new file.
      for (const assetId of new Set(media.map((c) => c.assetId))) {
        const same = media.filter((c) => c.assetId === assetId)
        const a = assets.find((x) => x.id === assetId)!
        if (a.image || a.cutout) { setStatus('Images and cut-outs cannot be reversed.'); continue }
        setStatus(`Reversing ${a.name}…`)
        const file = await window.api.derive({ type: 'reverse', file: a.path, start: same[0].in, length: same[0].out - same[0].in, video: a.kind === 'video' })
        apply(reverseWith(latest.current, new Set(same.map((c) => c.id)), await fileAsset(file, `${a.name} reversed`)))
        setStatus('')
      }
    } catch (e) { fail(e) }
  }
  // Speed ramp: a retimed copy takes the clip's place, as reversing does, so the timeline stays simple.
  const rampSpeed = async (clipId: string, segments: [number, number][] | null) => {
    const clip = latest.current.clips.find((c) => c.id === clipId)
    if (!clip) return
    const same = latest.current.clips.filter((c) => c.assetId === clip.assetId && linked(latest.current.clips, clipId).includes(c.id))
    const ids = new Set([clipId, ...same.map((c) => c.id)])
    if (!segments) return apply(restoreForward(latest.current, ids))
    try {
      const a = latest.current.assets.find((x) => x.id === clip.assetId)!
      setStatus(`Ramping the speed of ${a.name}…`)
      const file = await window.api.derive({ type: 'ramp', file: a.path, start: clip.in, length: clip.out - clip.in, segments, video: a.kind === 'video' })
      const made = await fileAsset(file, `${a.name} speed ramp`)
      apply(rampWith(latest.current, ids, made, segments, clip.fx?.ui?.['speed.ripple'] !== false))
      setStatus('')
    } catch (e) { fail(e) }
  }
  // The chosen clips are rendered into one see-through video that sits in the media pool and remembers what it was made of.
  const nest = async () => {
    try {
      const part = nestOf(latest.current, selected)
      if (!part.clips.length) return
      const [w, h] = frameSize(latest.current)
      const plan = renderPlan({ ...latest.current, tracks: part.tracks, clips: part.clips, captionsOff: true, ratio: `${w}x${h}` })
      setStatus('Nesting…')
      const file = await window.api.nest(await exportPlan(plan))
      const count = latest.current.assets.filter((a) => a.nest).length + 1
      const made = { ...(await fileAsset(file, `Nest ${count}`)), alpha: true, nest: { tracks: part.tracks, clips: part.clips }, ...(!part.picture && { kind: 'audio' as const }) }
      const next = nestWith(latest.current, part, made)
      apply(next.project)
      setSelected(next.ids)
      setStatus(`Nested into "Nest ${count}". It is in the media pool.`)
    } catch (e) { fail(e) }
  }
  const openNest = (id: string) => {
    const opened = unnest(latest.current, id)
    if (!opened) return
    apply(opened.project)
    setSelected(opened.ids)
  }
  // Tracking and eye contact both start by pointing at something in the viewer.
  const [picker, setPicker] = useState<{ hint: string; done(x: number, y: number, w: number, h: number): void }>()
  useEffect(() => {
    if (!picker) return
    const leave = (e: KeyboardEvent) => e.key === 'Escape' && setPicker(undefined)
    addEventListener('keydown', leave)
    return () => removeEventListener('keydown', leave)
  }, [picker])
  // Where the picture of `clip` sits at `at`, the same sum the viewer uses.
  const spot = (clip: Clip, asset: Asset, at: number) => {
    const [W, H] = frameSize(latest.current)
    return placed({ ...clip, fx: active(fxAt(clip, at)) }, asset, W, H, latest.current.scaling === 'fill', at)
  }
  const track = async (clipId: string, box: [number, number, number, number], at: number, options: { scale: boolean; planar: boolean }) => {
    const p = latest.current
    const clip = p.clips.find((c) => c.id === clipId)!
    const [W, H] = frameSize(p)
    const lane = p.tracks.findIndex((x) => x.id === clip.track)
    // The first ordinary video below this layer at the marked moment.
    const found = p.tracks.slice(lane + 1).filter((x) => x.kind === 'video').map((x) => p.clips.find((c) => c.track === x.id && !c.graphic && c.start <= at && end(c) > at)).find(Boolean)
    const asset = found && p.assets.find((a) => a.id === found.assetId)
    if (!found || !asset || asset.image || asset.cutout) return setStatus('Put this layer above a video, with the playhead where both show.')
    const speed = found.speed ?? 1
    const here = spot(found, asset, at)
    const corners = [[box[0], box[1]], [box[0] + box[2], box[1] + box[3]]].map(([x, y]) => toPicture(here, x * W, y * H).map((v) => Math.max(0, Math.min(1, v))))
    const inside: [number, number, number, number] = [Math.min(corners[0][0], corners[1][0]), Math.min(corners[0][1], corners[1][1]), Math.abs(corners[1][0] - corners[0][0]), Math.abs(corners[1][1] - corners[0][1])]
    try {
      setStatus('Tracking…')
      const path = await window.api.trackObject({ file: asset.path, start: found.in, length: found.out - found.in, width: asset.width, height: asset.height, at: (at - found.start) * speed, box: inside, ...options })
      const [from, to] = [Math.max(clip.start, found.start), Math.min(end(clip), end(found))]
      const samples = path.map(([s, u, v, size, turn]) => {
        const when = found.start + (s - found.in) / speed
        const [x, y] = toFrame(spot(found, asset, when), u, v)
        return { when, x: x / W, y: y / H, size, turn }
      }).filter((m) => m.when >= from - 0.05 && m.when <= to + 0.05)
      if (!samples.length) return setStatus('The layer and the video do not overlap.')
      const zero = samples.reduce((a, b) => (Math.abs(b.when - at) < Math.abs(a.when - at) ? b : a))
      const base = fxAt(clip, at) ?? {}
      const rows: Partial<Record<Prop, number[][]>> = {
        x: samples.map((m) => [m.when, (base.x ?? 0.5) + m.x - zero.x]),
        y: samples.map((m) => [m.when, (base.y ?? 0.5) + m.y - zero.y]),
        ...(options.scale && { scale: samples.map((m) => [m.when, ((base.scale ?? 1) * m.size) / zero.size]) }),
        ...(options.planar && { rotation: samples.map((m) => [m.when, (base.rotation ?? 0) + m.turn - zero.turn]) }),
      }
      let next = clip
      for (const [prop, list] of Object.entries(rows) as [Prop, number[][]][]) {
        const keys: Key[] = thin(list, prop === 'rotation' ? 0.5 : 0.002).map(([when, v]) => ({ t: Math.round(sourceTime(clip, when) * 1000) / 1000, v: Math.round(v * 10000) / 10000 }))
        next = withKeys(next, prop, keys)
      }
      next = { ...next, fx: { ...next.fx, ui: { ...next.fx?.ui, 'track.done': true } } }
      apply({ ...latest.current, clips: latest.current.clips.map((c) => (c.id === clipId ? next : c)) })
      setStatus('Tracked. The keyframes are in the graph; drag any that drifted.')
    } catch (e) { fail(e) }
  }
  const eyeContact = async (clipId: string, marks: number[][], at: number, strength: number) => {
    const clip = latest.current.clips.find((c) => c.id === clipId)!
    const a = latest.current.assets.find((x) => x.id === clip.assetId)!
    try {
      setStatus('Turning the eyes to the camera…')
      const file = await window.api.eyeContact({ file: a.path, start: clip.in, length: clip.out - clip.in, width: a.width, height: a.height, at: (at - clip.start) * (clip.speed ?? 1), eyes: marks, fps: latest.current.fps || 30, strength })
      const made = await fileAsset(file, `${a.name} eye contact`)
      const same = latest.current.clips.filter((c) => c.assetId === clip.assetId && c.in === clip.in && c.out === clip.out && linked(latest.current.clips, clipId).includes(c.id))
      apply(retouchWith(latest.current, new Set([clipId, ...same.map((c) => c.id)]), made))
      setStatus('Eye contact applied.')
    } catch (e) { fail(e) }
  }
  const follow: Follow = {
    track: (clipId, options) => {
      const at = t
      setPlaying(false)
      setPicker({ hint: 'Drag a box round the thing to follow (Esc cancels)', done: (x, y, w, h) => {
        if (w < 0.01 || h < 0.01) return
        setPicker(undefined)
        void track(clipId, [x, y, w, h], at, options)
      } })
    },
    clear: (clipId) => apply({ ...latest.current, clips: latest.current.clips.map((c) => {
      if (c.id !== clipId) return c
      const rest = (['x', 'y', 'scale', 'rotation'] as const).reduce<Clip>((out, p) => withKeys(out, p, undefined), c)
      const { 'track.done': _, ...ui } = rest.fx?.ui ?? {}
      return { ...rest, fx: { ...rest.fx, ui } }
    }) }),
    eyes: (clipId, strength) => {
      const clip = latest.current.clips.find((c) => c.id === clipId)!
      const asset = latest.current.assets.find((a) => a.id === clip.assetId)!
      const at = Math.max(clip.start, Math.min(t, end(clip) - 0.05))
      const [W, H] = frameSize(latest.current)
      const marks: number[][] = []
      setPlaying(false)
      if (at !== t) seek(at)
      const ask = () => setPicker({ hint: `Click the middle of the ${marks.length ? 'other' : 'first'} eye (Esc cancels)`, done: (x, y, w, h) => {
        marks.push(toPicture(spot(clip, asset, at), (x + w / 2) * W, (y + h / 2) * H))
        if (marks.length < 2) return ask()
        setPicker(undefined)
        void eyeContact(clipId, marks, at, strength)
      } })
      ask()
    },
    restore: (clipId) => apply(restoreForward(latest.current, new Set([clipId, ...linked(latest.current.clips, clipId)]))),
  }
  const layerStep = (rows: number) => picture && apply({ ...latest.current, ...move(latest.current.clips, latest.current.tracks, new Set([picture.id]), 0, { video: rows, audio: 0 }) })

  // The bar over a selected clip in the viewer.
  const soundOf = () => (picture ? clips.find((c) => c.link === picture.link && c.id !== picture.id && !c.graphic) : undefined)
  const act = {
    enhanced: !!soundOf()?.fx?.audio?.['enhance.on'],
    aiEdit: () => { showPanel('ai'); setMarks((all) => [...all, { id: newId(), t }]); setTimeout(() => document.querySelector<HTMLTextAreaElement>('.chat textarea')?.focus(), 50) },
    crop: () => { if (picture && !picture.graphic) { setPlaying(false); setCropping(picture.id) } },
    enhance: () => { const sound = soundOf(); if (sound) patchMedia((fx) => ({ ...fx, audio: { ...fx.audio, 'enhance.on': !fx.audio?.['enhance.on'] } }), new Set([sound.id])); else setStatus('This clip has no sound of its own.') },
    reset: () => picture && apply({ ...latest.current, clips: latest.current.clips.map((c) => (c.id !== picture.id ? c : c.graphic ? { ...c, graphic: { ...c.graphic, x: 0.5, y: 0.5, rotation: 0, scale: 1 } } : setFx(c, { x: undefined, y: undefined, z: undefined, rx: undefined, ry: undefined, scale: undefined, stretch: undefined, rotation: undefined, crop: undefined }, t))) }),
    duplicate, remove: () => erase(false), up: () => layerStep(-1), down: () => layerStep(1), settings: () => openInspector('Video'),
  }

  const versions = (): { at: number; project: Project }[] => { try { return JSON.parse(localStorage.getItem(`versions-${id}`) ?? '[]') } catch { return [] } }
  const saveVersion = () => {
    try {
      localStorage.setItem(`versions-${id}`, JSON.stringify([{ at: Date.now(), project: latest.current }, ...versions()].slice(0, 5)))
      setStatus('Version saved. File > Restore version brings it back.')
    } catch { setStatus('Could not save the version: storage is full.') }
  }
  const newProject = () => void makeProject(`Project ${projects().length + 1}`, { ratio: '1920x1080', fps: 30, rate: 48000 })
    .then((made) => { if (made) openOther(made) }, () => setStatus('Could not create the project.'))
  const newTimeline = () => { edit((p) => addTimeline(p)); setSelected(new Set()); setT(0) }
  const newBin = () => {
    const bin = newId()
    edit((p) => ({ ...p, folders: [...p.folders, { id: bin, name: `Bin ${p.folders.length + 1}`, parent: folder || undefined }] }))
    openLibrary('Media Pool')
  }
  const resize_ = (size: number) => { setUiSize(size); localStorage.setItem('interface-size', String(size)) }
  useEffect(() => window.api.uiZoom(uiSize / 100), [uiSize])
  useEffect(() => { void window.api.window('displays').then(setDisplays) }, [])
  const fullScreen = () => void window.api.window('fullscreen')
  const workspace = (hide: Panel[], chat: number, height_: number) => {
    setHidden(hide); localStorage.setItem('hidden-panels', JSON.stringify(hide))
    setChatWidth(chat); setLibraryWidth(320); setHeight(height_); setTall(false)
  }
  const zoomBy = (k: number) => setZoom((z) => clampZoom(z * k))
  const split = (every: boolean) => editClips((c) => cutClips(c, t, every || !has ? null : selected))

  const menus: [string, Item[]][] = [
    ['File', [
      ['New Project', newProject, 'Ctrl+N'], ['Open Project (.recut)...', openFile, 'Ctrl+O'], ['New Window', () => void window.api.window('new'), 'Ctrl+Shift+N'],
      ['Open Recent Project', projects().filter((x) => x.id !== id).slice(0, 8).map((x): Item => [x.name, () => openOther(x.id)]), '', projects().length < 2],
      ['Back to Home', exit], ['Project Settings...', () => setSequence(true), 'Shift+9'], null,
      ['New Timeline...', newTimeline], ['New Bin...', newBin], ['Close Timeline', () => edit((p) => deleteTimeline(p, p.active)), '', project.timelines.length < 2], null,
      ['Save Project', () => toFile(), 'Ctrl+S'], ['Save Project As...', () => toFile(true), 'Ctrl+Shift+S'], ['Save Version', saveVersion],
      ['Restore Version', versions().map((v): Item => [new Date(v.at).toLocaleString(), () => { apply(v.project); pickClips(new Set()) }]), '', !versions().length], null,
      ['Import', [['Media...', () => void importFiles(), 'Ctrl+I'], ['Folder...', () => void window.api.pickFolder().then(add)]]],
      ['Export...', exportVideo, 'Ctrl+M', !duration || exporting], null,
      ['Preferences', [['Settings...', () => setSettings(true)], ['Keyboard Shortcuts', () => setShortcuts(true)]]], null,
      ['Close Window', () => void window.api.window('close'), 'Ctrl+W'], ['Exit', () => void window.api.window('exit')],
    ]],
    ['Edit', [
      ['Undo', undo, 'Ctrl+Z', !history.past.length], ['Redo', redo, 'Ctrl+Shift+Z', !history.future.length],
      ['Undo History...', history.past.slice(-10).map((_, i): Item => [`${i + 1} step${i ? 's' : ''} back`, () => setHistory((h) => ({ past: h.past.slice(0, -(i + 1)), now: h.past.at(-(i + 1))!, future: [...h.past.slice(h.past.length - i), h.now, ...h.future] }))]), '', !history.past.length], null,
      ['Cut', cutSelection, 'Ctrl+X', !has], ['Copy', copySelection, 'Ctrl+C', !has], ['Paste', () => pasteClips(), 'Ctrl+V'], ['Paste Insert', () => pasteClips(true), 'Ctrl+Shift+V'],
      ['Paste Effects', () => pasteFx('effects'), 'Alt+Ctrl+V', !has || !clipboard.current.length], ['Paste as Plain Text', () => void pasteText(), 'Alt+Ctrl+Shift+V'], null,
      ['Duplicate', duplicate, 'Ctrl+D', !has], ['Delete', () => erase(false), 'Del', !has && !word && !picked.size], ['Ripple Delete', () => erase(true), 'Alt+Backspace', !has], null,
      ['Select All', () => pickClips(new Set(clips.map((c) => c.id))), 'Ctrl+A'], ['Deselect All', () => pickClips(new Set()), 'Esc', !has],
    ]],
    ['Timeline', [
      ['Split', () => split(false), 'Ctrl+K'], ['Split All Tracks', () => split(true), 'Ctrl+Shift+K'], ['Enable / Disable Clip', enable, 'Shift+E', !has],
      ['Link / Unlink Clips', () => link(!paired), 'Ctrl+L', chosen.length < 2], ['Match Frame', matchFrame, 'F'], null,
      ['Playback', [['Play / Pause', toggle, 'Space'], ['Go to start', () => seek(0), 'Home'], ['Go to end', () => seek(duration), 'End'], ['Previous cut', () => jump(-1)], ['Next cut', () => jump(1)], ['Back one frame', () => seek(t - 1 / (project.fps || 30)), '←'], ['Forward one frame', () => seek(t + 1 / (project.fps || 30)), '→']]],
      ['Mark', [['Add note at playhead', () => setMarks((all) => [...all, { id: newId(), t }])], ['Clear notes', () => setMarks([]), '', !marks.length]]], null,
      ['Snapping', () => setMagnet(!magnet), 'S', false, magnet], ['Linked Selection', () => setLinkedSelection(!linkedSelection), '', false, linkedSelection], null,
      ['Zoom In', () => zoomBy(1.25), '='], ['Zoom Out', () => zoomBy(0.8), '-'], ['Zoom to Fit', fitTimeline, '\\'], null,
      ['Add Video Layer', () => addLayer('video')], ['Add Audio Layer', () => addLayer('audio')], ['Add Caption Layer', () => edit((p) => ({ ...p, captionRows: captionRows(p) + 1 }))],
    ]],
    ['Workspace', [
      ['Default', () => workspace([], 330, 300)], ['Color', () => { workspace(['ai', 'media'], 330, 260); setInspectorTab((x) => ({ name: 'Color', n: x.n + 1 })) }],
      ['Media Generation', () => workspace(['inspector'], 440, 260)], ['NLE', () => workspace(['ai'], 330, 360)], ['Portrait Preview', () => workspace(['media'], 330, 230)],
      ['Text Based Editing', () => { workspace(['inspector'], 330, 260); setLibraryTab((x) => ({ name: 'Transcript', n: x.n + 1 })) }], null,
      ['Reset Current Layout', () => { setHeights({}); workspace([], 330, 300) }], null,
      ['Show Panel', PANELS.map(([key, label]): Item => [label, () => showPanel(key, off(key)), '', false, !off(key)])], null,
      ['Primary Display', displays.map((d): Item => [d.name, () => void window.api.window('move', d.id)]), '', displays.length < 2],
      ['Dual Screen', [['Off', () => {}, '', false, true], ['Viewer on second screen (soon)', () => {}, '', true]]], null,
      ['Interface Size', [90, 100, 110, 125].map((size): Item => [`${size}%`, () => resize_(size), '', false, uiSize === size])],
      ['Toggle Full Screen', fullScreen, 'F11'],
    ]],
    ['Help', [['Keyboard Shortcuts', () => setShortcuts(true)], ['Connect an AI (MCP)...', () => setSettings(true)], ['About Recut', () => setStatus('Recut 0.1.0 · recut.pro')]]],
  ]

  // Right-click on a clip.
  const clipMenu: Item[] = [
    ['Link Clips', () => link(!paired), 'Ctrl+L', chosen.length < 2, paired],
    ['Nest', () => void nest(), '', !chosen.length],
    ['Un-nest', () => openNest(media.find((c) => assets.find((a) => a.id === c.assetId)?.nest)!.id), '', !media.some((c) => assets.find((a) => a.id === c.assetId)?.nest)], null,
    ['Cut', cutSelection, 'Ctrl+X'], ['Copy', copySelection, 'Ctrl+C'], null,
    ['Transcribe', () => { openLibrary('Transcript'); transcribe(assets.filter((a) => a.hasAudio && chosen.some((c) => c.assetId === a.id))) }, '', !assets.some((a) => a.hasAudio && chosen.some((c) => c.assetId === a.id))],
    ['Add zoom', () => void addZoom(), '', !picture || !!picture.graphic],
    ['Paste Effects', () => pasteFx('effects'), 'Ctrl+Alt+V', !clipboard.current.length], ['Paste Color', () => pasteFx('color'), '', !clipboard.current.length || !picture],
    ['Reset Effects', resetEffects, '', !chosen.some((c) => c.fx)], null,
    ['Enable/Disable Clip', enable, 'Shift+E', false, !off_],
    ['Clip Color', [...LABELS.map(([label, color]): Item => [label, () => change({ color }), '', false, chosen[0]?.color === color]), ['None', () => change({ color: undefined })]]],
    ['Scaling', ([['fit', 'Fit'], ['fill', 'Fill'], ['none', 'None']] as const).map(([fit, label]): Item => [label, () => patchMedia((fx) => ({ ...fx, fit })), '', false, (media[0]?.fx?.fit ?? project.scaling ?? 'fit') === fit]), '', !picture || !!picture.graphic],
    ['Insert Freeze Frame', () => void freezeFrame(), '', !picture || !!picture.graphic],
    [media.some((c) => c.forward) ? 'Restore original clip' : 'Reverse clip', () => void reverse(), '', !media.length],
    ['Speed', [0.25, 0.5, 1, 1.5, 2, 4].map((v): Item => [`${v}x`, () => editClips((c) => setSpeed(c, selected, v)), '', false, speed === v]), '', !media.length], null,
    ['Match Frame', matchFrame, 'F', !media.length], ['Find in Media Pool', findInPool, 'Shift+F', !media.length], null,
    ['More', [
      ['Duplicate', duplicate, 'Ctrl+D'], ['Delete and close gap', () => erase(true), 'Shift+Del'],
      [volume === 0 ? 'Unmute clip' : 'Mute clip', () => editClips((c) => c.map((x) => (sounds.has(x.id) ? { ...withKeys(x, 'volume', undefined), volume: volume === 0 ? 1 : 0 } : x))), '', !sounds.size],
      ['Rotate 90°', () => editClips((c) => c.map((x) => {
        if (!selected.has(x.id) || tracks.find((v) => v.id === x.track)?.kind !== 'video') return x
        const turn = (r = 0) => ((r + 270) % 360) - 180
        return x.graphic ? { ...x, graphic: { ...x.graphic, rotation: turn(x.graphic.rotation) } } : setFx(x, { rotation: turn(fxAt(x, t)?.rotation) }, t)
      })), '', !picture],
      ['Select everything linked', () => setSelected(new Set(chosen.flatMap((c) => linked(clips, c.id))))],
    ]],
    ['Delete', () => erase(false), 'Del'],
  ]

  const addLayer = (kind: 'video' | 'audio') => edit((p) => ({ ...p, tracks: withLayer(p.tracks, p.clips, kind) }))
  const [frameWidth, frameHeight] = frameSize(project)

  const item = (label: string, run: () => void, disabled = false) => (
    <button role="menuitem" disabled={disabled} onClick={() => { run(); closeMenu() }}>{label}</button>
  )
  // The Library tab puts ready-made titles and shapes at the playhead.
  const togglePanel = (key: Panel) => {
    const next = off(key) ? hidden.filter((p) => p !== key) : [...hidden, key]
    setHidden(next)
    localStorage.setItem('hidden-panels', JSON.stringify(next))
  }
  const place = (g: Partial<Graphic> & Pick<Graphic, 'type'>, at = t) => {
    const made = addGraphic(latest.current, { x: 0.5, y: 0.5, w: 0.3, h: 0.3, color: '#ffffff', size: 0.08, ...g }, at)
    commit(latest.current, made.project)
    pickClips(new Set([made.id]))
  }

  return (
    <div
      className={['app', ...(studio ? ['studio', theme] : [...hidden.map((p) => `no-${p}`), `page-${page}`])].join(' ')}
      style={studio ? { gridTemplateColumns: `${sideWidth}px minmax(260px, ${chatShare}fr) minmax(300px, ${1 - chatShare}fr)`, ['--side' as string]: `${sideWidth}px`, ['--share' as string]: chatShare } : { gridTemplateRows: `40px minmax(0, 1fr) ${off('timeline') ? '0px' : `min(${height}px, 100vh - 360px)`}`, // In a small window the side panels give way first, so the viewer stays usable.
        gridTemplateColumns: `${off('ai') ? '0px' : `minmax(200px, min(${chatWidth}px, 22vw))`} ${off('media') ? '0px' : `minmax(230px, min(${libraryWidth}px, 55vw))`} minmax(320px, 1fr) ${off('inspector') ? '0px' : `minmax(200px, ${inspectorWidth ? `min(${inspectorWidth}px, 26vw)` : 'min(300px, 17vw)'})`}` }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        // Let go on the media panel, files only join the pool.
        void add([...e.dataTransfer.files].map(window.api.pathOf), !(e.target as Element).closest('.library'))
      }}
    >
      {studio && <>
        <div className="winbar">Recut</div>
        <div className="studio-split side-split" role="separator" aria-label="Resize projects" onPointerDown={(e) => {
          e.preventDefault()
          const [x, from] = [e.clientX, sideWidth]
          let now = from
          drag((m) => setSideWidth((now = Math.max(160, Math.min(380, from + m.clientX - x)))), () => localStorage.setItem('studio-side', String(now)))
        }} />
        <div className="studio-split chat-split" role="separator" aria-label="Resize chat and video" onPointerDown={(e) => {
          e.preventDefault()
          // What the two share: the window less its edges, the projects column and the gaps.
          const [x, from, room] = [e.clientX, chatShare, innerWidth - sideWidth - 40]
          let now = from
          drag((m) => setChatShare((now = Math.max(0.25, Math.min(0.7, from + (m.clientX - x) / room)))), () => localStorage.setItem('studio-chat', String(now)))
        }} />
      </>}
      <StudioSide id={id} open={openOther} home={exit} use={(path) => {
        // On an empty timeline a file the project already has goes straight on it.
        const known = latest.current.assets.find((a) => a.path === path)
        if (known && !latest.current.clips.length) addToTimeline([known])
        else void add([path])
      }} renamed={(other, to) => { if (other === id) setName(to) }} files={assets} settings={() => setSettings(true)} theme={theme} setTheme={setTheme} fail={setStatus}
        library={() => { go('edit'); openLibrary('Library') }} />
      <MenuBar menus={menus} home={exit}>
        <span className="project">
          {naming
            ? <input autoFocus aria-label="Project name" defaultValue={name} size={Math.max(12, name.length)} onFocus={(e) => e.target.select()}
                onBlur={(e) => {
                  const next = e.target.value.trim()
                  if (next) { setName(next); renameProject(id, next) }
                  setNaming(false)
                }}
                onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = name; e.currentTarget.blur() } }} />
            : <button className="name" title="Click to rename the project" onClick={() => setNaming(true)}>{name}</button>}
          <button title="Project settings" aria-label="Project settings" onClick={() => setSequence(true)}><Gear /></button>
          <button title="New project" aria-label="New project" onClick={newProject}><Plus /></button>
        </span>
        <Modes mode={page} set={go} />
        <span className="actions">
          {off('ai') && <button title="Open the AI panel" onClick={() => togglePanel('ai')}><Sparkles /> AI</button>}
          <button title={theme === 'light' ? 'Dark' : 'Light'} aria-label="Light or dark" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>{theme === 'light' ? <Moon /> : <Sun />}</button>
          <button title="Undo (Ctrl+Z)" aria-label="Undo" onClick={undo} disabled={!history.past.length}><Undo2 /></button>
          <button title="Redo (Ctrl+Y)" aria-label="Redo" onClick={redo} disabled={!history.future.length}><Redo2 /></button>
          <button title="Show or hide panels" aria-label="Panels" aria-pressed={hidden.length > 0} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setPanels({ x: r.left - 120, y: r.bottom + 4 }) }}><PanelsTopLeft /></button>
          <button title="Settings" aria-label="Settings" onClick={() => setSettings(true)}><SlidersHorizontal /></button>
          <SmartTools run={quickTool} disabled={!duration || exporting} />
          <button className="export" onClick={exportVideo} disabled={!duration || exporting}><Download /> Export</button>
        </span>
      </MenuBar>
      {!off('ai') && <div className="splitter" role="separator" aria-label="Resize AI panel" style={{ gridArea: 'chat', right: -3 }} onPointerDown={resizePanel('.app > .chat', setChatWidth, 'chat-width', 1)} />}
      {!off('media') && <div className="splitter" role="separator" aria-label="Resize library" style={{ gridArea: 'lib', right: -3 }} onPointerDown={resizePanel('.app > .library', setLibraryWidth, 'library-width', 1)} />}
      {!off('inspector') && <div className="splitter" role="separator" aria-label="Resize Inspector" style={{ gridArea: 'insp', left: -3 }} onPointerDown={resizePanel('.app > .side', setInspectorWidth, 'inspector-width', -1)} />}
      <Library
        hearing={Object.entries(hearing).map(([id, done]) => ({ name: assets.find((a) => a.id === id)?.name ?? '', done }))}
        tab={libraryTab}
        project={project}
        used={new Set(clips.map((c) => c.assetId))}
        selected={picked}
        folder={folder}
        openFolder={(id) => { setFolder(id); setPicked(new Set()) }}
        select={pickAssets}
        edit={edit}
        importFiles={importFiles}
        addToTimeline={addToTimeline}
        addSubtitles={addSubtitles}
        removeAssets={removeAssets}
        transcribe={transcribe}
        apply={applyFx}
        sample={(assets.find((a) => a.id === clips.find((c) => selected.has(c.id) && !c.graphic)?.assetId && a.thumb) ?? assets.find((a) => a.thumb))?.thumb}
        addSound={addSound}
        addMedia={addMedia}
        addMotion={addMotion}
        captionLook={chosen.find((c) => c.graphic?.type === 'text')?.graphic!.look ?? project.captionLook}
        setCaptionLook={(look) => {
          // With text layers selected the style goes on them; otherwise on the captions.
          const texts = new Set(chosen.filter((c) => c.graphic?.type === 'text').map((c) => c.id))
          const words = chosenWords()
          if (!texts.size && !words.size) return setStatus('Select captions or text layers on the timeline first, then pick a style.')
          setStatus('')
          edit((p) => (texts.size
            ? unoverlap({ ...p, clips: p.clips.map((c) => (texts.has(c.id) ? { ...c, graphic: { ...c.graphic!, look, tuned: undefined } } : c)) }, texts, measure)
            : setCaptionLook(p, look, words)))
        }}
        importSrt={() => void window.api.pick().then((files) => add(files))}
        openTemplate={(id) => { setSelected(new Set()); setDraft(id); showPanel('inspector') }}
        t={t}
        seek={seek}
        // With texts selected, a text style restyles them instead of adding another.
        place={(g) => {
          const texts = clips.filter((c) => selected.has(c.id) && c.graphic?.type === 'text')
          if (g.type !== 'text' || !texts.length) return place(g)
          commit(latest.current, restyle(latest.current, selected, g))
          setStatus(`Style applied to ${texts.length} text layer${texts.length > 1 ? 's' : ''}.`)
        }}
      />
      <div className="stage">
        <header className="studio-head">
          <b title={name}>{name}</b><span>{frameWidth} × {frameHeight}</span><span className="spacer" />
          <Modes mode="studio" set={go} /><span className="spacer" />
          <SmartTools run={quickTool} disabled={!duration || exporting} />
          <button className="export" onClick={exportVideo} disabled={!duration || exporting}><Download /> Export</button>
        </header>
        {studio && job && <ExportCard job={job} close={() => setJob(null)} />}
        <nav className="view-tabs" role="tablist">{(['Viewer', 'Plugins'] as const).map((n) => <button key={n} role="tab" aria-selected={view === n} onClick={() => setView(n)}>{n}</button>)}</nav>
        {view === 'Plugins' && <Plugins />}
        <Preview picker={picker} dropTemplate={(id, x, y) => void addTemplate(id, {}, t, { x, y })} editTemplate={() => showPanel('inspector')} maskEdit={maskEdit} setMaskEdit={setMaskEdit} act={act} cropping={cropping} setCropping={setCropping} status={setStatus} stop={() => setPlaying(false)}
          project={project} t={t} playing={playing} toggle={toggle}
          loop={looping} setLoop={setLooping} seek={seek} full={!studio} ratio={(r) => edit((p) => ({ ...p, ratio: r }))} addMedia={importFiles} save={exportVideo} canSave={!!duration && !exporting}
          quality={quality} setQuality={setQuality} proxies={proxies}
          tool={tool} setTool={setTool} selected={selected} select={pickClips} apply={commit}
          preview={(now) => { setPlaying(false); setHistory((h) => ({ ...h, now })) }}
          annotating={annotating} marks={marks} markArea={markArea} pin={(x, y, w, h) => addMark({ t, x, y, w, h })} write={writeNote} unpin={(id) => setMarks((all) => all.filter((m) => m.id !== id))}
          jump={jump} words={pickedWords} word={word} selectWord={(w) => { setWord(w); if (w) setPicked(new Set()) }}
        />
        {studio && <StudioMarks t={t} duration={duration} fps={project.fps || 30} seek={seek} marks={marks} annotating={annotating} area={markArea}
          pick={(on, box) => { setAnnotating(on); setMarkArea(box); if (on) setPlaying(false) }}
          mark={(at, to) => addMark({ t: at, ...(to !== undefined && { to }) })} write={writeNote} remove={(mark) => setMarks((all) => all.filter((m) => m.id !== mark))} />}
        {studio && <StudioTimeline project={project} t={t} playing={playing} duration={duration} peaks={peaks} strips={strips} marks={marks} seek={seek}
          mark={(at, to) => addMark({ t: at, ...(to !== undefined && { to }) })} open={() => setStudio(false)} />}
        <StudioScrub
          timelines={project.timelines} active={project.active}
          add={() => { edit((p) => ({ ...addTimeline(p), ratio: 'auto' })); setSelected(new Set()); setPicked(new Set()); setT(0) }}
          // Looking at another timeline is not a change, so it is no undo step.
          show={(id) => { setPlaying(false); const now = openTimeline(latest.current, id); latest.current = now; setHistory((h) => ({ ...h, now })); setSelected(new Set()); setPicked(new Set()); setT(0) }}
          remove={(id) => { edit((p) => deleteTimeline(p, id)); setSelected(new Set()) }} />
        {peek && (
          <div className="peek">
            <header><span>{peek.name}</span><button aria-label="Close preview" title="Back to the timeline" onClick={() => setPicked(new Set())}><X /></button></header>
            {peek.image ? <img src={peek.url} alt={peek.name} /> : <SourceViewer key={`${peek.id}:${peekAt}`} asset={peek} startAt={peekAt} />}
          </div>
        )}
      </div>
      {!studio && page === 'storyboard' && <Storyboard project={project} show={(at) => { go('edit'); seek(at) }} />}
      <div className="side">
        <aside className="props" aria-label="Inspector">
          <h3>Inspector</h3>
          {draft ? <TemplateDraft key={draft} id={draft} add={(props) => addTemplate(draft, props)} close={() => setDraft('')} /> : has || word || pickedWords.size ? <Properties busy={busy} tab={inspectorTab} crop={act.crop} maskEdit={maskEdit} setMaskEdit={setMaskEdit} project={project} selected={selected} word={word} pickedWords={pickedWords} tweak={tweak} autoCutout={(clipId) => { setSelected(new Set([clipId])); void magic(clipId) }} t={t} seek={seek} ramp={(clipId, segments) => void rampSpeed(clipId, segments)} follow={follow} /> : <p>Select a clip, text, shape or caption to change it here.</p>}
        </aside>
      </div>

      <section className="timeline">
        <div className="resize" role="separator" aria-label="Resize timeline" onPointerDown={resize} />
        <nav className="tabs">
          {project.timelines.map((s) => (
            <span key={s.id} className={s.id === project.active ? 'tab on' : 'tab'}>
              {renaming === s.id ? (
                <input autoFocus aria-label="Timeline name" defaultValue={s.name} onFocus={(e) => e.target.select()}
                  onBlur={(e) => {
                    const name = e.target.value.trim()
                    if (name && name !== s.name) edit((p) => ({ ...p, timelines: p.timelines.map((x) => (x.id === s.id ? { ...x, name } : x)) }))
                    setRenaming('')
                  }}
                  onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = s.name; e.currentTarget.blur() } }} />
              ) : (
                <button title="Double-click to rename" onDoubleClick={() => setRenaming(s.id)}
                  onClick={() => { edit((p) => openTimeline(p, s.id)); setSelected(new Set()); setT(0) }}>{s.name}</button>
              )}
              {project.timelines.length > 1 && (
                <button title={`Delete ${s.name} (Ctrl+Z undoes)`} onClick={() => { edit((p) => deleteTimeline(p, s.id)); setSelected(new Set()) }}><X /></button>
              )}
            </span>
          ))}
          <button title="New timeline" onClick={() => { edit((p) => addTimeline(p)); setSelected(new Set()); setT(0) }}><Plus /></button>
        </nav>
        <div className="toolbar">
          <div>
            <Tools tool={tool} setTool={setTool} all={moreTools} />
            <i className="sep" />
            <button title="Cut at playhead (C)" aria-label="Cut" onClick={() => cutHere()}><Scissors /></button>
            <button title="Snap to edges (S)" aria-label="Snapping" aria-pressed={magnet} onClick={() => setMagnet(!magnet)}><Magnet /></button>
            <button title={moreTools ? 'Fewer tools' : 'More tools'} aria-label="More tools" aria-expanded={moreTools} onClick={() => setMoreTools(!moreTools)}><ChevronRight style={{ rotate: moreTools ? '180deg' : undefined }} /></button>
            {moreTools && <>
            <button title="Show sound waveforms" aria-label="Waveforms" aria-pressed={waves} onClick={() => setWaves(!waves)}><AudioLines /></button>
            <button title="Linked selection: picture and sound are picked together" aria-label="Linked selection" aria-pressed={linkedSelection} onClick={() => setLinkedSelection(!linkedSelection)}><Link2 /></button>
            <i className="sep" />
            <Record done={recorded} status={setStatus} starting={() => { recordAt.current = t; setPlaying(false) }} />
            <button title="Speed of the selected clip" aria-label="Speed" disabled={!media.length} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setPopup({ x: r.left, y: r.bottom + 4, items: [0.25, 0.5, 1, 1.5, 2, 4].map((v): Item => [`${v}x`, () => editClips((c) => setSpeed(c, selected, v)), '', false, speed === v]) }) }}><Gauge /></button>
            <LayerButtons solid={(color) => place({ type: 'rect', w: 1, h: 1, color })} adjustment={() => place(ADJUSTMENT)} />
            <button title="Staircase: set the selected texts or captions out as steps" aria-label="Staircase" disabled={!pickedWords.size && !chosen.some((c) => c.graphic?.type === 'text')} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setPopup({ x: r.left, y: r.bottom + 4, items: [2, 3, 4, 5, 6].map((n): Item => [`${n} steps`, () => stairs(n)]) }) }}><Stairs /></button>
            <button title={cutting ? 'Removing background. Click to stop' : 'Magic selection: separate the people from the background of the selected clip'} aria-label="Magic selection" aria-pressed={!!cutting} onClick={() => void magic()}><WandSparkles /></button>
            </>}
          </div>
          <div className="clock">
            <output>{timecode(t, project.fps || 30)}</output>
          </div>
          <div>
            <span className="zoom-bar">
              <button title="Zoom out (-)" aria-label="Zoom out timeline" onClick={() => zoomBy(0.8)}><ZoomOut /></button>
              <input type="range" aria-label="Timeline zoom" min={0} max={1} step={0.005} value={Math.log(zoom / clampZoom(0)) / Math.log(clampZoom(1e9) / clampZoom(0))}
                onChange={(e) => setZoom(clampZoom(clampZoom(0) * (clampZoom(1e9) / clampZoom(0)) ** +e.target.value))} />
              <button title="Zoom in (=)" aria-label="Zoom in timeline" onClick={() => zoomBy(1.25)}><ZoomIn /></button>
              <button title="Fit the whole timeline" aria-label="Fit timeline" onClick={fitTimeline}><Scan /></button>
            </span>
            <button title="Show captions" aria-label="Captions" aria-pressed={!project.captionsOff} onClick={() => apply({ ...latest.current, captionsOff: !latest.current.captionsOff })}><Captions /></button>
            <button title="Make the timeline taller" aria-label="Expand timeline" aria-pressed={tall} onClick={() => { setTall(!tall); setHeight(tall ? stored('timeline-height', 300) : Math.round(innerHeight * 0.62)) }}><Maximize2 /></button>
          </div>
        </div>
        <TimelineView
          project={project} t={t} zoom={zoom} peaks={peaks} playing={playing} magnet={magnet} heights={heights} setHeights={setHeights}
          tool={tool} strips={strips} word={word} selectWord={(w) => { setWord(w); if (w) setPicked(new Set()) }}
          hearing={heardOn} busy={busy} dropStock={dropStock} linkedSelection={linkedSelection} waves={waves}
          openClip={(clip, tab) => { pickClips(new Set([clip])); openInspector(tab) }}
          selected={selected} select={pickClips} setZoom={setZoom} seek={seek}
          preview={(now) => { setPlaying(false); setHistory((h) => ({ ...h, now })) }}
          commit={commit}
          menu={(x, y) => setMenu({ x, y })}
          onPicked={setPickedWords} toText={toText} marks={marks} annotating={annotating} mark={(at) => setMarks((all) => [...all, { id: newId(), t: at }])}
        />
      </section>

      <Meter project={project} t={t} playing={playing} peaks={peaks} />
      <Chat
        project={id}
        timeline={project.active}
        status={status}
        media={assets}
        importFolder={() => void window.api.pickFolder().then(add)}
        annotating={annotating}
        setAnnotating={setAnnotating}
        marks={marks.map((m) => ({ ...m, clip: clips.find((c) => m.t >= c.start && m.t < end(c))?.assetId }))
          .map((m) => ({ id: m.id, short: `${clockTenths(m.t)}${m.to === undefined ? '' : ` – ${clockTenths(m.to)}`}`, label: `${timecode(m.t, project.fps || 30)}${m.to === undefined ? '' : ` to ${timecode(m.to, project.fps || 30)}`}${m.x === undefined ? '' : m.w ? ` the area from ${Math.round(m.x * 100)}% to ${Math.round((m.x + m.w) * 100)}% across, ${Math.round(m.y! * 100)}% to ${Math.round((m.y! + m.h!) * 100)}% down` : ` at ${Math.round(m.x * 100)}% across, ${Math.round(m.y! * 100)}% down`}${m.clip ? ` · ${assets.find((x) => x.id === m.clip)?.name}` : ''}`, t: m.t, note: m.note }))}
        write={writeNote}
        footage={clips.flatMap((c) => { const a = !c.graphic && assets.find((x) => x.id === c.assetId); return a && a.kind === 'video' ? [{ name: a.name, path: a.path, in: c.in, out: c.out, start: c.start }] : [] })}
        removeMark={(mark) => setMarks((all) => (mark ? all.filter((m) => m.id !== mark) : []))}
        importMedia={() => void importFiles()}
        importPaths={(files) => void add(files)}
        projectList={<ProjectList id={id} open={openOther} />}
        close={studio ? undefined : () => togglePanel('ai')}
        solo={studio}
        watch={() => { seek(0); setPlaying(true) }}
        job={studio ? job : null}
        closeJob={() => setJob(null)}
      />

      {exportAsk && <ExportDialog width={frameWidth} height={frameHeight} fps={project.fps ?? 0} seconds={duration} captions={captions(project, true).length} close={() => setExportAsk(false)} start={(s) => void runExport(s)} />}
      {job && !studio && <ExportProgress job={job} close={() => setJob(null)} />}
      {menu && has && (
        <Menu x={menu.x} y={menu.y} onClose={closeMenu}><Items items={clipMenu} close={closeMenu} /></Menu>
      )}
      {popup && <Menu x={popup.x} y={popup.y} onClose={closePopup}><Items items={popup.items} close={closePopup} /></Menu>}
      {settings && <Settings onClose={() => setSettings(false)} />}
      <Make />
      {asking && <TranscribeAsk format={project.captionFormat} openSettings={() => { setAsking(null); setSettings(true) }} files={asking.map((a) => a.name)} start={(options) => void transcribeAll(asking, options)} onClose={() => setAsking(null)} />}
      {panels && (
        <Menu x={panels.x} y={panels.y} onClose={() => setPanels(null)}>
          {PANELS.map(([key, label]) => (
            <button key={key} role="menuitemcheckbox" aria-checked={!off(key)} onClick={() => togglePanel(key)}>{off(key) ? '  ' : '✓'} {label}</button>
          ))}
        </Menu>
      )}
      {sequence && (
        <ProjectSettings name={name} project={project} onClose={() => setSequence(false)}
          onSave={({ everywhere, ...change }) => { edit((p) => ({ ...p, ...change, ...(everywhere && { timelines: p.timelines.map((x) => ({ ...x, ratio: change.ratio, fps: change.fps })) }) })); setSequence(false) }} />
      )}
      {shortcuts && (
        <Menu x={innerWidth / 2 - 130} y={80} onClose={() => setShortcuts(false)}>
          {['Space: play / pause', 'C or Ctrl+K: cut at playhead', 'Ctrl+wheel: move along the timeline', 'V A B N R X Y U P G E O H Z T: tools', 'Alt + wheel: zoom timeline or resize layer', 'Wheel: scroll layers; over ruler or player: zoom', 'Middle-drag: hand', '← →: one frame (Shift: one second)', 'Del: delete, Shift+Del: close gap'].map((line) => <span key={line} className="hint">{line}</span>)}
        </Menu>
      )}
    </div>
  )
}
