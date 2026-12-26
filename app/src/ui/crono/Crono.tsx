import { useEffect, useState } from 'preact/hooks'
import { getMeta, listActivities, listAllLapTraces, listCircuits, listVehicles, setMeta } from '../../db/repo'
import { toLatLon, toLocal, type Gate, type Mode } from '../../domain/gpsLap'
import { bestLap, fmtLapTime } from '../../domain/lapTime'
import type { Circuit, LapTrace, Vehicle } from '../../domain/types'
import { vehicleName, vehicleNamer } from '../../domain/vehicleName'
import { haversineKm, type LatLon } from '../../lib/geo'
import { enter, leave } from '../../lib/morph'
import { GPS_NOTE } from '../../telemetry/record'
import { useLive } from '../session/useLive'
import { Drive, gateKey, type Gates } from './Drive'
import { fitPath, svgLine } from './draw'
import { SessionView } from './SessionView'

const NEW = 'nuevo'
const NEAR_KM = 2

/** Meta por defecto de un circuito cerrado con mapa: su primer punto. Vale en cualquier sentido de marcha. */
function gateFromTrace(trace: LatLon[]): Gate | undefined {
  const [lat, lon] = trace[0]
  const next = trace.map((p) => toLocal(trace[0], p[0], p[1])).find((p) => Math.hypot(p.x, p.z) > 5)
  return next && { lat, lon, heading: Math.atan2(next.z, next.x), anyWay: true }
}

/** El trazado desde arriba, con la meta cruzada en su sitio. */
function Track({ line, gate }: { line: LatLon[]; gate?: Gate }) {
  const local = line.map((p) => toLocal(line[0], p[0], p[1]))
  const { to, path } = fitPath(local.map((p) => p.x), local.map((p) => p.z))
  const d = svgLine(path)
  const g = gate && toLocal(line[0], gate.lat, gate.lon)
  const at = g && to(g.x, g.z)
  return (
    <svg viewBox="-9 -9 118 118" role="img" aria-label="Trazado del circuito">
      <path class="edge" d={d} /><path class="road" d={d} />
      {at && gate && (
        <g transform={`translate(${at[0] * 100} ${at[1] * 100}) rotate(${(-gate.heading * 180) / Math.PI})`}>
          {[0, 1].map((x) => [0, 1, 2, 3, 4, 5].map((y) => <rect key={`${x}${y}`} x={x * 1.7 - 1.7} y={y * 1.7 - 5.1} width="1.7" height="1.7" fill={(x + y) % 2 ? '#111' : '#fff'} />))}
        </g>
      )}
    </svg>
  )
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
  // la nota es tuya y puedes cambiarla: una tanda también se reconoce por sus vueltas con GPS
  const gps = (traces ?? []).filter((t) => t.profile.origin)
  const recorded = new Set(gps.map((t) => t.activityId))
  const sessions = (activities ?? []).filter((a) => (a.notes === GPS_NOTE || recorded.has(a.id)) && a.lapTimes?.length).sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt)
  const nearest = here && tracks
    .flatMap((c) => (c.trace?.length ? [{ c, km: Math.min(...c.trace.map((p) => haversineKm(here, p))) }] : []))
    .filter((x) => x.km < NEAR_KM)
    .sort((a, b) => a.km - b.km)[0]?.c
  const vehicle = real.find((v) => v.id === vehicleId) ?? real.find((v) => v.id === sessions[0]?.vehicleId) ?? real[0]
  const chosen = circuitId ?? nearest?.id ?? sessions[0]?.circuitId ?? NEW
  const circuit = tracks.find((c) => c.id === chosen)
  const best = gps.filter((t) => t.circuitId === circuit?.id && t.vehicleId === vehicle?.id).sort((a, b) => a.ms - b.ms)[0]

  useEffect(() => {
    let gone = false
    setGates({})
    if (!circuit) return
    if (circuit.kind === 'stage') setMode('sprint')
    void getMeta<Gates>(gateKey(circuit.id)).then((g) => !gone && setGates(g ?? {}))
    return () => {
      gone = true
    }
  }, [circuit?.id])

  if (!vehicles || !circuits || !activities || !traces) return null

  const carName = vehicleNamer(vehicles)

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
  if (open) return <SessionView act={open} circuits={circuits} vehicles={vehicles} traces={traces} onBack={() => void leave(() => setOpenId(undefined))} />

  const name = circuit?.name ?? newName.trim()
  const ready = !!vehicle && !!name

  const gate = gates.start ?? (mode === 'loop' && circuit?.trace ? gateFromTrace(circuit.trace) : undefined)
  // el mapa del circuito o, si no tiene, lo que dibujó tu mejor vuelta
  const line = circuit?.trace?.length ? circuit.trace : best?.profile.x.map((x, i) => toLatLon(best.profile.origin!, x, best.profile.z[i]))
  const start = () => setDrive({ vehicle: vehicle!, circuit, name, mode, gates: { start: gate, finish: gates.finish }, reference: best })

  return (
    <section class="crono">
      <header class="bar"><h1>Crono GPS</h1></header>

      {real.length === 0 ? (
        <p class="empty-state">El cronómetro es para tu coche real. Añade uno en el <a href="#/garaje">Garaje</a>.</p>
      ) : (
        <div class="crono-setup">
          <div class="crono-form">
            <div class="lb-tabs" role="group" aria-label="Tipo de recorrido">
              <button type="button" aria-pressed={mode === 'loop'} onClick={() => setMode('loop')}>Vueltas</button>
              <button type="button" aria-pressed={mode === 'sprint'} onClick={() => setMode('sprint')}>Tramo</button>
            </div>
            <label class="field">Coche
              <select value={vehicle?.id} onChange={(e) => setVehicleId(e.currentTarget.value)}>
                {real.map((v) => <option value={v.id}>{vehicleName(v)}</option>)}
              </select>
            </label>
            <label class="field">Circuito
              <select value={chosen} onChange={(e) => setCircuitId(e.currentTarget.value)}>
                <option value={NEW}>Circuito nuevo</option>
                {tracks.map((c) => <option value={c.id}>{c.name}{c.id === nearest?.id ? ' (estás aquí)' : ''}</option>)}
              </select>
            </label>
            {!circuit && (
              <label class="field">Nombre del circuito
                <input value={newName} maxLength={80} placeholder="Jarama, karting de tu pueblo…" onInput={(e) => setNewName(e.currentTarget.value)} />
              </label>
            )}
            <button type="button" class="primary crono-go" disabled={!ready} onClick={start}>{ready ? 'Empezar' : 'Pon nombre al circuito'}</button>
          </div>
          <figure class="crono-track">
            {line && line.length > 2 ? <Track line={line} gate={gate} /> : <p>El trazado se dibuja solo con tu primera vuelta.</p>}
            <figcaption>
              <span>Tu récord aquí<b>{best ? fmtLapTime(best.ms) : 'Sin tiempo'}</b></span>
              <span>{mode === 'loop' ? 'Línea de meta' : 'Salida y final'}<b>{gates.start && (mode === 'loop' || gates.finish) ? 'Guardada' : mode === 'loop' && circuit?.trace ? 'La del mapa' : 'Se marca en pista'}</b></span>
              {(gates.start || gates.finish) && circuit && <button type="button" onClick={() => void setMeta(gateKey(circuit.id), {}).then(() => setGates({}))}>Borrar la meta</button>}
            </figcaption>
          </figure>
          <p class="muted">Sujeta el móvil en un soporte y no toques nada en marcha. El GPS del móvil lee más o menos una vez por segundo: los tiempos son orientativos (unas décimas), no de cronometraje oficial.</p>
        </div>
      )}

      {sessions.length === 0 ? (
        <p class="muted">Aún no hay tandas. Cada vuelta se guarda sola al cruzar la meta.</p>
      ) : (
        <section class="sheet log-sheet crono-log">
          <header><h2>Tus tandas</h2></header>
          <ol>
            {sessions.map((a) => (
              <li key={a.id}>
                <button type="button" onClick={() => void enter(() => setOpenId(a.id))}>
                  <time dateTime={a.date}><b>{Number(a.date.slice(8))}</b>{new Date(`${a.date}T12:00`).toLocaleDateString('es-ES', { month: 'short' })}</time>
                  <span class="log-what"><b>{a.name ?? circuits.find((c) => c.id === a.circuitId)?.name ?? 'Circuito'}</b><small>{carName(a.vehicleId)}</small></span>
                  <b class="log-num">{a.lapTimes!.length} {a.lapTimes!.length === 1 ? 'vuelta' : 'vueltas'}</b>
                  <b class="log-main"><mark>{fmtLapTime(bestLap(a.lapTimes)!)}</mark></b>
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}
    </section>
  )
}
