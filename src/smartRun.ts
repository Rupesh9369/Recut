// Runs a one-click edit on the open project. Buttons and the AI's tools both come through here.
import { cleanVoice, cutRanges, fillerRanges, RATIOS, reframe, shortTimeline, silentRanges, speechClips, toTrack, type Span, type Track } from './smart.ts'
import { ask } from './ask'
import type { Editor } from './mcp'
import { frameSize, spoken, type Project } from './project'

export const SMART = ['remove_silences', 'remove_fillers', 'cut_ranges', 'auto_reframe', 'clean_voice', 'make_short', 'timeline_words']

const range = (v: unknown, or: number, low: number, high: number) => (Number.isFinite(Number(v)) && v !== undefined ? Math.max(low, Math.min(high, Number(v))) : or)
const spans = (v: unknown): Span[] => {
  if (!Array.isArray(v) || !v.length || v.length > 500 || !v.every((r) => Array.isArray(r) && r.length === 2 && r.every(Number.isFinite) && r[1] > r[0])) throw new Error('ranges must be a list of [start, end] seconds')
  return v as Span[]
}

export async function silences(p: Project, noise = -32, least = 0.5): Promise<Map<string, Span[]>> {
  const found = new Map<string, Span[]>()
  for (const c of speechClips(p)) {
    const a = p.assets.find((x) => x.id === c.assetId)
    if (a && !found.has(a.id)) found.set(a.id, await window.api.silences(a.path, noise, least))
  }
  return found
}

// Where the faces are. The small model is fetched once; `consent` asks the user before that, a tool cannot.
export async function faces(p: Project, consent: boolean): Promise<Map<string, Track>> {
  const found = new Map<string, Track>()
  const jobs = toTrack(p)
  if (!jobs.length) return found
  const ready = await window.api.cutoutReady()
  if (!ready) {
    if (!consent) throw new Error('Face tracking needs its model first: the user can download it with Tools > Auto reframe.')
    if (!await ask('Following faces needs a small AI model (about 25 MB), downloaded once from Hugging Face. Your video stays on this computer. Download it now?', 'Download')) return found
  }
  for (const job of jobs) found.set(job.assetId, await window.api.trackFaces(job, !ready))
  return found
}

const cutAndApply = (editor: Editor, p: Project, ranges: Span[]) => {
  const { project, removed } = cutRanges(p, ranges)
  if (removed) editor.apply(project)
  return { cuts: ranges.length, secondsRemoved: removed }
}

export async function runSmart(editor: Editor, name: string, args: Record<string, any>, consent = false): Promise<Record<string, unknown>> {
  switch (name) {
    case 'remove_silences': {
      const p = editor.project()
      if (!speechClips(p).length) throw new Error('There is no sound on this timeline.')
      const quiet = await silences(p, range(args.noiseDb, -32, -60, -15), range(args.minSeconds, 0.5, 0.2, 5))
      // Looked at again: the timeline may have changed while the sound was being read.
      return cutAndApply(editor, editor.project(), silentRanges(editor.project(), quiet))
    }
    case 'remove_fillers': {
      const p = editor.project()
      if (!Object.keys(p.words).length) throw new Error('Transcribe the video first, so the words are known.')
      return cutAndApply(editor, p, fillerRanges(p))
    }
    case 'cut_ranges':
      return cutAndApply(editor, editor.project(), spans(args.ranges))
    case 'auto_reframe': {
      const ratio = String(args.ratio ?? '9:16')
      if (!RATIOS.includes(ratio)) throw new Error('ratio must be 9:16, 1:1 or 16:9')
      const found = await faces(editor.project(), consent)
      editor.apply(reframe(editor.project(), ratio, found))
      return { ratio, followedFaces: [...found.values()].some((t) => t.some((s) => s[1] !== null)) }
    }
    case 'clean_voice':
      editor.apply(cleanVoice(editor.project()))
      return { ok: true }
    case 'timeline_words': {
      let missing = ''
      for (const id of new Set(speechClips(editor.project()).map((c) => c.assetId))) {
        if (!editor.project().words[id]?.length) await editor.transcribe(id).catch((e: Error) => { missing = e.message })
      }
      const words = spoken(editor.project()).map((w) => [Math.round(w.start * 100) / 100, Math.round(w.end * 100) / 100, w.text])
      if (!words.length) throw new Error(missing || 'No speech was found on this timeline.')
      const [width, height] = frameSize(editor.project())
      return { width, height, words }
    }
    case 'make_short': {
      const ranges = spans(args.ranges)
      // The hook score goes in front of the name, so the shorts can be compared at a glance.
      const hook = Math.round(range(args.hook, -1, 0, 100))
      const title = `${hook < 0 ? '' : `${hook} · `}${String(args.name || 'Short').slice(0, 60)}`
      let a = editor.project().assets.find((x) => x.id === args.assetId || x.path === args.file)
      if (!a) {
        if (typeof args.file !== 'string') throw new Error('Give the video as assetId or a full file path.')
        await editor.importFiles([args.file])
        a = editor.project().assets.find((x) => x.path === args.file)
        if (!a) throw new Error('That video could not be read.')
      }
      let missing = ''
      if (!editor.project().words[a.id]?.length) await editor.transcribe(a.id).catch((e: Error) => { missing = e.message })
      editor.apply(shortTimeline(editor.project(), a.id, ranges, title, String(args.look ?? '')))
      const found = await faces(editor.project(), consent).catch(() => new Map<string, Track>())
      editor.apply(reframe(editor.project(), '9:16', found))
      editor.apply(cleanVoice(editor.project()))
      return { timeline: title, seconds: Math.round(ranges.reduce((n, [x, y]) => n + y - x, 0)), ...(missing && { noCaptions: missing }), ...(!found.size && { framing: 'centred: face tracking is not set up yet' }) }
    }
  }
  throw new Error(`Unknown tool ${name}`)
}
