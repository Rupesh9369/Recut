import { ask } from './ask'
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { Clapperboard, ArrowUp, Mic, Captions, Check, FolderOpen, LoaderCircle, ChevronDown, ChevronRight, Film, Gauge, Image, Music, Palette, Plus, Scissors, Sparkles, SquareDashedMousePointer, Square, Type, X, Images } from 'lucide-react'
import Packs, { at as packUrl, type Pack } from './Packs'
import { AGENT_NAMES, AddMenu, AgentMenu, LOGOS, MAKES, ModeMenu, Popup, useAgents, useClose } from './AgentBar'
import Menu from './Menu'
import type { PosterLook } from './posterDraw'

const STEPS = [
  [Scissors, 'Clean up this cut', 'Cut out the long pauses and filler words from this timeline.'],
  [Captions, 'Add captions', 'Transcribe the speech and show captions.'],
  [Type, 'Add title card & graphics', 'Add a title text at the start of the video, with a matching shape behind it.'],
  [Palette, 'Color grade & level audio', 'Give the video clips a clean color grade and make the volume of all the sound clips even.'],
  [Film, 'Make a reel', 'Turn this timeline into a 9:16 reel: keep the subject in frame and add captions.'],
  [Music, 'Cut to the beat', 'Cut the video clips on the beat of the music.'],
  [Gauge, 'Tighten the pace', 'Speed up the slow parts so the video moves faster.'],
  [Sparkles, 'Add transitions', 'Add a suitable transition between the clips.'],
] as const

import { ExportCard, FileCard, Reply, Steps, WatchCut, type Job, type Sent } from './ChatParts'
// What each tool call means to someone waiting.
const DOING: Record<string, string> = { bash: 'Running a script', read: 'Looking at files', write: 'Writing a script', edit: 'Writing a script', run_commands: 'Running a script', webfetch: 'Reading a web page', ffmpeg: 'Rendering with FFmpeg', Bash: 'Running a script', Read: 'Looking at files', Glob: 'Looking at files', Grep: 'Looking at files', Write: 'Writing a script', Edit: 'Writing a script', WebSearch: 'Searching the web', WebFetch: 'Reading a web page', Task: 'Working on a part of it', Agent: 'Working on a part of it', 'transcribe file': 'Listening to the speech', deliver: 'Adding it to your timeline', 'save style': 'Saving the style', 'saving frames': 'Saving every frame of the reference', 'download stock': 'Getting stock media', 'search stock': 'Looking for stock media' }
type Line = { who: 'me' | 'ai' | 'tool' | 'error' | 'plan' | 'cut'; text: string; part?: number; by?: string; files?: Sent[]; tag?: string; picks?: string[]; steps?: string[]; current?: number }
// A chat belongs to the timelines it worked on; `origin` is the footage it was given, so it can be edited again.
type Past = { title: string; lines: Line[]; session: string; project?: string; timelines?: string[]; origin?: Sent[]; style?: Style | null }
const past = (): Past[] => { try { return JSON.parse(localStorage.getItem('chats') ?? '[]') } catch { return [] } }
type Kind = 'mode' | 'agent' | 'add' | 'captions' | 'styles'
import StyleMenu, { type Style } from './StyleMenu'
import CaptionMenu from './CaptionMenu'
import StyleView from './StyleView'
import type { Mark } from './TimelineView'
type Props = {
  project: string
  timeline: string // the one that is open
  status: string
  media: Sent[]
  importMedia(): void
  importPaths(files: string[]): void
  importFolder(): void
  annotating: boolean
  setAnnotating(on: boolean): void
  marks: (Mark & { label: string; short: string })[]
  write(id: string, note: string): void // what the user says about a marked spot
  footage: { name: string; path: string; in: number; out: number; start: number }[] // what is on the open timeline
  removeMark(id?: string): void
  projectList: ReactNode
  close?(): void // closes the AI panel, where the editor can do without it
  solo: boolean // the studio screen: the AI edits the files itself
  watch(): void // plays the cut from its start
  job: Job | null // an export, shown here in the studio
  closeJob(): void
}

export default function Chat({ project, timeline, status, media, importMedia, importPaths, importFolder, annotating, setAnnotating, marks, removeMark, write, footage, projectList, close, solo, watch, job, closeJob }: Props) {
  const [text, setText] = useState(() => sessionStorage.getItem('first-prompt') ?? '') // typed on the home screen
  const [lines, setLines] = useState<Line[]>([])
  const [busy, setBusy] = useState(false)
  const { agents, ai, set: setAi, refresh } = useAgents()
  // A quick tool that needs the AI writes its request here, to be read and sent.
  useEffect(() => {
    const fill = (e: Event) => setText((e as CustomEvent<string>).detail)
    addEventListener('recut:prompt', fill)
    return () => removeEventListener('recut:prompt', fill)
  }, [])
  const [captionStyle, setCaptionStyle] = useState<PosterLook | null>(null)
  const [style, setStyle] = useState<Style | null>(null) // edit in this learned style
  const [cover, setCover] = useState('')
  useEffect(() => {
    let left = false
    setCover('')
    if (style) void window.api.styles().then((all) => { if (!left) setCover(all.find((s) => s.id === style.id)?.cover ?? '') })
    return () => { left = true }
  }, [style?.id])
  const [learn, setLearn] = useState(false) // the next request teaches a new style
  const [viewing, setViewing] = useState<string | null>(null) // the styles are opened up, at this one
  const [listing, setListing] = useState(false) // the projects are shown in place of the chat
  const [popup, setPopup] = useState<{ kind: Kind; from: DOMRect } | null>(null)
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  const session = useRef('')
  const delivered = useRef(false)
  // Voice typing: recorded here, turned into text on this PC.
  const [voice, setVoice] = useState<'' | 'on' | 'busy'>('')
  const [said, setSaid] = useState('') // what voice typing is waiting on or could not do
  const recorder = useRef<MediaRecorder | null>(null)
  useEffect(() => () => recorder.current?.stream.getTracks().forEach((t) => t.stop()), [])
  const speak = async () => {
    if (voice === 'on') return recorder.current?.stop()
    setSaid('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const made = (recorder.current = new MediaRecorder(stream))
      const parts: Blob[] = []
      made.ondataavailable = (e) => parts.push(e.data)
      made.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop())
        setVoice('busy')
        setSaid('Writing what you said…')
        const bytes = await new Blob(parts).arrayBuffer()
        try {
          let heard: string
          try {
            heard = await window.api.dictate(bytes)
          } catch (e) {
            if (!(e as Error).message.includes('NO_MODEL')) throw e
            if (!await ask('Voice typing needs the "small" speech model (about 250 MB), downloaded once. Your voice stays on this PC. Download it now?', 'Download')) return setSaid('')
            setSaid('Downloading the speech model…')
            await window.api.downloadModel('small')
            heard = await window.api.dictate(bytes)
          }
          setText((v) => [v.trimEnd(), heard].filter(Boolean).join(' '))
          setSaid(heard ? '' : 'Nothing was heard.')
          input.current?.focus()
        } catch (e) {
          setSaid(`Voice typing failed: ${(e as Error).message.replace(/^.*Error: /, '')}`)
        } finally {
          setVoice('')
        }
      }
      made.start()
      setVoice('on')
    } catch (e) {
      setSaid(`No microphone: ${(e as Error).message}`)
    }
  }
  // A file added while in the studio waits in the box as part of the next request.
  const [attached, setAttached] = useState<string[]>([])
  const seen = useRef(new Set(media.map((m) => m.path)))
  const [chats, setChats] = useState(past)
  const [current, setCurrent] = useState(-1) // which saved chat is open, -1 for a new one
  const [more, setMore] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const closePopup = useClose(setPopup)
  const closeAt = useClose(setAt)

  const agent = agents.find((a) => a.id === ai.agent)
  useEffect(() => sessionStorage.removeItem('first-prompt'), [])
  useEffect(() => {
    const fresh = media.filter((m) => !seen.current.has(m.path)).map((m) => m.path)
    seen.current = new Set(media.map((m) => m.path))
    if (solo && !busy && fresh.length) setAttached((a) => [...a, ...fresh])
  }, [media])
  const waiting = media.filter((m) => attached.includes(m.path))
  const model = agent?.models.find((m) => m.id === ai.model)
  const push = (line: Line) => setLines((all) => [...all, line])
  // Another agent knows nothing of this conversation, so it starts afresh.
  const set: typeof setAi = (change) => {
    if (change.agent && change.agent !== ai.agent) session.current = ''
    setAi(change)
  }
  const image = ai.mode === 'image' && ai.agent === 'codex'
  const importNow = useRef(importPaths)
  importNow.current = importPaths
  useEffect(() => window.api.onAgent((e) => {
    if (e.session) session.current = e.session
    // Some agents send a sentence in pieces; pieces of one part join up.
    if (e.type === 'text') setLines((all) => {
      const last = all.at(-1)
      return e.part !== undefined && last?.who === 'ai' && last.part === e.part ? [...all.slice(0, -1), { ...last, text: last.text + e.text }] : [...all, { who: 'ai', text: e.text!, part: e.part }]
    })
    else if (e.type === 'image') importNow.current([e.path!])
    else if (e.type === 'tool') {
      if (e.name === 'deliver') delivered.current = true
      if (e.name !== 'show_steps') push({ who: 'tool', text: e.name!.replace(/_/g, ' ') })
    }
    // The plan is one card a request, updated as the AI moves on.
    else if (e.type === 'plan') setLines((all) => {
      const i = all.findLastIndex((l) => l.who === 'plan' || l.who === 'me')
      const plan: Line = { who: 'plan', text: '', steps: e.steps, current: e.current }
      return all[i]?.who === 'plan' ? all.map((l, n) => (n === i ? plan : l)) : [...all, plan]
    })
    else if (e.type === 'style') setStyle({ id: e.id!, name: e.name! })
    else if (e.type === 'error') push({ who: 'error', text: e.message! })
  }), [])
  useEffect(() => () => void window.api.agentStop(), [])
  useEffect(() => { body.current?.scrollTo(0, lines.length || job ? body.current.scrollHeight : 0) }, [lines, job?.out, !!job])

  const [packs, setPacks] = useState<Pack[]>([]) // what was picked in the library for the next request
  const [browsing, setBrowsing] = useState('')
  const [refs, setRefs] = useState<Record<string, string>>({}) // attached files that are only to learn from, with what to take
  const own = useRef<string[]>([]) // the timelines the open chat belongs to
  const origin = useRef<Sent[]>([])
  const openChat = (i: number, list = chats) => {
    const chat = list[i]
    own.current = chat?.timelines ?? [timeline]
    origin.current = chat?.origin ?? []
    session.current = chat?.session ?? ''
    setCurrent(chat ? i : -1)
    setLines(chat?.lines ?? [])
    setStyle(chat?.style ?? null)
    setLearn(false)
  }
  useEffect(() => {
    // An edit delivered while the AI works takes its chat along to the new timeline.
    if (busy) { if (delivered.current && !own.current.includes(timeline)) own.current.push(timeline); return }
    let list = chats
    // Finished exchanges are kept, the newest first, so they can be opened again.
    if (lines.length && own.current.length && lines !== chats[current]?.lines) {
      const entry: Past = { title: lines[0].text.slice(0, 40), lines, session: session.current, project, timelines: [...own.current], origin: origin.current, style }
      list = (current < 0 ? [entry, ...chats] : chats.map((c, i) => (i === current ? entry : c))).slice(0, 30)
      setChats(list)
      if (current < 0) setCurrent(0)
      try { localStorage.setItem('chats', JSON.stringify(list)) } catch { /* storage full: the chat still works */ }
    }
    // Another timeline has its own chat.
    if (!own.current.includes(timeline)) openChat(list.findIndex((c) => c.project === project && c.timelines?.includes(timeline)), list)
  }, [busy, timeline])

  const generate = async ([tool]: readonly [string, string, unknown], prompt: string) => {
    const references = waiting.filter((m) => m.image).map((m) => m.path)
    push({ who: 'me', text: prompt })
    if (!own.current.length) own.current = [timeline]
    setText('')
    setAttached([])
    setBusy(true)
    try {
      const files = await window.api.generate(tool, { prompt, text: prompt, references })
      importNow.current(files)
      push({ who: 'ai', by: 'AI33 Pro', text: `Added to your media: ${files.map((f) => f.replace(/^.*[\\/]/, '')).join(', ')}` })
    } catch (e) {
      push({ who: 'error', text: (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') })
    }
    setBusy(false)
  }
  const send = async () => {
    const learning = learn || /^\/recreate\b/.test(text.trim())
    const prompt = text.trim().replace(/^\/recreate\b\s*/, '') || (learning ? 'Learn the style of this video.' : style && waiting.length ? 'Edit this in the style.' : captionStyle ? 'Add captions in this style.' : waiting.length ? 'Edit this video.' : packs.length ? 'Make something with these.' : marks.length ? 'Do what the marked notes say.' : '')
    if (!prompt || busy) return
    if (learning && !waiting.length) { setLearn(true); setText(''); return setSaid('Add the video whose style you want (+ button), then send.') }
    setSaid('')
    if (ai.mode !== 'agent' && !learning) {
      // Made straight from the words typed, without an agent.
      const keys = await window.api.settings()
      if (keys.ai33 || (keys.eleven && (ai.mode === 'voice' || ai.mode === 'sfx'))) return generate(MAKES[ai.mode], prompt)
      if (!image) return setSaid('Add your AI33 Pro key in the mode menu first.')
    }
    if (!image && !localStorage.getItem('studio-web')) {
      if (!await ask(`${AGENT_NAMES[ai.agent]} edits your video by running code on this computer and searching the web. It can run commands, reach your files and read any web page, and nobody approves each step. Allow it?`, 'Allow')) return
      localStorage.setItem('studio-web', '1')
    }
    const sent = media.filter((m) => attached.includes(m.path) || prompt.includes(`@${m.name}`))
    const mine = sent.filter((m) => !(m.path in refs))
    const examples = sent.filter((m) => m.path in refs)
    // With no footage attached, the AI is given what is on the open timeline.
    const before = mine.length || image || learning ? [] : origin.current
    const cut = mine.length || image || learning ? [] : footage
    if (image && ai.auto !== 'allow' && !(ai.auto === 'custom' && ai.kinds.includes('Image generation')) && !await ask('Generate an image with Codex? This uses your plan.', 'Generate')) return
    const full = [
      image ? 'Generate an image with your image generation tool for this request. The editor imports it by itself.' : '',
      prompt,
      marks.length ? `Times I marked on the timeline:\n${marks.map((m, i) => `${i + 1}. ${m.t.toFixed(2)} s (${m.label})${m.note ? `: ${m.note}` : ''}`).join('\n')}` : '',
      packs.length ? `Use these from the library:\n${packs.map((x) => `- ${x.title} (library/${x.path})`).join('\n')}` : '',
      examples.length ? `References, to copy the format, pacing and sound from. Their footage is not material for the video unless asked:\n${examples.map((m) => `- ${m.name}${refs[m.path] ? `: ${refs[m.path]}` : ''}`).join('\n')}` : '',
      captionStyle ? `Use the caption style "${captionStyle.label}": give deliver captions with look "${captionStyle.id}".` : '',
      before.length ? `The original footage of this chat is given again (${before.map((m) => m.name).join(', ')}). For a change to the current edit, build on your last result. For a new edit, a redo or another style, start from these originals, never from an earlier edit.` : '',
      cut.length ? `On the user's open timeline, in seconds:\n${cut.map((f) => `${f.name}: source ${f.in.toFixed(2)}-${f.out.toFixed(2)} shown at ${f.start.toFixed(2)}`).join('\n')}` : '',
    ].filter(Boolean).join('\n\n')
    const tag = learning ? '/recreate' : style ? `#${style.name.replace(/\s+/g, '-')}` : captionStyle ? `#${captionStyle.label.replace(/\s+/g, '-')}` : undefined
    push({ who: 'me', tag, picks: packs.map((x) => `${x.kind === 'skills' ? 'Skill' : 'Library'}: ${x.title}`), text: [prompt, ...marks.map((m) => `${m.short}${m.note ? `  ${m.note}` : ''}`)].join('\n'), files: sent.map(({ id, path, name, url, thumb, kind, image, duration }) => ({ id, path, name, url, thumb, kind, image, duration, ...(path in refs && { reference: true, note: refs[path].trim() }) })) })
    delivered.current = false
    if (!own.current.length) own.current = [timeline]
    if (mine.some((m) => m.kind === 'video' && !m.image)) origin.current = mine
    else origin.current = [...origin.current, ...mine.filter((m) => !origin.current.some((o) => o.path === m.path))]
    setAttached([])
    setRefs({})
    setText('')
    setCaptionStyle(null)
    setPacks([])
    setLearn(false)
    setListing(false)
    removeMark()
    setAnnotating(false)
    setBusy(true)
    try {
      await window.api.agentAsk({ agent: ai.agent, prompt: full, model: ai.model || undefined, effort: ai.effort || undefined, fast: ai.fast, image, session: session.current || undefined, solo: !image, style: style?.id, learn: learning, allow: ai.auto === 'allow' ? 'all' : ai.auto === 'custom' ? ai.kinds : [], files: [...new Set([...sent, ...before, ...cut].map((f) => f.path))] })
    } catch (e) {
      push({ who: 'error', text: (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') })
    }
    setBusy(false)
    if (delivered.current) push({ who: 'cut', text: '' })
    refresh()
  }
  const show = (kind: Kind) => (e: MouseEvent<HTMLButtonElement>) => {
    const from = e.currentTarget.getBoundingClientRect()
    setPopup((p) => (p?.kind === kind ? null : { kind, from }))
    if (kind === 'agent') refresh()
  }
  const mention = (name: string) => {
    setText((v) => `${v.replace(/@$/, '')}@${name} `)
    closeAt()
    input.current!.focus()
  }
  const chip = (label: string, remove: () => void, number?: number) => (
    <span className="chip" key={number ?? label}>
      {number !== undefined && <b>{number}</b>}
      <span title={label}>{label}</span>
      <button aria-label={`Remove ${label}`} onClick={remove}><X /></button>
    </span>
  )
  return (
    <aside className="chat">
      <header className="chat-title">
        {close ? <button className="ai-toggle" title="Close the AI panel" onClick={close}><Sparkles /> AI</button> : <b>AI</b>}
        <span className="spacer" />
        {close && <button title="Projects" aria-label="Projects" aria-pressed={listing} onClick={() => setListing(!listing)}><FolderOpen /></button>}
        <button title="Your styles and their assets" aria-label="Your styles" onClick={() => setViewing(style?.name ?? '')}><Sparkles /></button>
        <button title="New chat for this timeline" aria-label="New chat" disabled={busy} onClick={() => openChat(-1)}><Plus /></button>
      </header>
      <select className="chat-pick" aria-label="Chat" disabled={busy} value={current} onChange={(e) => openChat(+e.target.value)}>
        <option value={-1}>New chat</option>
        {chats.map((c, i) => (!c.project || (c.project === project && c.timelines?.includes(timeline))) && <option key={i} value={i}>{c.title}</option>)}
      </select>
      <div className="chat-body" ref={body}>
        {listing && <nav className="chat-projects" aria-label="Projects">{projectList}</nav>}
        {!listing && !lines.length && !job && (
          <div className="chat-empty">
            <h3>{solo ? 'Add a video and say how to edit it' : 'What do you want to do with this timeline?'}</h3>
            <div className="cards">
              {STEPS.slice(0, more ? STEPS.length : 4).map(([Icon, title, prompt]) => (
                <button key={title} className="card" title={prompt} onClick={() => { setText(prompt); input.current!.focus() }}><i><Icon /></i><b>{title}</b></button>
              ))}
            </div>
            <button className="more-steps" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Less' : 'More'} <ChevronRight /></button>
            <p>Uses your own {AGENT_NAMES[ai.agent]} sign-in. What you ask, clip names and captions go to {{ codex: 'OpenAI', claude: 'Anthropic', antigravity: 'Google', opencode: 'the provider of the model you pick', openrouter: 'OpenRouter and the model you pick', kilo: 'Kilo and the model you pick', cline: 'the provider you set up in Cline', ollama: 'your own Ollama' }[ai.agent]}.</p>
          </div>
        )}
        {!listing && lines.map((line, i) => {
          if (line.who === 'me') return (
            <div key={i} className="turn me">
              {line.files?.map((f) => <FileCard key={f.path} file={f} />)}
              <p className="line me">{line.picks?.map((p) => <span key={p} className="tag">{p}</span>)}{line.tag && (line.tag.startsWith('#') ? <button className="tag" title="See this style" onClick={() => setViewing(line.tag!.slice(1).replace(/-/g, ' '))}>{line.tag}</button> : <span className="tag">{line.tag}</span>)} {line.text}</p>
            </div>
          )
          // The steps of a finished request are not kept on screen; its answer says what was done.
          const running = busy && !lines.slice(i + 1).some((l) => l.who === 'me')
          if (line.who === 'plan') return null
          if (line.who === 'tool') {
            // The run of steps between two answers is one folded line.
            if (lines.slice(0, i).findLast((l) => l.who !== 'plan')?.who === 'tool') return null
            const rest = lines.slice(i)
            const until = rest.findIndex((l) => l.who !== 'tool' && l.who !== 'plan')
            const ran = (until < 0 ? rest : rest.slice(0, until)).filter((l) => l.who === 'tool').map((l) => DOING[l.text] ?? `${l.text[0].toUpperCase()}${l.text.slice(1)}`)
            return (
              <details key={i} className="ran">
                <summary><Check /><b>{[...new Set(ran)].slice(0, 2).join(', ')}</b><small>{ran.length} step{ran.length > 1 ? 's' : ''}</small></summary>
                <ol>{ran.map((r, n) => <li key={n}>{r}</li>)}</ol>
              </details>
            )
          }
          if (line.who === 'cut') return <WatchCut key={i} watch={watch} />
          return (
            <div key={i} className="turn">
              {lines[i - 1]?.who !== 'ai' && <small className="who">{line.by ?? `${AGENT_NAMES[ai.agent]}${model?.id ? ` · ${model.name}` : ''}`}</small>}
              {line.who === 'error' ? <p className="line error">{line.text}</p> : <div className={running ? 'line ai live' : 'line ai'}><Reply text={line.text} /></div>}
            </div>
          )
        })}
        {!listing && busy && (() => {
          const since = lines.findLastIndex((l) => l.who === 'me')
          const plan = lines.slice(since + 1).findLast((l) => l.who === 'plan')
          const last = lines.slice(since + 1).findLast((l) => l.who === 'tool')
          const now = last && (DOING[last.text] ?? `${last.text[0].toUpperCase()}${last.text.slice(1)}`)
          return <Steps steps={plan?.steps ?? [now ?? 'Thinking']} current={plan?.current ?? 0} now={plan ? now : undefined} stop={() => void window.api.agentStop()} />
        })()}
        {!listing && job && <ExportCard job={job} close={closeJob} />}
      </div>
      <div className="status" role="status">{said || status}</div>
      <div className="prompt"
        onDragOver={(e) => { if (e.dataTransfer.types.some((t) => t === 'asset' || t === 'asset-path')) e.preventDefault() }}
        onDrop={(e) => {
          const file = e.dataTransfer.getData('asset-path')
          if (file) {
            e.preventDefault()
            e.stopPropagation()
            if (media.some((m) => m.path === file)) setAttached((a) => [...new Set([...a, file])])
            else { importPaths([file]); if (!solo) return }
            return
          }
          const ids = e.dataTransfer.getData('asset').split(',')
          const paths = media.filter((m) => ids.includes(m.id)).map((m) => m.path)
          if (!paths.length) return
          e.preventDefault()
          setAttached((a) => [...new Set([...a, ...paths])])
        }}
        onClick={(e) => { if (e.target === e.currentTarget || (e.target as Element).className === 'prompt-row') input.current!.focus() }}>
        {([['Media', waiting.filter((m) => !(m.path in refs))], ['References', waiting.filter((m) => m.path in refs)]] as const).map(([title, list]) => !!list.length && (
          <section key={title} className="attach-group" aria-label={title}>
            <header>{title === 'Media' ? <Film /> : <Images />}<b>{title}</b><small>{list.length}</small><button title="Add files" aria-label={`Add to ${title}`} onClick={importMedia}><Plus /></button></header>
            {list.map((m) => (
              <div key={m.path}>
                <span className="pic">{m.thumb ? <img src={m.thumb} alt="" /> : <Music />}</span>
                <span title={m.name}>{m.name}</span>
                <select aria-label={`How to use ${m.name}`} value={m.path in refs ? 'reference' : 'file'} onChange={(e) => setRefs((all) => {
                  const { [m.path]: was, ...rest } = all
                  return e.target.value === 'reference' ? { ...rest, [m.path]: was ?? '' } : rest
                })}><option value="file">File</option><option value="reference">Reference</option></select>
                <button aria-label={`Remove ${m.name}`} onClick={() => { setAttached((a) => a.filter((p) => p !== m.path)); setRefs(({ [m.path]: _, ...rest }) => rest) }}><X /></button>
                {m.path in refs && <input aria-label={`What to take from ${m.name}`} placeholder="What to take from it (format, pacing, audio…)" value={refs[m.path]} onChange={(e) => setRefs((all) => ({ ...all, [m.path]: e.target.value }))} />}
              </div>
            ))}
          </section>
        ))}
        {(!!marks.length || captionStyle || style || learn || !!packs.length) && (
          <div className="chips">
            {packs.map((x) => (
              <span key={x.id} className={`attached ${x.kind}`} title={x.title}>
                {x.poster ? <img src={packUrl(x.poster)} alt="" /> : x.kind === 'music' || x.kind === 'sfx' ? <Music /> : <Clapperboard />}
                <small>{x.title}</small>
                <button aria-label={`Remove ${x.title}`} onClick={() => setPacks((all) => all.filter((o) => o.id !== x.id))}><X /></button>
              </span>
            ))}
            {learn && chip('/recreate: clone this style', () => setLearn(false))}
            {style && (
              <span className="chip style-card"><i>{cover ? <img src={cover} alt="" /> : <Clapperboard />}</i><span><small>Video style</small><b>{style.name}</b></span><button aria-label={`Remove ${style.name}`} onClick={() => setStyle(null)}><X /></button></span>
            )}
            {solo && marks.map((m) => <span className="chip time" key={m.id}><span title={m.note}>{m.short}</span><button aria-label={`Remove ${m.short}`} onClick={() => removeMark(m.id)}><X /></button></span>)}
            {!solo && marks.map((m, i) => (
              <span className="chip note" key={m.id}>
                <b>{i + 1}</b><span>{m.label}</span>
                <input aria-label={`Note ${i + 1}`} placeholder="What to change here" value={m.note ?? ''} onChange={(e) => write(m.id, e.target.value)} />
                <button aria-label={`Remove note ${i + 1}`} onClick={() => removeMark(m.id)}><X /></button>
              </span>
            ))}
            {captionStyle && chip(`Captions: ${captionStyle.label}`, () => setCaptionStyle(null))}
          </div>
        )}
        <textarea
          ref={input}
          aria-label="Ask the AI"
          placeholder={annotating ? 'Click the video or time ruler to drop notes' : 'Ask AI to edit (@ media, / styles)'}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            if (e.target.value === '/') { setText(''); setPopup({ kind: 'styles', from: e.target.getBoundingClientRect() }) }
            if (/(^|\s)@$/.test(e.target.value)) { const r = e.target.getBoundingClientRect(); setAt({ x: r.left, y: r.top - (Math.min(media.length, 8) + 1) * 28 - 16 }) }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send() }
          }}
        />
        <div className="prompt-row">
          <button className="agent" title="Mode" aria-label="Mode" aria-pressed={ai.mode !== 'agent'} onClick={show('mode')}>{(() => { const Icon = ai.mode === 'agent' ? Sparkles : MAKES[ai.mode][2]; return <Icon /> })()} <span className="mode-word">{ai.mode === 'agent' ? 'Agent' : MAKES[ai.mode][1]}</span><ChevronDown /></button>
          <button className="agent" title="Agent and model" onClick={show('agent')}>
            <img className="logo" src={LOGOS[ai.agent]} alt="" /> <span className="name">{model?.id ? model.name : AGENT_NAMES[ai.agent]}</span> <small>{ai.effort}</small><ChevronDown />
          </button>
          <span className="spacer" />
          <button title="Add" aria-label="Add" onClick={show('add')}><Plus /></button>
          <button title="Library: animations, music, sounds, skills" aria-label="Library packs" aria-pressed={!!packs.length} onClick={() => setBrowsing('animations')}><Clapperboard /></button>
          <button title="Caption styles" aria-label="Caption styles" aria-pressed={!!captionStyle} onClick={show('captions')}><Captions /></button>
          <button title="Annotate: click the time ruler to drop numbered notes" aria-label="Annotate" aria-pressed={annotating} onClick={() => setAnnotating(!annotating)}><SquareDashedMousePointer /></button>
          <button className={voice === 'on' ? 'recording' : undefined} title={voice === 'on' ? 'Stop and write it down' : 'Speak instead of typing'} aria-label="Voice typing" aria-pressed={voice === 'on'} disabled={voice === 'busy'} onClick={() => void speak()}>{voice === 'busy' ? <LoaderCircle className="spin" /> : <Mic />}</button>
          {busy
            ? <button className="send" aria-label="Stop" onClick={() => void window.api.agentStop()}><Square /></button>
            : <button className="send" aria-label="Send" onClick={() => void send()} disabled={!text.trim() && !marks.length && !captionStyle && !waiting.length && !learn && !packs.length}><ArrowUp /></button>}
        </div>
      </div>
      {browsing && <Packs start={browsing} picked={packs} close={() => setBrowsing('')} add={(file) => { importNow.current([file]); setAttached((a) => [...new Set([...a, file])]); setSaid('Added to your media.') }} use={(x) => setPacks((all) => (all.some((o) => o.id === x.id) ? all.filter((o) => o.id !== x.id) : [...all, x]))} />}
      {viewing !== null && <StyleView start={viewing} close={() => setViewing(null)} />}
      {popup && (
        <Popup key={popup.kind} from={popup.from} onClose={closePopup}>
          {(side) => popup.kind === 'mode' ? <ModeMenu ai={ai} set={set} close={closePopup} />
            : popup.kind === 'agent' ? <AgentMenu side={side} agents={agents} ai={ai} set={set} refresh={refresh} />
            : popup.kind === 'add' ? <AddMenu side={side} files={() => { closePopup(); importMedia() }} folder={() => { closePopup(); importFolder() }} skills={() => { closePopup(); setBrowsing('skills') }} />
            : popup.kind === 'styles' ? <StyleMenu learn={() => { setLearn(true); setStyle(null); closePopup(); input.current!.focus() }} copy={() => {
              setLearn(false); setStyle(null); closePopup()
              setText("Edit my video like the reference video: the same format, captions, pacing and sound. Do not use the reference's footage.")
              // The video attached last is the one to copy; with fewer than two there is still one to add.
              const videos = waiting.filter((m) => m.kind === 'video' && !m.image)
              if (videos.length > 1) setRefs((all) => ({ ...all, [videos.at(-1)!.path]: all[videos.at(-1)!.path] ?? '' }))
              else importMedia()
              input.current!.focus()
            }} choose={(s) => { setStyle(s); setLearn(false); closePopup(); input.current!.focus() }} />
            : popup.kind === 'captions' ? <CaptionMenu chosen={captionStyle?.id} choose={(l) => { setCaptionStyle(l); closePopup(); input.current!.focus() }} />
            : null}
        </Popup>
      )}
      {at && (
        <Menu x={at.x} y={at.y} onClose={closeAt}>
          {media.slice(0, 8).map(({ name }) => <button key={name} role="menuitem" onClick={() => mention(name)}>@{name}</button>)}
          <button role="menuitem" onClick={() => { closeAt(); importMedia() }}>Import media...</button>
        </Menu>
      )}
    </aside>
  )
}
