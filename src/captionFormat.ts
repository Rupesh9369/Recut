// How captions are cut up on screen. The transcript itself stays word by word.
import { lines } from './srt.ts'

// `exact`: the user chose it, so it wins over a caption style's own count.
export type CaptionFormat = { mode: 'auto' | 'word' | 'count' | 'chars' | 'paragraph' | 'stair'; words: number; chars: number; exact?: boolean }
export const FORMATS: [CaptionFormat['mode'], string][] = [['auto', 'Automatic (as the style sets)'], ['word', 'Word by word'], ['count', 'A few words at a time'], ['chars', 'Lines with a character limit'], ['paragraph', 'Paragraph (whole sentence)'], ['stair', 'Stair steps']]

type Word = { text: string; start: number; end: number; row: number }

// A line from an .srt file is one entry; its time is shared out by length so the words can light up one by one.
export const apart = <T extends Word>(words: T[]): T[] => words.flatMap((w) => {
  const parts = w.text.trim().split(/\s+/)
  if (parts.length < 2) return [w]
  const per = (w.end - w.start) / parts.join('').length
  let at = w.start
  return parts.map((text) => ({ ...w, text, start: at, end: (at += per * text.length) }))
})

// The words of one layer, in time order, cut into the groups that show together.
export function groups<T extends Word>(words: T[], f: CaptionFormat): T[][] {
  const most = Math.max(1, Math.min(12, Math.round(f.words) || 2))
  if (f.mode === 'word' || f.mode === 'auto') return words.map((w) => [w])
  // Exactly that many words each; only a real silence starts the next one early.
  if (f.mode === 'count' || f.mode === 'stair') return [...words].sort((a, b) => a.start - b.start).reduce<T[][]>((out, w) => {
    const last = out.at(-1)
    if (last && last.length < most && w.start - last.at(-1)!.end <= 1) last.push(w)
    else out.push([w])
    return out
  }, [])
  if (f.mode === 'paragraph') return lines(words, 40, 1.2)
  const limit = Math.max(8, f.chars || 32)
  return lines(words, 100).flatMap((line) => line.reduce<T[][]>((out, w) => {
    const last = out.at(-1)
    if (last && [...last, w].map((x) => x.text).join(' ').length <= limit) last.push(w)
    else out.push([w])
    return out
  }, []))
}

const wrap = (words: string[], limit: number) => words.reduce<string[]>((out, w) => {
  if (out.length && `${out.at(-1)} ${w}`.length <= limit) out[out.length - 1] += ` ${w}`
  else out.push(w)
  return out
}, []).join('\n')

const gap = (n: number) => '\u00a0'.repeat(n)

// Plain captions (no look chosen) as the pieces of text to show. `keys` are the words each piece stands for.
export function shownAs<T extends Word & { asset: string; index: number }>(list: T[], f: CaptionFormat | undefined) {
  const key = (w: T) => `${w.asset}:${w.index}`
  if (!f || f.mode === 'word' || f.mode === 'auto') return list.map((w) => ({ ...w, keys: [key(w)] }))
  const single = apart(list)
  return [...new Set(single.map((w) => w.row))].flatMap((row) => groups(single.filter((w) => w.row === row), f).flatMap((g) => {
    const keys = [...new Set(g.map(key))]
    if (f.mode !== 'stair') {
      const said = g.map((w) => w.text)
      return [{ ...g[0], end: g.at(-1)!.end, text: f.mode === 'paragraph' ? wrap(said, 32) : said.join(' '), keys }]
    }
    // One more step appears with each word; the others keep their place so nothing jumps.
    return g.map((w, i) => ({
      ...g[0], start: w.start, end: g[i + 1]?.start ?? w.end, keys,
      text: g.map((x, k) => (k <= i ? gap(k * 4) + x.text + gap((g.length - 1 - k) * 4) : gap(1))).join('\n'),
    }))
  })).sort((a, b) => a.start - b.start)
}
