// Voiceover, camera and screen recording from the timeline toolbar.
import { useEffect, useRef, useState } from 'react'
import { Camera, ChevronDown, ChevronRight, Mic, Monitor, Square } from 'lucide-react'
import Menu from './Menu'

export type RecordKind = 'voice' | 'camera' | 'screen'
type Props = { done(kind: RecordKind, data: ArrayBuffer): void; status(text: string): void; starting(): void }

const saved = (key: string) => localStorage.getItem(key) ?? ''

export default function Record({ done, status, starting }: Props) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const [sub, setSub] = useState<'mic' | 'cam' | 'screen' | ''>('')
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [screens, setScreens] = useState<{ id: string; name: string }[]>([])
  const [mic, setMic] = useState(() => saved('record-mic'))
  const [cam, setCam] = useState(() => saved('record-cam'))
  const [countdown, setCountdown] = useState(() => saved('record-countdown') !== 'off')
  const [left, setLeft] = useState(0)
  const [live, setLive] = useState<{ kind: RecordKind; stream: MediaStream; seconds: number } | null>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const cancelled = useRef(false)
  const video = useRef<HTMLVideoElement>(null)

  useEffect(() => { if (menu) void navigator.mediaDevices.enumerateDevices().then(setDevices) }, [menu])
  useEffect(() => { if (video.current && live) video.current.srcObject = live.stream }, [live?.stream])
  useEffect(() => {
    if (!live) return
    const timer = setInterval(() => setLive((l) => l && { ...l, seconds: l.seconds + 1 }), 1000)
    return () => clearInterval(timer)
  }, [live?.stream])
  // Never leave a microphone or camera open behind a closed project.
  useEffect(() => () => { cancelled.current = true; recorder.current?.stream.getTracks().forEach((t) => t.stop()) }, [])

  const stop = () => recorder.current?.state === 'recording' && recorder.current.stop()

  const start = async (kind: RecordKind, screen?: string) => {
    setMenu(null)
    if (recorder.current || left) return
    cancelled.current = false
    const audio = mic ? { deviceId: { exact: mic } } : true
    let stream: MediaStream
    try {
      if (kind === 'screen') {
        await window.api.chooseScreen(screen!)
        stream = await navigator.mediaDevices.getDisplayMedia({ video: true })
        // The narration comes from the microphone, not from the computer's own sound.
        const voice = await navigator.mediaDevices.getUserMedia({ audio }).catch(() => null)
        voice?.getAudioTracks().forEach((t) => stream.addTrack(t))
      } else stream = await navigator.mediaDevices.getUserMedia({ audio, video: kind === 'camera' && (cam ? { deviceId: { exact: cam } } : true) })
    } catch (e) {
      return status(`Could not start recording: ${(e as Error).message}. Check the device and Windows privacy settings.`)
    }
    for (let i = countdown ? 3 : 0; i > 0 && !cancelled.current; i--) {
      setLeft(i)
      await new Promise((r) => setTimeout(r, 1000))
    }
    setLeft(0)
    if (cancelled.current) return stream.getTracks().forEach((t) => t.stop())
    const chunks: Blob[] = []
    const made = new MediaRecorder(stream)
    recorder.current = made
    made.ondataavailable = (e) => e.data.size && chunks.push(e.data)
    made.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop())
      recorder.current = null
      setLive(null)
      if (cancelled.current || !chunks.length) return
      done(kind, await new Blob(chunks).arrayBuffer())
    }
    // Ending the share from Windows ends the recording too.
    stream.getVideoTracks()[0]?.addEventListener('ended', stop)
    starting()
    made.start(1000)
    setLive({ kind, stream, seconds: 0 })
  }

  const openScreen = () => void window.api.screens().then((list) => {
    if (list.length === 1) return void start('screen', list[0].id)
    setScreens(list)
    setSub('screen')
  })
  const pick = (kind: 'audioinput' | 'videoinput', value: string, set: (v: string) => void, key: string) => (
    <div className="menu labels">
      {[{ deviceId: '', label: 'System default' }, ...devices.filter((d) => d.kind === kind && d.deviceId)].map((d, i) => (
        <button key={d.deviceId || i} role="menuitemradio" aria-checked={value === d.deviceId}
          onClick={() => { set(d.deviceId); localStorage.setItem(key, d.deviceId); setSub('') }}>{d.label || `Device ${i}`}{value === d.deviceId && <em />}</button>
      ))}
    </div>
  )
  const row = (name: 'mic' | 'cam', label: string, Icon: typeof Mic) => (
    <div className="submenu" onPointerEnter={() => setSub(name)} onPointerLeave={() => setSub('')}>
      <button role="menuitem" aria-haspopup="menu" aria-expanded={sub === name} onClick={() => setSub(name)}><Icon /> {label} <ChevronRight className="end" /></button>
      {sub === name && (name === 'mic' ? pick('audioinput', mic, setMic, 'record-mic') : pick('videoinput', cam, setCam, 'record-cam'))}
    </div>
  )

  return (
    <>
      {live || left
        ? <button className="recording" title="Stop recording" onClick={() => (live ? stop() : (cancelled.current = true))}><Square /> {left || `${Math.floor(live!.seconds / 60)}:${String(live!.seconds % 60).padStart(2, '0')}`}</button>
        : <span className="record">
            <button title="Record a voiceover at the playhead" aria-label="Record voiceover" onClick={() => void start('voice')}><Mic /></button>
            <button title="Recording options" aria-label="Recording options" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setSub(''); setMenu({ x: r.left - 30, y: r.top - 250 }) }}><ChevronDown /></button>
          </span>}
      {menu && (
        <Menu x={menu.x} y={menu.y} onClose={() => setMenu(null)}>
          <span className="hint">Record</span>
          <button role="menuitem" onClick={() => void start('voice')}><Mic /> Voiceover</button>
          <button role="menuitem" onClick={() => void start('camera')}><Camera /> Camera</button>
          <div className="submenu" onPointerLeave={() => setSub('')}>
            <button role="menuitem" onClick={openScreen}><Monitor /> Screen</button>
            {sub === 'screen' && <div className="menu labels">{screens.map((s) => <button key={s.id} role="menuitem" onClick={() => void start('screen', s.id)}>{s.name}</button>)}</div>}
          </div>
          <hr />
          {row('mic', 'Microphone', Mic)}
          {row('cam', 'Camera', Camera)}
          <hr />
          <button role="menuitemcheckbox" aria-checked={countdown} className="switch-row" onClick={() => { setCountdown(!countdown); localStorage.setItem('record-countdown', countdown ? 'off' : 'on') }}>3-second countdown <b /></button>
        </Menu>
      )}
      {!!left && <div className="countdown" role="status">{left}</div>}
      {live && live.kind !== 'voice' && <video ref={video} className="record-preview" autoPlay muted />}
    </>
  )
}
