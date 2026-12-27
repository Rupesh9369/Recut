// The one-click edits, as a menu beside Export.
import { useState } from 'react'
import { AudioLines, Clapperboard, Eraser, LoaderCircle, Scissors, Smartphone, Sparkles, Wand2 } from 'lucide-react'
import Menu from './Menu'

const HERE = 'Work on my open timeline with the recut tools: do not render or deliver a new video. '
const REPEATS = HERE + 'Clean up this timeline so it sounds natural: read it with timeline_words, then use cut_ranges to take out repeated words, false starts, retakes and filler that adds nothing. Keep meaning and natural phrasing, cut at word edges, and tell me what you removed.'
const SHORTS = 'Make the best shorts from the long video on this timeline with make_short (no rendering, no deliver). Read the whole transcript first (timeline_words, or transcribe_file on the file, whose times make_short takes). Pick 3 to 6 moments that stand on their own: 20 to 60 seconds, one clear idea, a finished ending, never starting or ending mid-sentence. Score each hook 0-100 on its first 3 seconds only: curiosity or a gap left open (30), a bold, surprising or useful claim (25), speaks to the viewer or their problem (20), makes sense with no context (15), no slow start or filler (10). Be strict: an ordinary opening is below 50. If a stronger sentence from the same moment can open the short, put it first and score that. Give the score as hook in make_short, with a short catchy name and a caption look that suits it. Then list them best first: score, why, and one better opening line or title for any under 75. Last, ask me whether to add B-roll to them.'
const BROLL = HERE + 'Add B-roll to this timeline. Read it with timeline_words. Pick the moments where a picture explains or lifts what is said, about one every 6 to 10 seconds, never over the first 2 seconds. For each, search_stock (videos, or images if none) with concrete words for what is being talked about, then add_stock with start at that word, duration 2 to 4, volume 0 and fill true. Then tell me what you placed where, with the credits. If stock search is not set up, say which key is missing.'

// Puts a request in the chat box for the user to read and send.
const toChat = (text: string) => dispatchEvent(new CustomEvent('recut:prompt', { detail: text }))

export default function SmartTools({ run, disabled }: { run(tool: string, args?: Record<string, unknown>): Promise<string>; disabled: boolean }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const item = (Icon: typeof Scissors, label: string, act: () => void) => (
    <button role="menuitem" onClick={() => { setAt(null); act() }}><Icon size={14} /> {label}</button>
  )
  const tool = (name: string, args?: Record<string, unknown>) => () => { setBusy(true); void run(name, args).finally(() => setBusy(false)) }
  return (
    <>
      <button className="smart-tools" title="Quick tools" disabled={disabled || busy} aria-haspopup="menu" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setAt({ x: r.left, y: r.bottom + 4 }) }}>
        {busy ? <LoaderCircle className="spin" /> : <Wand2 />} Tools
      </button>
      {at && (
        <Menu x={at.x} y={at.y} onClose={() => setAt(null)}>
          {item(Scissors, 'Remove silences', tool('remove_silences'))}
          {item(Eraser, 'Remove um / uh', tool('remove_fillers'))}
          {item(Sparkles, 'AI: remove repeats and retakes', () => toChat(REPEATS))}
          <hr />
          {item(Smartphone, 'Auto reframe to 9:16', tool('auto_reframe', { ratio: '9:16' }))}
          {item(Smartphone, 'Auto reframe to 1:1', tool('auto_reframe', { ratio: '1:1' }))}
          {item(Smartphone, 'Auto reframe to 16:9', tool('auto_reframe', { ratio: '16:9' }))}
          <hr />
          {item(AudioLines, 'Clean up the voice', tool('clean_voice'))}
          {item(Sparkles, 'AI: make shorts from this video', () => toChat(SHORTS))}
          {item(Clapperboard, 'AI: add B-roll', () => toChat(BROLL))}
        </Menu>
      )}
    </>
  )
}
