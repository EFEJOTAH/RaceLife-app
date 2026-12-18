import { kindFromTrace } from '../domain/circuitShape'
import { listActivities, listAllLapTraces, listCircuits, listVehicles, saveActivity, saveCircuit, saveLapTrace, saveVehicle } from '../db/repo'
import { toLatLon, type GpsLap } from '../domain/gpsLap'
import type { Activity, Circuit } from '../domain/types'
import { simplifyTrace, type LatLon } from '../lib/geo'
import { AC_SIM, carFromId, trackName, type AcLap, type AcSession } from './ac'
import { putGamePhoto, putTrackPhoto } from './gamePhotos'
import type { LapRun } from './run'
import { lengthPlausible } from './stageEnd'

const MAX_LAPS = 500 // mismo tope que la validación de actividades
const MIN_LAP_M = 500 // una vuelta con menos recorrido no es una vuelta (pit, reinicio…): no vale para el mapa
const MIN_TRACE_POINTS = 50
const MAX_CLOSE_M = 300 // una vuelta de circuito acaba donde empezó; si no, es la de salida de boxes (el juego la cronometra desde la salida)
const TOO_FAST = 0.75 // una vuelta un 25 % más rápida que tu mejor con ese coche no es real
const MAX_TRACE_POINTS = 300

const norm = (s: string) => s.trim().toLowerCase()
/** Los lectores de PowerShell mandaban las letras con tilde mal codificadas («Yxtj�rnsh�jden»): cada «�» vale por una letra. */
const garbled = (stored: string, name: string) =>
  stored.includes('�') &&
  new RegExp(`^${norm(stored).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/�/g, '.')}$`, 'u').test(norm(name))
/** Mismo nombre; también uno guardado con «�» frente al bueno (y entonces hay que corregir el guardado). */
const sameName = (stored: string, name: string) => norm(stored) === norm(name) || garbled(stored, name)
const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d
const today = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const M_PER_DEG = 111320

/**
 * Puntos del mapa de una vuelta: usa la vuelta remuestreada cada 5 m (sin el ruido de los 10 Hz), descarta los puntos en (0,0)
 * y los saltos de posición imposibles, y suaviza con una media de 3 puntos.
 */
export function mapPoints(run: LapRun): LatLon[] {
  const p = run.profile
  const raw: [number, number][] = p ? p.x.map((x, i) => [x, p.z[i]] as [number, number]) : run.trace.map(([lat, lon]) => [lon * M_PER_DEG, lat * M_PER_DEG] as [number, number])
  const ok: [number, number][] = []
  for (const [x, z] of raw) {
    if (x === 0 && z === 0) continue
    const q = ok[ok.length - 1]
    if (q && Math.hypot(x - q[0], z - q[1]) > 60) continue // un salto de posición (teletransporte, fallo del lector)
    ok.push([x, z])
  }
  return ok.map((_, i) => {
    const a = ok[Math.max(0, i - 1)]
    const b = ok[i]
    const c = ok[Math.min(ok.length - 1, i + 1)]
    return [((a[1] + b[1] + c[1]) / 3) / M_PER_DEG, ((a[0] + b[0] + c[0]) / 3) / M_PER_DEG] as LatLon
  })
}

let vehicleQueue: Promise<unknown> = Promise.resolve()

/**
 * Busca el coche en el garaje o lo crea (virtual) en cuanto el juego lo da, sin esperar a la primera vuelta.
 * En fila: el juego anuncia el coche varias veces seguidas y dos búsquedas a la vez lo creaban dos veces.
 */
export function ensureVehicle(carId: string, sim: string) {
  const run = vehicleQueue.then(() => findOrCreateVehicle(carId, sim))
  vehicleQueue = run.catch(() => undefined)
  return run
}

async function findOrCreateVehicle(carId: string, sim: string) {
  const { make, model } = carFromId(carId)
  const found = (await listVehicles()).find((v) => sameName(v.make, make) && sameName(v.model, model))
  if (found && (garbled(found.make, make) || garbled(found.model, model))) return saveVehicle({ ...found, make, model })
  if (found) return found
  const created = await saveVehicle({ make, model, type: 'virtual', simulators: [sim] })
  void putGamePhoto(created.id, false, { cut: null }).catch(() => false) // sin esperarla ni recortarla: estás conduciendo
  return created
}

/** El juego da el tiempo oficial (con penalizaciones) después de haber guardado el del cronómetro parado: lo sustituye, no lo añade otra vez. */
export async function replaceLapTime(activityId: string, oldMs: number, newMs: number): Promise<void> {
  const a = (await listActivities()).find((x) => x.id === activityId)
  const i = a?.lapTimes?.lastIndexOf(oldMs) ?? -1
  if (!a?.lapTimes || i < 0) return
  await saveActivity({ ...a, lapTimes: a.lapTimes.map((t, j) => (j === i ? newMs : t)) })
  for (const t of await listAllLapTraces()) if (t.activityId === activityId && t.ms === oldMs) await saveLapTrace({ ...t, ms: newMs })
}

/** Longitud ya conocida (km) del circuito de esa sesión, para decidir si un intento llegó a meta. */
export async function knownStageKm(session: AcSession, sim: string): Promise<number | undefined> {
  const name = trackName(session.track, session.trackConfig)
  const c = (await listCircuits()).find((x) => sameName(x.name, name) && norm(x.sim ?? '') === norm(sim))
  if (!c?.lengthKm) return undefined
  return lengthPlausible(c.lengthKm, await bestMsOf(c.id)) ? c.lengthKm : undefined // una longitud imposible no sirve para decidir nada
}

/** El mejor tiempo guardado en ese circuito. */
async function bestMsOf(circuitId: string): Promise<number | undefined> {
  const times = (await listActivities()).filter((a) => a.circuitId === circuitId).flatMap((a) => a.lapTimes ?? [])
  return times.length ? Math.min(...times) : undefined
}

/**
 * Guarda una vuelta que llega de la telemetría sin que el usuario escriba nada: busca (o crea) el coche virtual y el circuito,
 * y añade el tiempo a la actividad de hoy con ese coche y ese circuito (o abre una nueva).
 * Con `partial` (tramo abandonado o reiniciado) no añade ningún tiempo de vuelta: solo suma distancia y duración y aporta el mapa.
 * Con `run` suma además la distancia y la duración (de ahí sale la velocidad media) y, si el circuito aún no tiene mapa, dibuja el de esa vuelta.
 */
export async function recordLap(lap: AcLap, session: AcSession | undefined, now = new Date(), sim = AC_SIM, run?: LapRun, partialMode: boolean | 'auto' = false): Promise<Activity> {
  // 'auto' (fin de un tramo de Rally): cuenta como terminado si llega al 95 % del intento más largo ya guardado en ese circuito
  let partial = partialMode !== false
  const vehicle = await ensureVehicle(lap.car, sim)

  let circuitId: string | undefined
  if (session?.track) {
    const name = trackName(session.track, session.trackConfig)
    const circuits = await listCircuits()
    let circuit = circuits.find((c) => sameName(c.name, name) && norm(c.sim ?? '') === norm(sim))
    if (circuit && garbled(circuit.name, name)) circuit = await saveCircuit({ ...circuit, name })
    const points = run ? mapPoints(run) : []
    const lapM = run?.lapM ?? run?.distanceM ?? 0 // la vuelta en sí; la actividad sí suma todo lo rodado
    const goodLap = run && !run.cut && lapM >= MIN_LAP_M && points.length >= MIN_TRACE_POINTS
    if (partialMode === 'auto' && circuit?.lengthKm && run && run.distanceM / 1000 >= circuit.lengthKm * 0.95) partial = false
    // Rally y los avisos de fin de tramo son tramos; BeamNG es conducción libre por carretera; el resto, circuitos
    const kind = /rally/i.test(sim) || partialMode === 'auto' ? 'stage' : /beamng/i.test(sim) ? 'road' : 'circuit'
    if (!circuit) {
      circuit = await saveCircuit({ name, kind, sim })
      void putTrackPhoto(circuit.id).catch(() => false) // como la del coche: sin esperarla
    } else if (circuit.kind !== kind && circuit.kind === 'circuit') circuit = await saveCircuit({ ...circuit, kind }) // corrige los creados antes como «circuito»
    const longer = run !== undefined && lapM / 1000 > (circuit.lengthKm ?? 0) * 1.05
    // una longitud imposible con el mejor tiempo (35 km en 2:30) estaba mal medida: este tramo terminado la corrige, también el mapa
    const bad = !partial && lap.ms > 0 && circuit.traceSource === 'telemetry' && circuit.lengthKm !== undefined && !lengthPlausible(circuit.lengthKm, await bestMsOf(circuit.id))
    // el mapa de un intento corto lo sustituye uno más largo de la telemetría, nunca uno de OSM, de la IA o puesto a mano
    if (goodLap && (!circuit.trace || bad || (circuit.traceSource === 'telemetry' && longer))) {
      circuit = await saveCircuit({ ...circuit, kind: kindFromTrace(circuit.kind, points), trace: simplifyTrace(points, MAX_TRACE_POINTS), traceSource: 'telemetry', lengthKm: bad || circuit.traceSource === 'telemetry' || circuit.lengthKm === undefined ? round(lapM / 1000, 3) : circuit.lengthKm })
    }
    circuitId = circuit.id
    if (kind === 'circuit' && !partial) {
      const mine = (await listActivities()).filter((a) => a.circuitId === circuit.id && a.vehicleId === vehicle.id).flatMap((a) => a.lapTimes ?? [])
      const open = run?.closeM !== undefined && run.closeM > MAX_CLOSE_M
      if (open || (mine.length > 0 && lap.ms > 0 && lap.ms < Math.min(...mine) * TOO_FAST)) partial = true // suma lo rodado, pero no se anota como vuelta
    }
  }

  const date = today(now)
  const open = (await listActivities()).find(
    (a) => a.vehicleId === vehicle.id && a.circuitId === circuitId && a.date === date && a.simulator === sim && (a.lapTimes?.length ?? 0) < MAX_LAPS,
  )
  const lapTimes = partial ? open?.lapTimes : [...(open?.lapTimes ?? []), lap.ms]
  // sectores alineados con las vueltas: las anteriores sin sectores llevan []
  const sectors = !partial && (run?.sectors || open?.sectors) ? [...Array.from({ length: (open?.lapTimes?.length ?? 0) }, (_, i) => open?.sectors?.[i] ?? []), run?.sectors ?? []] : undefined
  const prevLaps = open?.lapTimes?.length ?? 0
  const fuelPerLap = !partial && run?.fuelL ? Math.round((((open?.fuelPerLap ?? run.fuelL) * (open?.fuelPerLap ? prevLaps : 0) + run.fuelL) / ((open?.fuelPerLap ? prevLaps : 0) + 1)) * 100) / 100 : undefined
  const withRun = run && run.distanceM > 0
  const saved = await saveActivity({
    ...(open ?? { vehicleId: vehicle.id, date, kind: 'circuit' as const, simulator: sim, notes: 'Registrada automáticamente por la telemetría.', ...(circuitId ? { circuitId } : {}) }),
    ...(lapTimes ? { lapTimes, laps: lapTimes.length } : {}),
    ...(sectors ? { sectors } : {}),
    ...(fuelPerLap !== undefined ? { fuelPerLap } : {}),
    ...(run && run.maxKmh > 0 ? { maxKmh: Math.max(open?.maxKmh ?? 0, round(run.maxKmh, 1)) } : {}),
    ...(withRun ? { distanceKm: round((open?.distanceKm ?? 0) + run.distanceM / 1000, 3), durationMin: round((open?.durationMin ?? 0) + (run.driveMs ? run.driveMs : lap.ms) / 60000, 3) } : {}),
  })
  // los datos de conducción de la vuelta, para compararla después con tu mejor vuelta
  if (!partial && run?.profile && circuitId && saved.lapTimes) {
    await saveLapTrace({ id: crypto.randomUUID(), activityId: saved.id, lap: saved.lapTimes.length, circuitId, vehicleId: vehicle.id, ms: lap.ms, date, at: Date.now(), profile: run.profile })
  }
  return saved
}

/** La nota con la que se reconocen las sesiones del Crono GPS (coche real). */
export const GPS_NOTE = 'Cronometrado con GPS'

/**
 * Guarda una vuelta del Crono GPS en cuanto se cruza la meta (si el móvil se apaga, lo rodado ya está a salvo):
 * abre la sesión con la primera y le va sumando las siguientes. Si el circuito no tiene mapa, lo dibuja con esa vuelta.
 */
export async function recordGpsLap(o: { vehicleId: string; circuit: Circuit; open?: Activity; lap: GpsLap }): Promise<Activity> {
  const { lap, circuit, open, vehicleId } = o
  const date = today(new Date(lap.startedAt))
  const lapTimes = [...(open?.lapTimes ?? []), lap.ms]
  const saved = await saveActivity({
    ...(open ?? { vehicleId, date, kind: 'circuit' as const, circuitId: circuit.id, notes: GPS_NOTE }),
    lapTimes,
    laps: lapTimes.length,
    sectors: [...(open?.sectors ?? []), lap.sectors],
    distanceKm: round((open?.distanceKm ?? 0) + lap.distanceM / 1000, 3),
    durationMin: round((open?.durationMin ?? 0) + lap.ms / 60000, 3),
    maxKmh: Math.max(open?.maxKmh ?? 0, lap.maxKmh),
  })
  const p = lap.profile
  await saveLapTrace({ id: crypto.randomUUID(), activityId: saved.id, lap: lapTimes.length, circuitId: circuit.id, vehicleId, ms: lap.ms, date, at: lap.startedAt + lap.ms, profile: p })
  const now = (await listCircuits()).find((c) => c.id === circuit.id)
  if (now && !now.trace && p.origin) {
    const points = p.x.map((x, i) => toLatLon(p.origin!, x, p.z[i]))
    await saveCircuit({ ...now, trace: simplifyTrace(points, MAX_TRACE_POINTS), traceSource: 'telemetry', lengthKm: now.lengthKm ?? round(lap.distanceM / 1000, 3) })
  }
  return saved
}
