import { Fragment } from 'react'
// The Library tab: music, sound effects, text styles, effects, animations, motion graphics, transitions and more.
import { useEffect, useRef, useState } from 'react'
import { drawCaption, fontOf } from './captionDraw'
import { CAPTION_LOOKS, type CaptionLook } from './occ/captionLooks'
import { POSTER_LOOKS } from './posterDraw'
import LookCanvas from './LookCanvas'
import { Music, Search, Ban } from 'lucide-react'
import Sounds from './Sounds'
import EffectsTab from './EffectsTab'
import { swipe } from './drag'
import type { StockMedia, StockSound } from './App'
import Media from './StockGrid'
import { ANIMATIONS, AUDIO_EFFECTS, AUDIO_FADES, EFFECTS, TRANSITIONS, ZOOMS, type Stock as Kind } from './fx'
import GlArt from './GlTiles'
import Gallery from './Templates'
import { GL_TRANSITIONS, LUTS, SHADERS } from './occ/names'
import { MOTION, TEXT_STYLES } from './presets'
import type { Graphic } from './timeline'

export type StockProps = {
  sample?: string // a frame of the project's footage, for the previews
  place(g: Partial<Graphic> & Pick<Graphic, 'type'>): void
  apply(kind: Kind, name: string): void
  addSound(item: StockSound): Promise<void>
  addMedia(item: StockMedia): Promise<void>
  addMotion(name: string): void
  openTemplate(id: string): void
  captionLook?: string
  setCaptionLook(id: string | undefined): void
}

const TABS = ['Music', 'SFX', 'Images', 'Videos', 'GIFs', 'Text', 'Captions', 'Effects', 'Shader FX', 'LUTs', 'Animations', 'Motion Graphics', 'Transitions', 'Zoom', 'Audio Effect', 'Audio Transitions']
const SHAPES = ['rect', 'ellipse', 'triangle', 'star', 'polygon'] as const
const GL: Kind[] = ['shader', 'lut', 'gltransition']
type Hover = { kind: Kind; value: string; name: string; box: DOMRect }
const picture = (url?: string) => (url ? { background: `center / cover url("${url}")` } : {})

// Three words drawn in the look, the middle one being said.
function LookArt({ look }: { look: CaptionLook }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const draw = () => {
      const ctx = canvas.current?.getContext('2d')
      if (!ctx) return
      ctx.clearRect(0, 0, 320, 180)
      drawCaption(ctx, look, ['Make', 'it', 'pop'], 1, { x: 0.5, y: 0.5, size: 0.17 }, 320, 180)
    }
    draw()
    void document.fonts.load(fontOf(look, 40)).then(draw, () => {})
  }, [look])
  return <canvas ref={canvas} width={320} height={180} />
}

// The larger, moving preview beside a tile.
function Zoomed({ at, sample }: { at: Hover; sample?: string }) {
  const effect = at.kind === 'effect' ? EFFECTS[at.value] : undefined
  const move = at.kind === 'zoom' ? at.value : at.kind === 'transition' ? TRANSITIONS[at.value].in : at.kind === 'enter' || at.kind === 'exit' ? at.value : ''
  return (
    <div className="hover-preview" style={{ left: at.box.right + 12, top: Math.max(8, Math.min(innerHeight - 190, at.box.top - 30)) }}>
      <div className="art">
        {at.kind === 'transition' && <i className="before" style={picture(sample)} />}
        {GL.includes(at.kind) ? <GlArt kind={at.kind} value={at.value} sample={sample} play /> : <>
        {effect && <i style={picture(sample)} />}
        <i className={effect ? 'blink' : `demo-${move}${at.kind === 'exit' ? ' out' : ''}`} style={{ ...picture(sample), filter: effect?.css?.replace('.5cqw', '3px'), scale: effect?.flip ? `${effect.flip[0]} ${effect.flip[1]}` : undefined }} />
        </>}
      </div>
      <span>{at.name}</span>
    </div>
  )
}

// A tile with a small scene that shows what the item does.
function Tile({ name, kind, value, apply, sample, hover }: { name: string; kind: Kind; value: string; apply: StockProps['apply']; sample?: string; hover(at: Hover | null): void }) {
  const effect = kind === 'effect' ? EFFECTS[value] : undefined
  const move = kind === 'zoom' ? value : kind === 'transition' ? TRANSITIONS[value].in : kind === 'enter' || kind === 'exit' ? value : ''
  const sound = kind === 'sound' || kind === 'audiofade'
  return (
    <button className="tile" draggable onDragStart={(e) => { hover(null); e.dataTransfer.setData('stock', JSON.stringify({ fx: [kind, value] })) }} onClick={() => apply(kind, value)} aria-label={`Apply ${name} to the selected clip, or the clip at the playhead`}
      onPointerEnter={(e) => !sound && hover({ kind, value, name, box: e.currentTarget.getBoundingClientRect() })} onPointerLeave={() => hover(null)}>
      <span className="art">
        {sound ? <Music /> : GL.includes(kind) ? <GlArt kind={kind} value={value} sample={sample} /> : <i className={move ? `demo-${move}` : undefined} style={{ ...picture(sample), filter: effect?.css?.replace('.5cqw', '1px'), scale: effect?.flip ? `${effect.flip[0]} ${effect.flip[1]}` : undefined }} />}
      </span>
      <span>{name}</span>
    </button>
  )
}

export default function Stock({ place, apply, addSound, addMedia, addMotion, openTemplate, captionLook, setCaptionLook, sample }: StockProps) {
  const [hover, setHover] = useState<Hover | null>(null)
  const [tab, setTab] = useState('Music')
  const [search, setSearch] = useState('')
  const [group, setGroup] = useState('All')
  const [side, setSide] = useState<'enter' | 'exit'>('enter')
  const match = (name: string) => name.toLowerCase().includes(search.toLowerCase())
  const tiles = (kind: Kind, items: [string, string][]) => (
    <div className="tiles">
      <button className="tile" onClick={() => apply(kind, '')} title="Remove it from the selected clip"><span className="art"><Ban /></span><span>None</span></button>
      {items.filter(([, name]) => match(name)).map(([value, name]) => <Tile key={value} value={value} name={name} kind={kind} apply={apply} sample={sample} hover={setHover} />)}
    </div>
  )
  const names = (table: Record<string, string>) => Object.entries(table)
  const named = (table: Record<string, { name: string }>) => Object.entries(table).map(([k, v]): [string, string] => [k, v.name])
  const groups = ['All', ...new Set(TEXT_STYLES.map((s) => s[1]))]
  return (
    <div className="stock-panel">
      <nav className="subtabs" role="tablist" aria-orientation="vertical">
        {TABS.map((name) => <button key={name} role="tab" aria-selected={tab === name} onClick={(e) => { setTab(name); setSearch(''); e.currentTarget.scrollIntoView({ inline: 'nearest', block: 'nearest' }) }}>{name}</button>)}
      </nav>
      <div className="stock-main">
      {tab === 'Music' && <Sounds key="music" kind="music" add={addSound} />}
      {tab === 'SFX' && <Sounds key="sfx" kind="sfx" add={addSound} />}
      {(tab === 'Images' || tab === 'Videos' || tab === 'GIFs') && <Media key={tab} tab={tab} add={addMedia} />}
      {tab === 'Effects' && (
        <EffectsTab
          none={<button className="tile" onClick={() => apply('effect', '')} title="Remove it from the selected clip"><span className="art"><Ban /></span><span>None</span></button>}
          tile={(value, name, applied) => <Tile value={value} name={name} kind="effect" apply={(k, v) => { applied(); apply(k, v) }} sample={sample} hover={setHover} />}
        />
      )}
      {!['Music', 'SFX', 'Images', 'Videos', 'GIFs', 'Effects'].includes(tab) && <>
        <div className="stock-search"><Search /><input aria-label="Search" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        {tab === 'Text' && <div className="chips-row">{groups.map((g) => <button key={g} aria-pressed={group === g} onClick={() => setGroup(g)}>{g}</button>)}</div>}
        {tab === 'Animations' && <div className="chips-row"><button aria-pressed={side === 'enter'} onClick={() => setSide('enter')}>In</button><button aria-pressed={side === 'exit'} onClick={() => setSide('exit')}>Out</button></div>}
        <div className="stock-scroll">
          {tab === 'Text' && (
            <div className="tiles">
              {TEXT_STYLES.filter(([name, g]) => match(name) && (group === 'All' || g === group)).map(([name, , g]) => (
                <button key={name} className="tile" draggable onDragStart={(e) => e.dataTransfer.setData('stock', JSON.stringify({ graphic: g }))} onClick={() => place(g)}>
                  <span className="art text"><b style={{
                    color: g.color, fontFamily: g.font, fontStyle: g.italic ? 'italic' : undefined, fontWeight: g.bold === false ? 400 : 700, background: g.background ?? undefined,
                    WebkitTextStroke: g.stroke ? `3px ${g.stroke.color}` : undefined, paintOrder: 'stroke', textShadow: g.shadow ? `0 0 6px ${g.shadow}` : undefined,
                  }}>{g.text}</b></span>
                  <span>{name}</span>
                </button>
              ))}
            </div>
          )}
          {tab === 'Captions' && (
            <>
              {[...new Set(POSTER_LOOKS.map((l) => l.category))].map((category) => (
                <Fragment key={category}>
                  <h5>{category}</h5>
                  <div className="tiles wide">
                    {POSTER_LOOKS.filter((l) => l.category === category && match(`${l.label} ${l.mood}`)).map((l) => <button key={l.id} className="tile template" title={l.mood} aria-pressed={captionLook === l.id} onClick={() => setCaptionLook(l.id)}><span className="art"><LookCanvas look={l} /></span><span>{l.label}</span></button>)}
                  </div>
                </Fragment>
              ))}
              <h5>Classic</h5>
              <div className="tiles wide">
                <button className="tile" aria-pressed={!captionLook} onClick={() => setCaptionLook(undefined)}><span className="art"><Ban /></span><span>Plain words</span></button>
                {CAPTION_LOOKS.filter((l) => match(l.label)).map((l) => <button key={l.id} className="tile template" aria-pressed={captionLook === l.id} onClick={() => setCaptionLook(l.id)}><span className="art"><LookArt look={l} /></span><span>{l.label}</span></button>)}
              </div>
            </>
          )}
          {tab === 'Animations' && tiles(side, names(ANIMATIONS))}
          {tab === 'Shader FX' && tiles('shader', names(SHADERS))}
          {tab === 'LUTs' && tiles('lut', names(LUTS))}
          {tab === 'Transitions' && <>{tiles('gltransition', names(GL_TRANSITIONS))}<h4>Simple</h4>{tiles('transition', named(TRANSITIONS))}</>}
          {tab === 'Zoom' && tiles('zoom', names(ZOOMS))}
          {tab === 'Audio Effect' && tiles('sound', names(AUDIO_EFFECTS))}
          {tab === 'Audio Transitions' && tiles('audiofade', named(AUDIO_FADES))}
          {tab === 'Motion Graphics' && <>
            <div className="tiles">
              {MOTION.filter((m) => match(m.name)).map((m) => (
                <button key={m.name} className="tile" draggable onDragStart={(e) => e.dataTransfer.setData('stock', JSON.stringify({ motion: m.name }))} onClick={() => addMotion(m.name)} title={`Add ${m.name} at the playhead`}>
                  <span className="art motion">{m.layers.map((l, i) => <i key={i} className={`demo-${l.fx?.enter ?? 'fade'}`} style={{
                    left: `${(l.x! - l.w! / 2) * 100}%`, top: `${(l.y! - l.h! / 2) * 100}%`, width: `${l.w! * 100}%`, height: `${l.h! * 100}%`,
                    background: l.type === 'text' ? l.background ?? undefined : l.color, borderRadius: l.type === 'ellipse' ? '50%' : 0, color: l.color, fontSize: l.size! * 56, fontFamily: l.font,
                  }}>{l.text}</i>)}</span>
                  <span>{m.name}</span>
                </button>
              ))}
            </div>
            <h4>Templates</h4>
            <Gallery search={search} open={openTemplate} />
            <h4>Shapes</h4>
            <div className="chips-row">{SHAPES.map((type) => <button key={type} draggable onDragStart={(e) => e.dataTransfer.setData('stock', JSON.stringify({ graphic: { type, color: '#f26b2c', w: type === 'rect' ? 0.3 : 0.17 } }))} onClick={() => place({ type, color: '#f26b2c', w: type === 'rect' ? 0.3 : 0.17 })}>{type === 'rect' ? 'Rectangle' : type[0].toUpperCase() + type.slice(1)}</button>)}</div>
          </>}
        </div>
      </>}
      </div>
      {hover && <Zoomed at={hover} sample={sample} />}
    </div>
  )
}
