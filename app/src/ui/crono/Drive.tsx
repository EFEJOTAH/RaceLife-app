import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { saveCircuit, setMeta } from '../../db/repo'
import { createLapTimer, toLocal, type Gate, type GpsLap, type LiveLap, type Mode } from '../../domain/gpsLap'
import { fmtLapTime } from '../../domain/lapTime'
import type { Activity, Circuit, LapTrace, Vehicle } from '../../domain/types'
import { shareOrDownload } from '../../lib/download'
import { recordGpsLap } from '../../telemetry/record'
import { useWakeLock } from '../shared/useWakeLock'
import { startCamera, videoName } from './camera'
import { fitPath, fmtDelta, svgLine, type Hud } from './draw'

/** Las líneas que cronometran, guardadas por circuito. */
export type Gates = { start?: Gate; finish?: Gate }
export const gateKey = (circuitId: string) => `gate:${circuitId}`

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
export function Drive(props: DriveProps) {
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

  useWakeLock(!finished)

  const stopGps = () => {
    if (watch.current !== undefined) navigator.geolocation.clearWatch(watch.current)
    watch.current = undefined
  }

  useEffect(() => {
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
              await setMeta(gateKey(circuit.current.id), timer.gates())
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
    }
  }, [])

  const lapMs = live.running && live.startTs !== undefined ? Math.max(0, Date.now() - live.startTs) : 0
  const ref = props.reference?.profile
  // la referencia no cambia; sin ella, el mapa es lo rodado y solo se rehace con cada punto nuevo, no con cada décima del reloj
  const map = useMemo(() => {
    const x = ref ? ref.x : trail.current.map((p) => p.x), z = ref ? ref.z : trail.current.map((p) => p.z)
    if (x.length < 2) return undefined
    const fit = fitPath(x, z)
    return { ...fit, line: svgLine(fit.path) }
  }, [ref ?? live])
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
          {video && <button type="button" onClick={() => void shareOrDownload(videoName(video.type), video)}>Guardar vídeo</button>}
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
      <p class={`crono-delta${live.deltaMs === undefined ? ' none' : live.deltaMs > 0 ? ' slow' : ' fast'}`}>{live.deltaMs === undefined ? 'Sin referencia' : fmtDelta(live.deltaMs)}</p>
      <div class="crono-bar" aria-hidden="true"><i class={(live.deltaMs ?? 0) > 0 ? 'slow' : 'fast'} style={{ transform: `scaleX(${Math.min(1, Math.abs(live.deltaMs ?? 0) / 2000)})` }} /></div>

      <dl class="crono-nums">
        <div><dt>km/h</dt><dd>{Math.round(live.kmh)}</dd></div>
        <div><dt>Última</dt><dd>{laps.length ? fmtLapTime(laps[laps.length - 1].ms) : '—'}</dd></div>
        <div><dt>Mejor</dt><dd>{bestMs.current ? fmtLapTime(bestMs.current) : '—'}</dd></div>
      </dl>

      <div class="crono-gauges">
        <svg viewBox="-8 -8 116 116" role="img" aria-label="Mapa">
          {map && <path class="road" d={map.line} />}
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
        <button type="button" disabled={camera === 'starting'} aria-pressed={camera === 'on'} onClick={() => void toggleCamera()}>{camera === 'on' ? 'Parar vídeo' : 'Grabar vídeo'}</button>
        {camera === 'off' && <button type="button" aria-pressed={both} onClick={() => setBoth((v) => !v)}>Con tu cara</button>}
        {video && camera === 'off' && <button type="button" onClick={() => void shareOrDownload(videoName(video.type), video)}>Guardar vídeo</button>}
        <button type="button" class="crono-stop" onClick={() => void end()}>Terminar</button>
      </div>
    </div>
  )
}
