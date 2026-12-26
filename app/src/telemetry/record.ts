import { trainLap } from '../analysis/training'
import { kindFromTrace } from '../domain/circuitShape'
import { getActivity, getCircuit, listActivities, listCircuitActivities, listCircuits, listLapTraces, listVehicles, saveActivity, saveCircuit, saveLapTrace, saveVehicle } from '../db/repo'
import { toLatLon, type GpsLap } from '../domain/gpsLap'
import { AUTO_NOTE, type Activity, type Circuit } from '../domain/types'
import { simplifyTrace, type LatLon } from '../lib/geo'
import { AC_SIM, carFromId, trackName, type AcLap, type AcSession } from './ac'
import { modelOf, putGamePhoto, putTrackPhoto } from './gamePhotos'
import type { LapRun } from './run'
import { lengthPlausible } from './stageEnd'
import { isoDay } from '../lib/format'
import { bestLap } from '../domain/lapTime'

const MAX_LAPS = 500 // mismo tope que la validación de actividades
const MIN_LAP_M = 500 // una vuelta con menos recorrido no es una vuelta (pit, reinicio…): no vale para el mapa
const MIN_TRACE_POINTS = 50
const MAX_TRACE_POINTS = 300

const norm = (s: string) => s.trim().toLowerCase()
/** Los lectores de PowerShell mandaban las letras con tilde mal codificadas («Yxtj�rnsh�jden»): cada «�» vale por una letra. */
const garbled = (stored: string, name: string) =>
  stored.includes('�') &&
  new RegExp(`^${norm(stored).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/�/g, '.')}$`, 'u').test(norm(name))
/** Mismo nombre; también uno guardado con «�» frente al bueno (y entonces hay que corregir el guardado). */
const sameName = (stored: string, name: string) => norm(stored) === norm(name) || garbled(stored, name)
const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d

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
  const { make, model } = carFromId(await modelOf(carId, sim))
  const found = (await listVehicles()).find((v) => sameName(`${v.make} ${v.model}`, `${make} ${model}`))
  if (found && (garbled(found.make, make) || garbled(found.model, model))) return saveVehicle({ ...found, make, model })
  if (found) return found
  const created = await saveVehicle({ make, model, type: 'virtual', simulators: [sim] })
  void putGamePhoto(created.id, false, { cut: null }).catch(() => false) // sin esperarla ni recortarla: estás conduciendo
  return created
}

/** El juego da el tiempo oficial (con penalizaciones) después de haber guardado el del cronómetro parado: lo sustituye, no lo añade otra vez. */
export async function replaceLapTime(activityId: string, oldMs: number, newMs: number): Promise<void> {
  const a = await getActivity(activityId)
  const i = a?.lapTimes?.lastIndexOf(oldMs) ?? -1
  if (!a?.lapTimes || i < 0) return
  await saveActivity({ ...a, lapTimes: a.lapTimes.map((t, j) => (j === i ? newMs : t)) })
  if (!a.circuitId) return
  for (const t of await listLapTraces(a.circuitId, a.vehicleId)) if (t.activityId === activityId && t.ms === oldMs) await saveLapTrace({ ...t, ms: newMs })
}

const findCircuit = async (name: string, sim: string) => (await listCircuits()).find((c) => sameName(c.name, name) && norm(c.sim ?? '') === norm(sim))

/** El circuito de esa sesión, si ya existe. */
export const circuitIdOf = async (s: AcSession, sim: string): Promise<string | undefined> => (await findCircuit(trackName(s.track, s.trackConfig), sim))?.id

/** El mejor tiempo guardado en ese circuito. */
async function bestMsOf(circuitId: string): Promise<number | undefined> {
  return bestLap((await listCircuitActivities(circuitId)).flatMap((a) => a.lapTimes ?? []))
}

/** Longitud ya conocida (km) del circuito de esa sesión, para decidir si un intento llegó a meta. */
export async function knownStageKm(session: AcSession, sim: string): Promise<number | undefined> {
  const c = await findCircuit(trackName(session.track, session.trackConfig), sim)
  if (!c?.lengthKm) return undefined
  return lengthPlausible(c.lengthKm, await bestMsOf(c.id)) ? c.lengthKm : undefined // una longitud imposible no sirve para decidir nada
}

/** Rally y los avisos de fin de tramo son tramos; BeamNG es conducción libre por carretera; el resto, circuitos. */
const kindOf = (sim: string, stageEnd: boolean): Circuit['kind'] => (/rally/i.test(sim) || stageEnd ? 'stage' : /beamng/i.test(sim) ? 'road' : 'circuit')
/** La vuelta en sí; la actividad sí suma todo lo rodado. */
const lapMeters = (run?: LapRun) => run?.lapM ?? run?.distanceM ?? 0

/** Busca o crea el circuito de la sesión y, si esta vuelta da un mapa mejor que el que tiene, se lo pone. `timed`: la vuelta tiene un tiempo que cuenta. */
async function circuitOf(session: AcSession, sim: string, kind: Circuit['kind'], run: LapRun | undefined, timed: boolean): Promise<Circuit> {
  const name = trackName(session.track, session.trackConfig)
  let circuit = await findCircuit(name, sim)
  if (!circuit) {
    circuit = await saveCircuit({ name, kind, sim })
    void putTrackPhoto(circuit.id).catch(() => false) // como la del coche: sin esperarla
  } else if (garbled(circuit.name, name) || (circuit.kind === 'circuit' && kind !== 'circuit')) {
    circuit = await saveCircuit({ ...circuit, name: garbled(circuit.name, name) ? name : circuit.name, kind: circuit.kind === 'circuit' ? kind : circuit.kind })
  }

  const points = run ? mapPoints(run) : []
  const km = lapMeters(run) / 1000
  if (!run || run.cut || km * 1000 < MIN_LAP_M || points.length < MIN_TRACE_POINTS) return circuit
  const ours = circuit.traceSource === 'telemetry'
  const longer = km > (circuit.lengthKm ?? 0) * 1.05
  // una longitud imposible con el mejor tiempo (35 km en 2:30) estaba mal medida: este tramo terminado la corrige, también el mapa
  const wrong = timed && ours && circuit.lengthKm !== undefined && !lengthPlausible(circuit.lengthKm, await bestMsOf(circuit.id))
  // el mapa de un intento corto lo sustituye uno más largo de la telemetría, nunca uno de OSM, de la IA o puesto a mano
  if (circuit.trace && !wrong && !(ours && longer)) return circuit
  return saveCircuit({
    ...circuit,
    kind: kindFromTrace(circuit.kind, points),
    trace: simplifyTrace(points, MAX_TRACE_POINTS),
    traceSource: 'telemetry',
    lengthKm: ours || circuit.lengthKm === undefined ? round(km, 3) : circuit.lengthKm,
  })
}

/**
 * Guarda una vuelta que llega de la telemetría sin que el usuario escriba nada: busca (o crea) el coche virtual y el circuito,
 * y añade el tiempo a la actividad de hoy con ese coche y ese circuito (o abre una nueva).
 * Con `partialMode` (tramo abandonado o reiniciado) no añade ningún tiempo de vuelta: solo suma distancia y duración y aporta el mapa;
 * con 'auto' cuenta como terminado si llega al 95 % de la longitud guardada del tramo.
 * Con `run` suma además la distancia y la duración (de ahí sale la velocidad media) y, si el circuito aún no tiene mapa, dibuja el de esa vuelta.
 */
export async function recordLap(lap: AcLap, session: AcSession | undefined, now = new Date(), sim = AC_SIM, run?: LapRun, partialMode: boolean | 'auto' = false): Promise<Activity> {
  const vehicle = await ensureVehicle(lap.car, sim)
  // sin tiempo no hay vuelta; la de salida de boxes (no acaba donde empezó) suma distancia pero no se anota. El resto, todas, rápidas o lentas.
  let partial = partialMode !== false || !(lap.ms > 0)
  let circuitId: string | undefined
  if (session?.track) {
    const kind = kindOf(sim, partialMode === 'auto')
    if (partialMode === 'auto' && lap.ms > 0 && run) {
      const known = (await findCircuit(trackName(session.track, session.trackConfig), sim))?.lengthKm
      if (known && run.distanceM / 1000 >= known * 0.95) partial = false
    }
    circuitId = (await circuitOf(session, sim, kind, run, !partial)).id
    // solo en circuito (un tramo de rally acaba lejos de donde empieza)
    // shortcut: margen de 300 m o el 2 % de la vuelta (Nordschleife: ~400 m), subir si se ven vueltas buenas descartadas
    if (kind === 'circuit' && run?.closeM !== undefined && run.closeM > Math.max(300, (run.lapM ?? 0) * 0.02)) partial = true
  }

  const date = isoDay(now)
  const candidates = circuitId ? await listCircuitActivities(circuitId) : await listActivities()
  const open = candidates.find((a) => a.vehicleId === vehicle.id && a.circuitId === circuitId && a.date === date && a.simulator === sim && (a.lapTimes?.length ?? 0) < MAX_LAPS)
  const base = open ?? { vehicleId: vehicle.id, date, kind: 'circuit' as const, simulator: sim, notes: AUTO_NOTE, ...(circuitId ? { circuitId } : {}) }
  const saved = await saveActivity({
    ...base,
    ...(partial ? {} : withLap(open, lap.ms, run)),
    ...(run && run.maxKmh > 0 ? { maxKmh: Math.max(open?.maxKmh ?? 0, round(run.maxKmh, 1)) } : {}),
    ...(run && run.distanceM > 0 ? { distanceKm: round((open?.distanceKm ?? 0) + run.distanceM / 1000, 3), durationMin: round((open?.durationMin ?? 0) + (run.driveMs || lap.ms) / 60000, 3) } : {}),
  })
  // los datos de conducción de la vuelta, para compararla después con tu mejor vuelta
  if (!partial && run?.profile && circuitId && saved.lapTimes) {
    const at = Date.now()
    trainLap({ circuitId, vehicleId: vehicle.id, at, profile: run.profile }) // antes de guardarla: la pantalla se repinta al guardar
    await saveLapTrace({ id: crypto.randomUUID(), activityId: saved.id, lap: saved.lapTimes.length, circuitId, vehicleId: vehicle.id, ms: lap.ms, date, at, profile: run.profile, cond: run.cond })
  }
  return saved
}

/** Los tiempos, sectores y consumo de la actividad con una vuelta más. */
function withLap(open: Activity | undefined, ms: number, run?: LapRun): Partial<Activity> {
  const before = open?.lapTimes ?? []
  const lapTimes = [...before, ms]
  const out: Partial<Activity> = { lapTimes, laps: lapTimes.length }
  // sectores alineados con las vueltas: las anteriores sin sectores llevan []
  if (run?.sectors || open?.sectors) out.sectors = [...before.map((_, i) => open?.sectors?.[i] ?? []), run?.sectors ?? []]
  // el consumo va con su vuelta: una media de toda la sesión mezclaría las rápidas con las lentas, que gastan menos
  if (run?.fuelL || open?.lapFuel) out.lapFuel = [...before.map((_, i) => open?.lapFuel?.[i] ?? 0), run?.fuelL ?? 0]
  return out
}

/** La nota con la que se reconocen las sesiones del Crono GPS (coche real). */
export const GPS_NOTE = 'Cronometrado con GPS'

/**
 * Guarda una vuelta del Crono GPS en cuanto se cruza la meta (si el móvil se apaga, lo rodado ya está a salvo):
 * abre la sesión con la primera y le va sumando las siguientes. Si el circuito no tiene mapa, lo dibuja con esa vuelta.
 */
export async function recordGpsLap(o: { vehicleId: string; circuit: Circuit; open?: Activity; lap: GpsLap }): Promise<Activity> {
  const { lap, circuit, open, vehicleId } = o
  const date = isoDay(new Date(lap.startedAt))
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
  const now = await getCircuit(circuit.id)
  if (now && !now.trace && p.origin) {
    const points = p.x.map((x, i) => toLatLon(p.origin!, x, p.z[i]))
    await saveCircuit({ ...now, trace: simplifyTrace(points, MAX_TRACE_POINTS), traceSource: 'telemetry', lengthKm: now.lengthKm ?? round(lap.distanceM / 1000, 3) })
  }
  return saved
}
