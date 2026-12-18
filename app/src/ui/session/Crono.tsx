import { useEffect, useRef, useState } from 'preact/hooks'
import { deleteActivity, getMeta, listActivities, listAllLapTraces, listCircuits, listVehicles, saveActivity, saveCircuit, saveLapTrace, setMeta } from '../../db/repo'
import { createLapTimer, toLatLon, toLocal, toVbo, type Gate, type GpsLap, type LiveLap, type Mode } from '../../domain/gpsLap'
import { fmtLapTime } from '../../domain/lapTime'
import { sessionRows, sessionStats } from '../../domain/session'
import type { Activity, Circuit, LapTrace, Vehicle } from '../../domain/types'
import { haversineKm, type LatLon } from '../../lib/geo'
import { fmtDate } from '../../lib/format'
import { GPS_NOTE, recordGpsLap } from '../../telemetry/record'
import { fitPath, fmtDelta, Replay, saveFile, shareCard, startCamera, TraceAdjust, videoName, VideoStudio, type Hud } from './CronoTools'
import { useLive } from './useLive'

const NEW = 'nuevo'
const NEAR_KM = 2
type Gates = { start?: Gate; finish?: Gate }

const carName = (v?: Vehicle) => (v ? `${v.make} ${v.model}` : 'Coche')

/** Meta por defecto de un circuito cerrado con mapa: su primer punto. Vale en cualquier sentido de marcha. */
function gateFromTrace(trace: LatLon[]): Gate | undefined {
  const [lat, lon] = trace[0]
  const next = trace.map((p) => toLocal(trace[0], p[0], p[1])).find((p) => Math.hypot(p.x, p.z) > 5)
  return next && { lat, lon, heading: Math.atan2(next.z, next.x), anyWay: true }
}

/** Sección «Crono GPS»: cronómetro de vueltas para tu coche real con el GPS del móvil. */
export function Crono() {
  const vehicles = useLive(listVehicles)
  const circuits = useLive(listCircuits)
  const activities = useLive(listActivities)
  const traces = useLive(listAllLapTraces)
  const [vehicleId, setVehicleId] = useState<string>()
  const [circuitId, setCircuitId] = useState<string>()
  const [newName, setNewName] = useState('')
  const [mode, setMode] = useState<Mode>('loop')
  const [gates, setGates] = useState<Gates>({})
  const [here, setHere] = useState<LatLon>()
  const [drive, setDrive] = useState<{ vehicle: Vehicle; circuit?: Circuit; name: string; mode: Mode; gates: Gates; reference?: LapTrace }>()
  const [openId, setOpenId] = useState<string>()

  // dónde estás, para proponer el circuito en el que estás
  useEffect(() => {
    navigator.geolocation?.getCurrentPosition((p) => setHere([p.coords.latitude, p.coords.longitude]), () => undefined, { maximumAge: 60000, timeout: 8000 })
  }, [])

  const real = vehicles?.filter((v) => v.type === 'real') ?? []
  const tracks = circuits?.filter((c) => !c.sim) ?? []
  const sessions = (activities ?? []).filter((a) => a.notes === GPS_NOTE && a.lapTimes?.length).sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt)
  const nearest = here && tracks
    .flatMap((c) => (c.trace?.length ? [{ c, km: Math.min(...c.trace.map((p) => haversineKm(here, p))) }] : []))
    .filter((x) => x.km < NEAR_KM)
    .sort((a, b) => a.km - b.km)[0]?.c
  const vehicle = real.find((v) => v.id === vehicleId) ?? real.find((v) => v.id === sessions[0]?.vehicleId) ?? real[0]
  const chosen = circuitId ?? nearest?.id ?? sessions[0]?.circuitId ?? NEW
  const circuit = tracks.find((c) => c.id === chosen)
  const best = (traces ?? []).filter((t) => t.profile.origin && t.circuitId === circuit?.id && t.vehicleId === vehicle?.id).sort((a, b) => a.ms - b.ms)[0]

  useEffect(() => {
    let gone = false
    setGates({})
    if (!circuit) return
    if (circuit.kind === 'stage') setMode('sprint')
    void getMeta<Gates>(`gate:${circuit.id}`).then((g) => !gone && setGates(g ?? {}))
    return () => {
      gone = true
    }
  }, [circuit?.id])

  if (!vehicles || !circuits || !activities || !traces) return null

  if (drive) {
    return (
      <Drive
        {...drive}
        onEnd={(id) => {
          setDrive(undefined)
          setOpenId(id)
          if (id) setCircuitId(undefined)
        }}
      />
    )
  }

  const open = sessions.find((a) => a.id === openId)
  if (open) return <SessionView act={open} circuits={circuits} vehicles={vehicles} traces={traces} onBack={() => setOpenId(undefined)} />

  const name = circuit?.name ?? newName.trim()
  const ready = !!vehicle && !!name

  function start() {
    const fallback = mode === 'loop' && circuit?.trace ? gateFromTrace(circuit.trace) : undefined
    setDrive({ vehicle: vehicle!, circuit, name, mode, gates: { start: gates.start ?? fallback, finish: gates.finish }, reference: best })
  }

  return (
    <section class="crono">
      <header class="bar"><h1>Crono GPS</h1></header>

      <div class="panel crono-setup">
        {real.length === 0 ? (
          <p class="empty-state">El cronómetro es para tu coche real. Añade uno en el <a href="#/garaje">Garaje</a>.</p>
        ) : (
          <>
            <label class="field">Coche
              <select value={vehicle?.id} onChange={(e) => setVehicleId((e.currentTarget as HTMLSelectElement).value)}>
                {real.map((v) => <option value={v.id}>{carName(v)}</option>)}
              </select>
            </label>
            <label class="field">Circuito
              <select value={chosen} onChange={(e) => setCircuitId((e.currentTarget as HTMLSelectElement).value)}>
                <option value={NEW}>＋ Circuito nuevo</option>
                {tracks.map((c) => <option value={c.id}>{c.name}{c.id === nearest?.id ? ' · estás aquí' : ''}</option>)}
              </select>
            </label>
            {!circuit && (
              <label class="field">Nombre del circuito
                <input value={newName} maxLength={80} placeholder="Jarama, karting de tu pueblo…" onInput={(e) => setNewName((e.currentTarget as HTMLInputElement).value)} />
              </label>
            )}
            <div class="actions" role="group" aria-label="Tipo de recorrido">
              <button type="button" class={mode === 'loop' ? 'primary' : ''} aria-pressed={mode === 'loop'} onClick={() => setMode('loop')}>Vueltas</button>
              <button type="button" class={mode === 'sprint' ? 'primary' : ''} aria-pressed={mode === 'sprint'} onClick={() => setMode('sprint')}>Tramo (salida y final)</button>
            </div>
            <dl class="crono-ready">
              <div><dt>Tu récord aquí</dt><dd>{best ? fmtLapTime(best.ms) : '—'}</dd></div>
              <div><dt>{mode === 'loop' ? 'Línea de meta' : 'Salida y final'}</dt><dd>{gates.start && (mode === 'loop' || gates.finish) ? 'Guardada' : mode === 'loop' && circuit?.trace ? 'La del mapa' : 'Se marca en pista'}</dd></div>
            </dl>
            {(gates.start || gates.finish) && circuit && (
              <button type="button" class="chip" onClick={() => void setMeta(`gate:${circuit.id}`, {}).then(() => setGates({}))}>Borrar la meta guardada</button>
            )}
            <button type="button" class="primary crono-go" disabled={!ready} onClick={start}>Empezar</button>
            <p class="muted">Sujeta el móvil en un soporte y no toques nada en marcha. El GPS del móvil lee más o menos una vez por segundo: los tiempos son orientativos (unas décimas), no de cronometraje oficial.</p>
          </>
        )}
      </div>

      <h2 class="section-title">Tus tandas</h2>
      {sessions.length === 0 ? (
        <p class="empty-state">Aún no hay tandas. Cada vuelta se guarda sola al cruzar la meta.</p>
      ) : (
        <ul class="crono-list">
          {sessions.map((a) => (
            <li key={a.id}>
              <button type="button" onClick={() => setOpenId(a.id)}>
                <b>{a.name ?? circuits.find((c) => c.id === a.circuitId)?.name ?? 'Circuito'}</b>
                <span>{fmtDate(a.date)} · {carName(vehicles.find((v) => v.id === a.vehicleId))} · {a.lapTimes!.length} {a.lapTimes!.length === 1 ? 'vuelta' : 'vueltas'}</span>
                <em>{fmtLapTime(Math.min(...a.lapTimes!))}</em>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

interface DriveProps {
  vehicle: Vehicle
  circuit?: Circuit
  name: string
  mode: Mode
  gates: Gates
  /** tu mejor vuelta guardada (no puede llamarse `ref`: Preact se queda con ese nombre) */
  reference?: LapTrace
  onEnd: (activityId?: string) => void
}

/** La pantalla de conducción: tiempo, diferencia, velocidad, mapa y fuerzas G, a pantalla completa. */
function Drive(props: DriveProps) {
  const { vehicle, name, mode, onEnd } = props
  const [timer] = useState(() => createLapTimer({ mode, ...props.gates, ref: props.reference?.profile }))
  const [live, setLive] = useState<LiveLap>(timer.state())
  const [, setTick] = useState(0)
  const [laps, setLaps] = useState<GpsLap[]>([])
  const [accuracy, setAccuracy] = useState<number>()
  const [flash, setFlash] = useState<GpsLap>()
  const [camera, setCamera] = useState<'off' | 'starting' | 'on'>('off')
  const [both, setBoth] = useState(false)
  const [video, setVideo] = useState<Blob>()
  const [finished, setFinished] = useState(false)
  const [error, setError] = useState('')
  const trail = useRef<{ x: number; z: number }[]>([])
  const watch = useRef<number | undefined>(undefined)
  const saving = useRef(Promise.resolve())
  const circuit = useRef(props.circuit)
  const activity = useRef<Activity | undefined>(undefined)
  const bestMs = useRef(props.reference?.ms)
  const rec = useRef<Awaited<ReturnType<typeof startCamera>> | undefined>(undefined)
  const hud = useRef<Hud>({ kmh: 0, lapMs: 0, lapNo: 1, gLat: 0, gLon: 0 })

  const stopGps = () => {
    if (watch.current !== undefined) navigator.geolocation.clearWatch(watch.current)
    watch.current = undefined
  }

  useEffect(() => {
    let lock: WakeLockSentinel | undefined
    const awake = () => document.visibilityState === 'visible' && void navigator.wakeLock?.request('screen').then((l) => (lock = l)).catch(() => undefined)
    awake()
    document.addEventListener('visibilitychange', awake)
    const clock = setInterval(() => setTick((n) => n + 1), 100)

    if (!navigator.geolocation) setError('Este dispositivo no tiene GPS disponible.')
    else {
      watch.current = navigator.geolocation.watchPosition(
        (pos) => {
          const c = pos.coords
          setAccuracy(Math.round(c.accuracy))
          const { lap } = timer.push({ lat: c.latitude, lon: c.longitude, ts: pos.timestamp, speed: c.speed, accuracy: c.accuracy })
          const state = timer.state()
          setLive(state)
          if (state.pos) trail.current = [...trail.current.slice(-600), state.pos]
          if (!lap) return
          setLaps((l) => [...l, lap])
          setFlash(lap)
          setTimeout(() => setFlash((f) => (f === lap ? undefined : f)), 6000)
          if (bestMs.current === undefined || lap.ms < bestMs.current) {
            bestMs.current = lap.ms
            timer.setRef(lap.profile)
          }
          // se guarda en fila: dos vueltas seguidas no pueden pisarse
          saving.current = saving.current
            .then(async () => {
              circuit.current ??= await saveCircuit({ name, kind: mode === 'sprint' ? 'stage' : 'circuit' })
              activity.current = await recordGpsLap({ vehicleId: vehicle.id, circuit: circuit.current, open: activity.current, lap })
              await setMeta(`gate:${circuit.current.id}`, timer.gates())
            })
            .catch((e: unknown) => setError(e instanceof Error ? e.message : 'No se pudo guardar la vuelta.'))
        },
        (e) => setError(e.code === e.PERMISSION_DENIED ? 'Permite la ubicación para esta app y vuelve a empezar.' : 'No se pudo leer el GPS.'),
        { enableHighAccuracy: true, maximumAge: 0 },
      )
    }
    return () => {
      stopGps()
      rec.current?.release()
      clearInterval(clock)
      document.removeEventListener('visibilitychange', awake)
      void lock?.release().catch(() => undefined)
    }
  }, [])

  const lapMs = live.running && live.startTs !== undefined ? Math.max(0, Date.now() - live.startTs) : 0
  const ref = props.reference?.profile
  const points = ref ? { x: ref.x, z: ref.z } : { x: trail.current.map((p) => p.x), z: trail.current.map((p) => p.z) }
  const map = points.x.length > 1 ? fitPath(points.x, points.z) : undefined
  // la referencia está en sus metros: la posición actual se pasa a ellos
  const origin = timer.origin()
  const off = ref?.origin && origin ? toLocal(ref.origin, origin[0], origin[1]) : { x: 0, z: 0 }
  const dot = map && live.pos ? map.to(live.pos.x + off.x, live.pos.z + off.z) : undefined
  hud.current = { kmh: live.kmh, lapMs, lapNo: live.lapNo, deltaMs: live.deltaMs, gLat: live.gLat, gLon: live.gLon, path: map?.path, dot }

  async function toggleCamera() {
    if (camera === 'on') {
      const r = rec.current!
      rec.current = undefined
      setCamera('off')
      setVideo(await r.stop())
      return
    }
    setCamera('starting')
    try {
      rec.current = await startCamera(() => hud.current, both)
      setCamera('on')
      if (both && !rec.current.dual) setError('Este móvil no deja usar las dos cámaras a la vez: grabo solo con la de atrás.')
    } catch {
      setCamera('off')
      setError('No se pudo abrir la cámara: permite el acceso y vuelve a probar.')
    }
  }

  async function end() {
    stopGps()
    if (camera === 'on') await toggleCamera()
    await saving.current
    setFinished(true)
  }

  const bestRun = laps.length ? Math.min(...laps.map((l) => l.ms)) : undefined
  const clampG = (v: number) => Math.max(-1.4, Math.min(1.4, v)) / 1.4

  if (finished) {
    return (
      <div class="crono-hud done" role="dialog" aria-label="Fin de la tanda">
        <h2>Tanda terminada</h2>
        <p class="crono-time">{bestRun ? fmtLapTime(bestRun) : '—'}</p>
        <p>{laps.length ? `${laps.length} ${laps.length === 1 ? 'vuelta guardada' : 'vueltas guardadas'}` : 'No se ha completado ninguna vuelta.'}</p>
        {error && <p class="errors" role="alert">{error}</p>}
        <div class="actions">
          {video && <button type="button" onClick={() => void saveFile(videoName(video.type), video)}>Guardar vídeo</button>}
          <button type="button" class="primary" onClick={() => onEnd(activity.current?.id)}>{activity.current ? 'Ver la tanda' : 'Cerrar'}</button>
        </div>
      </div>
    )
  }

  const need = !live.hasStart ? 'start' : mode === 'sprint' && !live.hasFinish ? 'finish' : undefined

  return (
    <div class="crono-hud" role="dialog" aria-label="Cronómetro en marcha">
      <header>
        <b>{name}</b>
        <span>{accuracy === undefined ? 'Buscando GPS…' : accuracy > 30 ? `GPS flojo (±${accuracy} m)` : `GPS ±${accuracy} m`}</span>
      </header>
      {error && <p class="errors" role="alert">{error}</p>}

      <p class="crono-lapno">{live.running ? `Vuelta ${live.lapNo}` : need === 'start' ? 'Marca la salida' : 'Esperando la salida'}</p>
      <p class="crono-time">{fmtLapTime(flash ? flash.ms : Math.floor(lapMs))}</p>
      <p class={`crono-delta${live.deltaMs === undefined ? '' : live.deltaMs > 0 ? ' slow' : ' fast'}`}>{live.deltaMs === undefined ? '—' : fmtDelta(live.deltaMs)}</p>

      <dl class="crono-nums">
        <div><dt>km/h</dt><dd>{Math.round(live.kmh)}</dd></div>
        <div><dt>Última</dt><dd>{laps.length ? fmtLapTime(laps[laps.length - 1].ms) : '—'}</dd></div>
        <div><dt>Mejor</dt><dd>{bestMs.current ? fmtLapTime(bestMs.current) : '—'}</dd></div>
      </dl>

      <div class="crono-gauges">
        <svg viewBox="-8 -8 116 116" role="img" aria-label="Mapa">
          {map && <path class="road" d={map.path.map(([x, y], i) => `${i ? 'L' : 'M'}${(x * 100).toFixed(1)} ${(y * 100).toFixed(1)}`).join(' ')} />}
          {dot && <circle class="car a" r="5" cx={dot[0] * 100} cy={dot[1] * 100} />}
        </svg>
        <svg viewBox="-50 -50 100 100" role="img" aria-label={`Fuerzas G: ${Math.abs(live.gLon).toFixed(1)} en frenada o aceleración, ${Math.abs(live.gLat).toFixed(1)} en curva`}>
          <circle class="ring" r="46" />
          <circle class="ring" r="23" />
          <path class="ring" d="M-46 0H46M0 -46V46" />
          <circle class="car b" r="6" cx={clampG(live.gLat) * 44} cy={clampG(live.gLon) * 44} />
        </svg>
      </div>

      <div class="actions">
        {need
          ? <button type="button" class="primary" disabled={accuracy === undefined} onClick={() => { timer.mark(need); setLive(timer.state()) }}>{need === 'finish' ? 'Final aquí' : mode === 'sprint' ? 'Salida aquí' : 'Meta aquí'}</button>
          : <button type="button" onClick={() => { timer.mark('start'); setLive(timer.state()) }}>{mode === 'sprint' ? 'Mover salida aquí' : 'Mover meta aquí'}</button>}
        <button type="button" disabled={camera === 'starting'} aria-pressed={camera === 'on'} onClick={() => void toggleCamera()}>{camera === 'on' ? '● Parar vídeo' : 'Grabar vídeo'}</button>
        {camera === 'off' && <button type="button" aria-pressed={both} onClick={() => setBoth((v) => !v)}>{both ? '✓ Con tu cara' : 'Con tu cara'}</button>}
        {video && camera === 'off' && <button type="button" onClick={() => void saveFile(videoName(video.type), video)}>Guardar vídeo</button>}
        <button type="button" class="crono-stop" onClick={() => void end()}>Terminar</button>
      </div>
    </div>
  )
}

/** Una tanda guardada: vueltas y sectores, repetición en el mapa, vídeo, tarjeta y exportación. */
function SessionView({ act, circuits, vehicles, traces, onBack }: { act: Activity; circuits: Circuit[]; vehicles: Vehicle[]; traces: LapTrace[]; onBack: () => void }) {
  const [tool, setTool] = useState<'replay' | 'video' | 'adjust'>()
  const [videoLap, setVideoLap] = useState<string>()
  const [error, setError] = useState('')
  const circuit = circuits.find((c) => c.id === act.circuitId)
  const car = vehicles.find((v) => v.id === act.vehicleId)
  const rows = sessionRows(act)
  const stats = sessionStats(act)
  const gps = traces.filter((t) => t.profile.origin)
  const mine = gps.filter((t) => t.activityId === act.id).sort((a, b) => a.ms - b.ms)
  // para comparar también valen las mejores vueltas de otros días en el mismo circuito
  const comparable = [...mine, ...gps.filter((t) => t.activityId !== act.id && t.circuitId === act.circuitId).sort((a, b) => a.ms - b.ms)]
  const lap = mine.find((t) => t.id === videoLap) ?? mine[0]
  const name = act.name ?? circuit?.name ?? 'Circuito'
  // contra qué se encaja la línea: el mapa del circuito o, si no tiene, tu mejor vuelta de otro día
  const other = comparable.find((t) => t.activityId !== act.id)
  const guide: LatLon[] | undefined = circuit?.trace?.length
    ? circuit.trace
    : other && other.profile.x.map((x, i) => toLatLon(other.profile.origin!, x, other.profile.z[i]))
  const [renaming, setRenaming] = useState<string>()

  async function rename(e: Event) {
    e.preventDefault()
    const { updatedAt: _, name: __, ...rest } = act
    const next = renaming?.trim()
    try {
      await saveActivity(next ? { ...rest, name: next } : rest)
      setRenaming(undefined)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar el nombre.')
    }
  }
  async function remove() {
    if (!confirm(`¿Borrar la tanda «${name}» del ${fmtDate(act.date)}? Se borran sus ${rows.length} vueltas y no se puede deshacer.`)) return
    await deleteActivity(act.id)
    onBack()
  }

  async function card() {
    try {
      await saveFile(`mejor-vuelta-${act.date}.png`, await shareCard({ circuit: name, car: carName(car), date: act.date, lap: mine[0], laps: rows.length, maxKmh: act.maxKmh, sectors: rows.find((r) => r.best)?.sectors ?? [] }))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo crear la tarjeta.')
    }
  }
  const vbo = () => void saveFile(`tanda-${act.date}.vbo`, new Blob([toVbo([...mine].sort((a, b) => a.at - b.at).map((t) => ({ profile: t.profile, startedAt: t.at - t.ms })))], { type: 'text/plain' }))

  return (
    <section class="crono">
      <header class="bar">
        <h1>{name}</h1>
        <div class="bar-actions"><button type="button" onClick={onBack}>← Volver</button></div>
      </header>
      <p class="muted">{fmtDate(act.date)} · {carName(car)}{act.name && circuit ? ` · ${circuit.name}` : ''}</p>
      {renaming === undefined ? (
        <div class="actions">
          <button type="button" class="chip" onClick={() => setRenaming(act.name ?? '')}>Cambiar nombre</button>
          <button type="button" class="chip" onClick={() => void remove()}>Borrar tanda</button>
        </div>
      ) : (
        <form class="actions" onSubmit={(e) => void rename(e)}>
          <label class="field">Nombre de la tanda
            <input value={renaming} maxLength={60} placeholder={circuit?.name ?? 'Tanda de la mañana'} autoFocus onInput={(e) => setRenaming((e.currentTarget as HTMLInputElement).value)} />
          </label>
          <button type="submit" class="primary">Guardar</button>
          <button type="button" onClick={() => setRenaming(undefined)}>Cancelar</button>
        </form>
      )}
      <dl class="crono-nums">
        <div><dt>Mejor</dt><dd>{stats.bestMs ? fmtLapTime(stats.bestMs) : '—'}</dd></div>
        <div><dt>Óptima</dt><dd>{stats.optimalMs ? fmtLapTime(stats.optimalMs) : '—'}</dd></div>
        <div><dt>Vel. máx.</dt><dd>{act.maxKmh ? `${Math.round(act.maxKmh)}` : '—'}</dd></div>
      </dl>
      <div class="panel table-wrap lap-table">
        <table>
          <thead><tr><th>Vuelta</th><th>S1</th><th>S2</th><th>S3</th><th>Tiempo</th><th>Dif.</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.lap} class={r.best ? 'best' : ''}>
                <td>{r.lap}</td>
                {[0, 1, 2].map((i) => <td class={r.bestSector[i] ? 'sec-best' : 'sec'}>{r.sectors[i] !== undefined ? (r.sectors[i] / 1000).toFixed(2).replace('.', ',') : '—'}</td>)}
                <td>{fmtLapTime(r.ms)}</td>
                <td class="gap">{r.deltaMs === 0 ? '—' : fmtDelta(r.deltaMs)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {mine.length === 0 ? (
        <p class="muted">Las trazas de esta tanda no están aquí: se quedan en el móvil con el que rodaste, y de cada coche y circuito solo se guardan las 3 mejores vueltas y la última.</p>
      ) : (
        <>
          <div class="actions">
            <button type="button" class={tool === 'replay' ? 'primary' : ''} aria-pressed={tool === 'replay'} onClick={() => setTool(tool === 'replay' ? undefined : 'replay')}>Repetición</button>
            <button type="button" class={tool === 'video' ? 'primary' : ''} aria-pressed={tool === 'video'} onClick={() => setTool(tool === 'video' ? undefined : 'video')}>Vídeo con datos</button>
            {guide && <button type="button" class={tool === 'adjust' ? 'primary' : ''} aria-pressed={tool === 'adjust'} onClick={() => setTool(tool === 'adjust' ? undefined : 'adjust')}>Ajustar línea</button>}
            <a class="button" href="#/herramientas/telemetria">Analizar vueltas</a>
            <button type="button" onClick={() => void card()}>Compartir tarjeta</button>
            <button type="button" onClick={vbo}>Exportar .vbo</button>
          </div>
          {error && <p class="errors" role="alert">{error}</p>}
          {tool === 'replay' && <div class="panel"><Replay laps={comparable} /></div>}
          {tool === 'adjust' && guide && (
            <div class="panel">
              <TraceAdjust laps={mine} guide={guide} onSave={async (moved) => { for (const t of moved) await saveLapTrace(t) }} />
            </div>
          )}
          {tool === 'video' && lap && (
            <div class="panel">
              <label class="field">Vuelta
                <select value={lap.id} onChange={(e) => setVideoLap((e.currentTarget as HTMLSelectElement).value)}>
                  {mine.map((t) => <option value={t.id}>{`Vuelta ${t.lap} · ${fmtLapTime(t.ms)}`}</option>)}
                </select>
              </label>
              <VideoStudio key={lap.id} lap={lap} />
            </div>
          )}
        </>
      )}
    </section>
  )
}
