// The popups under the AI box: agent and model, the plus menu, design styles and skills.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import codexLogo from './logos/codex.png'
import claudeLogo from './logos/claude.png'
import antigravityLogo from './logos/antigravity.png'
import opencodeLogo from './logos/opencode.svg'
import openrouterLogo from './logos/openrouter.svg'
import kiloLogo from './logos/kilo.svg'
import clineLogo from './logos/cline.svg'
import ollamaLogo from './logos/ollama.svg'
import KeyForm, { Ai33 } from './KeyForm'
import { choose } from './choose'
import { InstallButton } from './Installs'
import { AudioLines, ChevronRight, FolderOpen, Mic, Music, Image, Paperclip, Plus, Sparkles, Video, Box, Library, Link } from 'lucide-react'
import { make } from './Make'

export type AgentModel = { id: string; name: string; efforts: string[]; fast: boolean }
export type AgentInfo = { id: string; name: string; installed: boolean; signedIn: boolean; models: AgentModel[] }
export type Ai = { agent: string; mode: 'agent' | 'image' | 'music' | 'voice' | 'sfx'; model: string; effort: string; fast: boolean; auto: 'ask' | 'allow' | 'custom'; kinds: string[]; chosen?: boolean }
export const AGENT_NAMES: Record<string, string> = { codex: 'Codex', claude: 'Claude Code', antigravity: 'Antigravity', opencode: 'OpenCode', openrouter: 'OpenRouter', kilo: 'Kilo Code', cline: 'Cline', ollama: 'Ollama' }
export const LOGOS: Record<string, string> = { codex: codexLogo, claude: claudeLogo, antigravity: antigravityLogo, opencode: opencodeLogo, openrouter: openrouterLogo, kilo: kiloLogo, cline: clineLogo, ollama: ollamaLogo }

export const NO_AI = 'No AI tool found on this computer. Install Antigravity, Claude Code, Codex or Ollama; Recut picks it up by itself.'
// What an agent starts with until the user picks something else.
const PICK: Record<string, { model: string; effort: string }> = { claude: { model: 'claude-sonnet-5-6', effort: 'medium' }, codex: { model: 'gpt-6.3-astra', effort: 'low' } }
const picked = (agent: string) => PICK[agent] ?? { model: '', effort: '' }
const FIRST: Ai = { agent: 'codex', mode: 'agent', model: '', effort: '', fast: false, auto: 'ask', kinds: [] }
// The agents on this PC and which one, with which settings, the user chose.
export function useAgents() {
  // What was found last time shows at once, while this PC is looked over again.
  const [agents, setAgents] = useState<AgentInfo[]>(() => { try { return JSON.parse(localStorage.getItem('agents') ?? '[]') } catch { return [] } })
  const [ai, setAi] = useState<Ai>(() => {
    let kept: Ai = FIRST
    try { kept = { ...FIRST, ...JSON.parse(localStorage.getItem('ai') ?? '{}') } } catch { /* unreadable: start over */ }
    const pick = picked(kept.agent)
    return !kept.effort && (!kept.model || kept.model === pick.model) ? { ...kept, ...pick } : kept
  })
  const refresh = useCallback(() => void window.api.agentList().then((found) => { setAgents(found); try { localStorage.setItem('agents', JSON.stringify(found)) } catch { /* storage full */ } }), [])
  useEffect(refresh, [])
  // Something was installed from Settings or this menu.
  useEffect(() => { addEventListener('tools-changed', refresh); return () => removeEventListener('tools-changed', refresh) }, [])
  const set = (change: Partial<Ai>) => setAi((now) => {
    const next = { ...now, ...change }
    localStorage.setItem('ai', JSON.stringify(next))
    return next
  })
  // Nothing picked yet, or the pick is gone: take what this computer has.
  useEffect(() => {
    const agent = choose(agents, ai.agent, ai.chosen)
    if (agent !== ai.agent) set({ agent, ...picked(agent), fast: false })
  }, [agents])
  // With nothing ready, look again on coming back from installing or signing in.
  useEffect(() => {
    if (agents.some((a) => a.installed && a.signedIn)) return
    addEventListener('focus', refresh)
    return () => removeEventListener('focus', refresh)
  }, [agents])
  // A starting model that this account does not list is left to the agent.
  const listed = agents.find((a) => a.id === ai.agent)?.models
  const usable = listed?.length && ai.model && !listed.some((m) => m.id === ai.model) ? { ...ai, model: '', effort: '' } : ai
  return { agents, ai: usable, set, refresh }
}
const GENERATION = {
  'Video models': ['Seedance', 'Kling', 'MiniMax', 'PixVerse', 'Gemini Omni'],
  'Image models': ['GPT Image', 'Nano Banana', 'Qwen Image'],
}
const KINDS = ['Image generation', 'Music generation', 'Sound effects', 'Video translation', 'Voice generation']
// What the box makes without an agent: the tool that makes it, its name and icon.
export const MAKES = { image: ['generate_image', 'Image', Image], music: ['generate_music', 'Music', Music], voice: ['voiceover', 'Voiceover', Mic], sfx: ['sound_effect', 'Sound', AudioLines] } as const

// Keeps a box on screen: its bottom at `bottom`, moved down or shortened only if it would not fit.
const place = (el: HTMLElement, left: number, bottom: number) => {
  el.style.maxHeight = `${innerHeight - 8}px`
  el.style.left = `${Math.max(4, Math.min(left, innerWidth - el.offsetWidth - 4))}px`
  el.style.top = `${Math.max(4, Math.min(bottom, innerHeight - 4) - el.offsetHeight)}px`
}

// A popup that sits above `from`, with at most one side panel next to the row being pointed at.
export function Popup({ from, onClose, children }: { from: DOMRect; onClose(): void; children(side: Side): ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const flyout = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState<{ key: string; row: HTMLElement; body(): ReactNode } | null>(null)
  useLayoutEffect(() => {
    place(box.current!, from.left, from.top - 6)
    if (!open || !flyout.current) return
    const main = box.current!.getBoundingClientRect()
    const row = open.row.getBoundingClientRect()
    place(flyout.current, main.right + 4, row.top + flyout.current.offsetHeight - 5)
  })
  // What a menu loads after opening can make it taller: keep it on screen.
  useEffect(() => {
    const watch = new ResizeObserver(() => place(box.current!, from.left, from.top - 6))
    watch.observe(box.current!)
    return () => watch.disconnect()
  }, [from])
  useEffect(() => {
    const away = (e: Event) => { if (!(e.target as Element).closest('.popup')) onClose() }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    addEventListener('pointerdown', away, true)
    addEventListener('keydown', esc)
    return () => { removeEventListener('pointerdown', away, true); removeEventListener('keydown', esc) }
  }, [onClose])
  const side: Side = (key, body) => {
    const show = (e: { currentTarget: HTMLElement }) => setOpen({ key, row: e.currentTarget, body })
    return { onPointerEnter: show, onFocus: show, onClick: show, 'aria-expanded': open?.key === key }
  }
  return (
    <>
      <div className="popup" ref={box} role="menu">{children(side)}</div>
      {open && <div className="popup" ref={flyout} key={open.key}>{open.body()}</div>}
    </>
  )
}
export type Side = (key: string, body: () => ReactNode) => Record<string, unknown>

const Row = ({ label, note, on, run, ...rest }: { label: ReactNode; note?: string; on?: boolean; run?(): void } & Record<string, unknown>) => (
  <button role="menuitem" onClick={run} {...rest}><span>{label}{note && <small>{note}</small>}</span>{on && <i className="dot" />}</button>
)

// A long list gets a box to narrow it.
function Models({ agent, chosen, pick }: { agent: AgentInfo; chosen: string; pick(m: AgentModel): void }) {
  const [find, setFind] = useState('')
  const found = agent.models.filter((m) => m.name.toLowerCase().includes(find.toLowerCase()))
  return (
    <>
      {agent.models.length > 12 && <input autoFocus aria-label="Find a model" placeholder={`Find in ${agent.models.length - 1} models`} value={find} onChange={(e) => setFind(e.target.value)} />}
      {found.slice(0, 60).map((m) => <Row key={m.id} label={m.name} on={m.id === chosen} run={() => pick(m)} />)}
      {found.length > 60 && <p>{found.length - 60} more: type to find them.</p>}
      {(agent.id === 'opencode' || agent.id === 'kilo') && <><hr /><Row label="Add a provider..." note="Its models show here after sign-in" run={() => void window.api.agentLogin(agent.id)} /></>}
    </>
  )
}

type AgentProps = { side: Side; agents: AgentInfo[]; ai: Ai; set(change: Partial<Ai>): void; refresh(): void }
export function AgentMenu({ side, agents, ai, set, refresh }: AgentProps) {
  const [keying, setKeying] = useState(false)
  const agent = agents.find((a) => a.id === ai.agent)
  const model = agent?.models.find((m) => m.id === ai.model) ?? agent?.models[0]
  const title = (s: string) => s[0].toUpperCase() + s.slice(1)
  const setting = (name: string, value: string, body: () => ReactNode) => (
    <button role="menuitem" {...side(name, body)}><span>{name}</span><em>{value}</em><ChevronRight /></button>
  )
  return (
    <>
      <h5>Agent</h5>
      {!agents.length && <p>Looking for agents...</p>}
      {agents.length > 0 && !agents.some((a) => a.installed) && <p>{NO_AI}</p>}
      {agents.map((a) => (
        <div key={a.id} className="agent-row" data-on={a.id === ai.agent}>
          <button role="menuitemradio" aria-checked={a.id === ai.agent} disabled={!a.installed} onClick={() => set({ agent: a.id, ...picked(a.id), fast: false, chosen: true })}>
            <img className="logo" src={LOGOS[a.id]} alt="" /><span>{a.name}{!a.installed && <small>Not installed</small>}</span>{a.id === ai.agent && <i className="dot" />}
          </button>
          {!a.installed && a.id !== 'openrouter' && <InstallButton id={a.id} />}
          {a.installed && a.id === 'openrouter' && <button className="pill" onClick={() => setKeying(!keying)}>{a.signedIn ? 'Key' : 'Add key'}</button>}
          {a.installed && a.id !== 'openrouter' && !a.signedIn && <button className="pill" title="Opens the sign-in; come back here after finishing it" onClick={() => { void window.api.agentLogin(a.id); setTimeout(refresh, 20000) }}>Sign in</button>}
        </div>
      ))}
      {keying && <><KeyForm name="openrouter" label="OpenRouter" saved={!!agents.find((a) => a.id === 'openrouter')?.signedIn} done={() => { setKeying(false); refresh() }} /><p>Get one at openrouter.ai/keys.</p></>}
      <hr />
      <h5>Settings</h5>
      {setting('Model', model?.name ?? 'Default', () => agent && <Models agent={agent} chosen={model?.id ?? ''} pick={(m) => set({ model: m.id, effort: m.efforts.includes(ai.effort) ? ai.effort : '', fast: m.fast && ai.fast })} />)}
      {setting('Effort', ai.effort ? title(ai.effort) : 'Default', () => ['', ...(model?.efforts ?? [])].map((e) => <Row key={e} label={e ? title(e) : 'Default'} on={e === ai.effort} run={() => set({ effort: e })} />))}
      {setting('Speed', ai.fast ? 'Fast' : 'Standard', () => (
        <>
          <Row label="Standard" on={!ai.fast} run={() => set({ fast: false })} />
          <Row label="Fast" note={model?.fast ? 'Uses more of your plan' : 'Choose a Codex model that offers it'} on={ai.fast} disabled={!model?.fast} run={() => set({ fast: true })} />
        </>
      ))}
      {setting('Auto-allow generation', { ask: 'Ask', allow: 'Allow', custom: 'Custom' }[ai.auto], () => (
        <>
          <Row label="Ask every time" note="Ask before using generation" on={ai.auto === 'ask'} run={() => set({ auto: 'ask' })} />
          <Row label="Auto-allow" note="Use generation without asking" on={ai.auto === 'allow'} run={() => set({ auto: 'allow' })} />
          <Row label="Custom" note="Choose by type" on={ai.auto === 'custom'} run={() => set({ auto: 'custom' })} />
          {ai.auto === 'custom' && <><hr />{KINDS.map((k) => (
            <label key={k}><span>{k}</span><input type="checkbox" checked={ai.kinds.includes(k)} onChange={(e) => set({ kinds: e.target.checked ? [...ai.kinds, k] : ai.kinds.filter((x) => x !== k) })} /></label>
          ))}</>}
          <p>What is not allowed here is asked about each time before it spends your credits.</p>
        </>
      ))}
    </>
  )
}

export function ModeMenu({ ai, set, close }: { ai: Ai; set(change: Partial<Ai>): void; close(): void }) {
  const [keys, setKeys] = useState<{ ai33: boolean; eleven: boolean } | null>(null)
  const load = useCallback(() => void window.api.settings().then(setKeys), [])
  useEffect(load, [load])
  const pick = (mode: Ai['mode']) => { set({ mode }); close() }
  const ready = (mode: keyof typeof MAKES) => !!keys?.ai33 || (mode === 'image' ? ai.agent === 'codex' : mode !== 'music' && !!keys?.eleven)
  const notes = { image: keys?.ai33 ? '550+ credits' : 'Codex', music: '3,600 credits', voice: keys?.ai33 ? 'AI33 Pro' : 'ElevenLabs', sfx: keys?.ai33 ? '60 per second' : 'ElevenLabs' }
  const row = (on: boolean, Icon: typeof Video, name: string, note: string, run?: () => void) => (
    <button key={name} role="menuitemradio" aria-checked={on} disabled={!run} onClick={run}><Icon /><span>{name}</span><em>{note}</em>{on && <i className="dot" />}</button>
  )
  return (
    <div className="mode-list">
      <h5>Mode</h5>
      {row(ai.mode === 'agent', Sparkles, 'Agent', '', () => pick('agent'))}
      {(Object.keys(MAKES) as (keyof typeof MAKES)[]).map((mode) => row(ai.mode === mode, MAKES[mode][2], `${MAKES[mode][1]} gen`, ready(mode) ? notes[mode] : '', ready(mode) ? () => pick(mode) : undefined))}
      {row(false, Video, 'Video gen', 'Coming later')}
      <hr />
      {keys && <Ai33 saved={keys.ai33} done={load} />}
    </div>
  )
}

export function AddMenu({ side, files, folder, skills }: { side: Side; files(): void; folder(): void; skills(): void }) {
  return (
    <>
      <button role="menuitem" disabled><Library /><span>My assets<small>Coming soon</small></span></button>
      <button role="menuitem" {...side('gen', () => (
        <>
          <p>Not connected yet. These need a generation service.</p>
          {Object.entries(GENERATION).map(([group, names]) => <div key={group} style={{ display: 'contents' }}><h5>{group}</h5>{names.map((n) => <Row key={n} label={n} disabled />)}</div>)}
        </>
      ))}><Box /><span>Generation models</span><ChevronRight /></button>
      <hr />
      <button role="menuitem" onClick={skills}><Sparkles /><span>Skills<small>Styles to make a video in</small></span></button>
      <button role="menuitem" onClick={() => make()}><Link /><span>Video from a link</span></button>
      <button role="menuitem" onClick={files}><Paperclip /><span>Add files</span></button>
      <button role="menuitem" onClick={folder}><FolderOpen /><span>Add folder</span></button>
    </>
  )
}

export const useClose = (set: (v: null) => void) => useCallback(() => set(null), [])
