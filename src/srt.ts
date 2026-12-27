type Said = { text: string; start: number; end: number }

// Words into readable lines: a new line at a pause, a full stop or after ten words.
export function lines<T extends Said>(words: T[], most = 10, pause = 0.6): T[][] {
  const out: T[][] = []
  for (const w of [...words].sort((a, b) => a.start - b.start)) {
    const line = out.at(-1)
    const last = line?.at(-1)
    if (!last || line!.length >= most || w.start - last.end > pause || /[.?!।]$/.test(last.text)) out.push([w])
    else line!.push(w)
  }
  return out
}

export type CaptionFile = 'srt' | 'vtt' | 'txt'
export function captionFile(list: Said[][], kind: CaptionFile) {
  if (kind === 'txt') return list.map((l) => l.map((w) => w.text).join(' ')).join('\n') + '\n'
  const srt = toSrt(list)
  // WebVTT is SubRip with a header and a dot before the milliseconds.
  return kind === 'vtt' ? `WEBVTT\n\n${srt.replace(/(\d\d:\d\d:\d\d),(\d{3})/g, '$1.$2')}` : srt
}

export function toSrt(list: Said[][]) {
  const time = (s: number) => {
    const ms = Math.round(s * 1000)
    const two = (n: number) => String(n).padStart(2, '0')
    return `${two(Math.floor(ms / 3600000))}:${two(Math.floor(ms / 60000) % 60)}:${two(Math.floor(ms / 1000) % 60)},${String(ms % 1000).padStart(3, '0')}`
  }
  return list.map((l, i) => `${i + 1}\n${time(l[0].start)} --> ${time(l.at(-1)!.end)}\n${l.map((w) => w.text).join(' ')}\n`).join('\n')
}
