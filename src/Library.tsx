import { useEffect, useState } from 'react'
import MediaPool, { type PoolProps } from './MediaPool'
import Stock, { type StockProps } from './Stock'
import Transcript from './Transcript'

export { clock } from './MediaPool'

type Props = Omit<PoolProps, 'editSubs'> & StockProps & { importSrt(): void; hearing: { name: string; done: number }[]; t: number; seek(t: number): void; tab: { name: string; n: number } }

export default function Library(props: Props) {
  const [tab, setTab] = useState('Media Pool')
  // A menu command can ask for one of the tabs.
  useEffect(() => { if (props.tab.n) setTab(props.tab.name) }, [props.tab.n])
  const { project, t, seek, transcribe } = props
  return (
    <aside className="library">
      <div className="panel-head" role="tablist">
        {['Media Pool', 'Library', 'Transcript'].map((name) => <button key={name} role="tab" aria-selected={tab === name} onClick={() => setTab(name)}>{name}</button>)}
      </div>
      {tab === 'Media Pool' && <MediaPool {...props} editSubs={(subs) => {
        // The words are edited where they are read; subtitles still waiting in the pool go on the timeline first.
        const waiting = subs.filter((s) => s.on !== project.active && !s.id.startsWith('srt:'))
        if (waiting.length) props.addSubtitles(waiting)
        setTab('Transcript')
      }} />}
      {tab === 'Library' && <Stock {...props} />}
      {tab === 'Transcript' && <Transcript hearing={props.hearing} project={project} t={t} seek={seek} edit={props.edit} importSrt={props.importSrt} transcribe={() => transcribe(project.assets.filter((a) => a.hasAudio && !project.words[a.id]))} />}
    </aside>
  )
}
