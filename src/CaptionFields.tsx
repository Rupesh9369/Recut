import { FORMATS, type CaptionFormat } from './captionFormat'

export const FORMAT: CaptionFormat = { mode: 'auto', words: 2, chars: 32 }

export default function FormatFields({ value, set }: { value: CaptionFormat; set(v: CaptionFormat): void }) {
  return (
    <>
      <label>Captions as
        <select aria-label="Caption format" value={value.mode} onChange={(e) => set({ ...value, mode: e.target.value as CaptionFormat['mode'] })}>
          {FORMATS.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
        </select>
      </label>
      {(value.mode === 'count' || value.mode === 'stair') && <label>{value.mode === 'stair' ? 'Steps' : 'Words'}<input type="number" min={1} max={12} value={value.words || ''} onChange={(e) => set({ ...value, words: +e.target.value })} /></label>}
      {value.mode === 'chars' && <label>Characters<input type="number" min={8} max={80} value={value.chars || ''} onChange={(e) => set({ ...value, chars: +e.target.value })} /></label>}
    </>
  )
}
