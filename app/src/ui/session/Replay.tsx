import { useEffect, useRef, useState } from 'preact/hooks'
import { momentAt } from '../../analysis/replay'
import { realName } from '../../circuits/findTrack'
import { listCircuits } from '../../db/repo'
import { fmtLapTime } from '../../domain/lapTime'
import type { LapTrace } from '../../domain/types'
import { readText, writeText } from '../../lib/store'
import { findLapVideo, onboardAvailable, onboardOn, setOnboard, type LapVideo } from '../../telemetry/onboard'
import { ReplayMap } from './ReplayMap'
import { Icon } from './replayParts'
import { CAMS, ReplayScene, type Cam } from './ReplayScene'
import { useLive } from './useLive'
import { useTrackFit } from './useTrackFit'

const SAT_KEY = 'racelife.replay.sat'
const savedSat = () => readText(SAT_KEY) !== '0' // puesto de serie: solo se quita si lo quitaste
const SPEEDS = [0.5, 1, 2, 4]

/** Repetición de una vuelta guardada: el coche por su trazada en 2D o 3D, con la referencia de fantasma y la cámara a bordo si se grabó. */
export function Replay({ lap, refLap, ms, setMs }: { lap: LapTrace; refLap?: LapTrace; ms: number; setMs: (v: number | ((old: number) => number)) => void }) {
  const [view, setView] = useState<'2D' | '3D'>('2D')
  const [cam, setCam] = useState<Cam>('far')
  const [rate, setRate] = useState(1)
  const [playing, setPlaying] = useState(false)
  const [broken, setBroken] = useState(false)
  const [video, setVideo] = useState<LapVideo & { url: string }>()
  const film = useRef<HTMLVideoElement>(null)
  const [big, setBig] = useState(false)
  const [camOn, setCamOn] = useState(true)
  const [losses, setLosses] = useState(false)
  const [recording, setRecording] = useState(onboardOn())
  const [sat, setSat] = useState(savedSat)
  const [query, setQuery] = useState<string>()
  const [marks, setMarks] = useState(true)
  const [follow, setFollow] = useState(true)
  const circuits = useLive(listCircuits)
  const circuit = circuits?.find((c) => c.id === lap.circuitId)
  const { geo, shown, shownRef, missing, busy, error, search } = useTrackFit(lap, refLap, circuit, sat)
  const toggleSat = () => {
    writeText(SAT_KEY, sat ? '0' : '1')
    setSat(!sat)
  }
  const now = useRef({ ms: 0, cam })
  now.current = { ms, cam }
  const total = lap.profile.t[lap.profile.t.length - 1] || lap.ms
  const m = momentAt(lap.profile, ms)

  useEffect(() => {
    let url: string | undefined, gone = false
    findLapVideo(lap.ms, lap.at).then((v) => {
      if (!v || gone) return
      url = URL.createObjectURL(v.blob)
      setVideo({ ...v, url })
    }, () => undefined)
    return () => {
      gone = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [lap.id])

  useEffect(() => {
    if (!playing) return
    let frame = 0, last = performance.now()
    const tick = (t: number) => {
      const dt = (t - last) * rate
      last = t
      setMs((v) => Math.min(total, v + dt))
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, rate, total])
  useEffect(() => {
    if (ms >= total) setPlaying(false)
  }, [ms, total])

  // el vídeo va a su aire y solo se recoloca si se separa del reloj de la repetición
  useEffect(() => {
    const v = film.current
    if (!v || !video) return
    const want = (video.offsetMs + ms) / 1000
    v.playbackRate = rate
    if (Math.abs(v.currentTime - want) > (playing ? 0.25 : 0.04)) v.currentTime = want
    if (playing && v.paused) void v.play().catch(() => undefined)
    if (!playing && !v.paused) v.pause()
  }, [ms, playing, rate, video, camOn])

  const toggle = () => {
    if (!playing && ms >= total) setMs(0)
    setPlaying(!playing)
  }

  const canRecord = onboardAvailable() && !video && !recording
  return (
    <div class="panel rp">
      <div class="rp-top">
        <div class="lb-tabs" role="group" aria-label="Vista">
          {(['2D', '3D'] as const).map((v) => <button type="button" key={v} aria-pressed={view === v} onClick={() => setView(v)}>{v}</button>)}
        </div>
        {view === '2D' && refLap && (
          <div class="lb-tabs" role="group" aria-label="Qué dice el color de la trazada">
            <button type="button" aria-pressed={!losses} onClick={() => setLosses(false)}>Pedales</button>
            <button type="button" aria-pressed={losses} onClick={() => setLosses(true)}>Pérdidas</button>
          </div>
        )}
        {view === '3D' && (
          <select aria-label="Cámara" value={cam} onChange={(e) => setCam((e.currentTarget as HTMLSelectElement).value as Cam)}>
            {(Object.keys(CAMS) as Cam[]).map((c) => <option value={c}>{CAMS[c]}</option>)}
          </select>
        )}
        <details class="rp-more" onFocusOut={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) e.currentTarget.open = false }}
          onKeyDown={(e) => { if (e.key === 'Escape') e.currentTarget.open = false }}>
          <summary aria-label="Opciones"><Icon name="more" /><span>Opciones</span></summary>
          <div>
            <label><input type="checkbox" checked={sat} onChange={toggleSat} />Foto de satélite</label>
            {view === '2D' && <>
              <label><input type="checkbox" checked={follow} onChange={() => setFollow(!follow)} />Seguir al coche</label>
              <label><input type="checkbox" checked={marks} onChange={() => setMarks(!marks)} />Puntos de frenada</label>
            </>}
            {video && <label><input type="checkbox" checked={camOn} onChange={() => setCamOn(!camOn)} />Cámara a bordo</label>}
            {canRecord && <button type="button" title="Graba tu pantalla principal mientras conduces, para verla junto a la repetición" onClick={() => { setOnboard(true); setRecording(true) }}>Grabar mis vueltas</button>}
            {recording && !video && onboardAvailable() && <small class="rp-nocam">Grabando vueltas · esta no tiene vídeo</small>}
          </div>
        </details>
      </div>
      {video && camOn && (
        <figure class={`rp-film${big ? ' big' : ''}`}>
          <video ref={film} src={video.url} muted playsInline aria-label="Cámara a bordo de la vuelta" />
          <button type="button" class="rp-big" aria-pressed={big} onClick={() => setBig(!big)}>{big ? 'Reducir' : 'Ampliar'}</button>
        </figure>
      )}
      {missing && circuit && (
        <form class="rp-note" onSubmit={(e) => { e.preventDefault(); void search(query ?? '') }}>
          {missing === 'trace' ? 'Me falta el trazado real de este circuito.' : 'Esta vuelta no encaja con el trazado que tengo de este circuito.'}
          <input type="text" aria-label="Nombre real del circuito" value={query ?? realName(circuit.name)} onInput={(e) => setQuery(e.currentTarget.value)} />
          <button type="submit" disabled={busy}>{busy ? 'Buscando…' : missing === 'fit' ? 'Buscarlo otra vez' : 'Buscarlo en el mapa'}</button>
          {error && <small>{error}</small>}
        </form>
      )}
      <div class="rp-stage">
        {view === '3D' && !broken
          ? <ReplayScene lap={shown} refLap={shownRef} geo={geo} state={now} onError={() => setBroken(true)} />
          : <ReplayMap lap={shown} refLap={shownRef} geo={geo} ms={ms} marks={marks} losses={losses} follow={follow} onPan={() => setFollow(false)} />}
        {geo && <small class="rp-credit">Imágenes: Esri, Maxar · trazado © OpenStreetMap</small>}
        <div class="rp-hud">
          <b>{Math.round(m.kmh)}<small>km/h</small></b>
          <b class="rp-gear">{m.gear > 0 ? m.gear : m.gear < 0 ? 'R' : 'N'}<small>marcha</small></b>
          <i class="gas"><u style={{ height: `${m.gas * 100}%` }} /></i>
          <i class="brake"><u style={{ height: `${m.brake * 100}%` }} /></i>
          <svg viewBox="-12 -12 24 24" style={{ transform: `rotate(${m.steer * 450}deg)` }} aria-hidden="true"><circle r="10" fill="none" stroke="currentColor" stroke-width="2.5" /><path d="M-10 0H10M0 0V10" stroke="currentColor" stroke-width="2.5" /></svg>
        </div>
      </div>
      <div class="rp-bar">
        <button type="button" onClick={() => { setPlaying(false); setMs(0) }} aria-label="Volver al principio"><Icon name="start" /></button>
        <button type="button" class="primary" onClick={toggle} aria-label={playing ? 'Pausa' : 'Ver vuelta'} title={playing ? 'Pausa' : 'Ver vuelta'}><Icon name={playing ? 'pause' : 'play'} /></button>
        <input type="range" min="0" max={total} step="10" value={ms} aria-label="Momento de la vuelta" onInput={(e) => setMs(Number((e.currentTarget as HTMLInputElement).value))} />
        <span class="rp-time">{fmtLapTime(Math.round(ms))}<span> / {fmtLapTime(total)}</span></span>
        <select aria-label="Velocidad de la repetición" value={rate} onChange={(e) => setRate(Number((e.currentTarget as HTMLSelectElement).value))}>
          {SPEEDS.map((s) => <option value={s}>{s}×</option>)}
        </select>
      </div>
    </div>
  )
}
