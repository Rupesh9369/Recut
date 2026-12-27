import { useEffect, useRef, useState } from 'react'
import { ENGINES, LANGUAGES, type Config, type Engine, type Model } from './Settings'
import FormatFields, { FORMAT } from './CaptionFields'
import type { CaptionFormat } from './captionFormat'

export type TranscribeOptions = { translate: boolean; captions: boolean; format: CaptionFormat }

// Asked before every transcription from the screen: the language, what to write, and whether to show captions.
export default function TranscribeAsk({ files, format: now, openSettings, start, onClose }: { files: string[]; format?: CaptionFormat; openSettings(): void; start(options: TranscribeOptions): void; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [config, setConfig] = useState<Config | null>(null)
  const [language, setLanguage] = useState('hindi')
  const [translate, setTranslate] = useState(false)
  const [captions, setCaptions] = useState(true)
  const [format, setFormat] = useState<CaptionFormat>(now?.exact ? now : FORMAT)
  const [models, setModels] = useState<Model[]>([])
  useEffect(() => {
    dialog.current!.showModal()
    void window.api.models().then((all) => setModels(all.filter((m) => m.ready)))
    void window.api.settings().then((c) => { setConfig(c); setLanguage(c.language) })
  }, [])
  const local = !config || config.engine === 'local' || translate // translating is done on this computer
  const english = local && !!config?.model.endsWith('.en') // an English-only model
  return (
    <dialog ref={dialog} className="sequence" onClose={onClose}>
      <form onSubmit={(e) => {
        e.preventDefault()
        void window.api.setSettings(english ? {} : { language }).then(() => { start({ translate: !english && translate, captions, format }); onClose() })
      }}>
        <h2>Transcribe</h2>
        <p className="hint">{files.join(', ')}</p>
        <label>Transcribed by
          <select value={config?.engine ?? 'local'} onChange={(e) => void window.api.setSettings({ engine: e.target.value as Engine }).then(setConfig)}>
            {ENGINES.map(([id, name]) => <option key={id} value={id} disabled={id !== 'local' && !config?.[id]}>{name}{id !== 'local' && !config?.[id] ? ' (add its key in Settings)' : ''}</option>)}
          </select>
        </label>
        {local && <label>Model
          <span><select aria-label="Model" value={config?.model ?? ''} onChange={(e) => void window.api.setSettings({ model: e.target.value }).then(setConfig)}>
            {!models.some((m) => m.name === config?.model) && <option value={config?.model ?? ''}>None downloaded</option>}
            {models.map((m) => <option key={m.name} value={m.name}>{m.name}{m.name.endsWith('.en') ? ' (English only)' : ''}</option>)}
          </select><button type="button" onClick={openSettings}>Get more</button></span>
        </label>}
        <label>Spoken language
          <select autoFocus disabled={english} value={english ? 'english' : language} onChange={(e) => setLanguage(e.target.value)}>
            {LANGUAGES.map((l) => <option key={l} value={l}>{l[0].toUpperCase() + l.slice(1)}</option>)}
          </select>
        </label>
        <label>Write it in
          <select disabled={english || language === 'english'} value={translate ? 'english' : 'same'} onChange={(e) => setTranslate(e.target.value === 'english')}>
            <option value="same">The spoken language</option>
            <option value="english">English (translate)</option>
          </select>
        </label>
        <label>Captions<span><input type="checkbox" style={{ width: 'auto' }} checked={captions} onChange={(e) => setCaptions(e.target.checked)} /> Show on the video</span></label>
        <FormatFields value={format} set={setFormat} />
        {english && <p className="hint">This model understands English only. For other languages pick or get one without “.en” above.</p>}
        <footer>
          <button type="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="export" disabled={!config}>Transcribe</button>
        </footer>
      </form>
    </dialog>
  )
}
