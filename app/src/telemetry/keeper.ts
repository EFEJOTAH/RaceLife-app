// Guarda solas las vueltas y los tramos que avisa cada juego: decide qué cuenta, y las escribe de una en una y en orden.
import { fmtLapTime } from '../domain/lapTime'
import type { Activity } from '../domain/types'
import type { AcSession } from './ac'
import type { CarData } from './carInfo'
import { putRecord } from '../lib/store'
import { coachSaved, liveCar } from './coach'
import { ensureVehicle, knownStageKm, recordLap, replaceLapTime } from './record'
import type { createRun, LapRun } from './run'
import { reachedFinish } from './stageEnd'
import { getTelemetryStatus, updateStatus } from './status'

/** Una vuelta terminada, de cualquier juego. */
export type LapDone = { game: string; lap: number; ms: number; car: string; driver?: string; session?: AcSession; sectors?: number[]; /** cuándo se cruzó la meta, si el aviso llega tarde */ at?: number }
/** El cronómetro de un tramo se ha parado (`frozen`), se ha abandonado (`retired`) o la sesión se ha reiniciado. */
export type StageEnd = { reason?: 'frozen' | 'retired'; game: string; ms: number; car: string; track?: string }

/** Lo que cabe en el depósito de cada coche, para la calculadora. */
export const TANKS_KEY = 'racelife-tanks'
const MIN_ABANDONED_M = 100 // un reinicio nada más empezar no es un intento
const isRally = (game: string) => /rally/i.test(game)
const km = (m: number) => (m / 1000).toFixed(1)
const problem = (e: unknown, fallback: string) => updateStatus({ error: e instanceof Error ? e.message : fallback })
/** La vuelta ya está guardada: si el ingeniero falla al leerla, no es un fallo de guardado. */
const tellCoach = (a: Activity) => void coachSaved(a).catch(() => undefined)
export const sessionOf = (car: string, track = ''): AcSession => ({ car, driver: '', track, trackConfig: '' })

/** `kept` se llama con cada vuelta ya guardada. */
/** Con qué has dado la vuelta. Lo que un juego no da llega a cero: no se guarda. */
function conditionsOf(car?: CarData): LapRun['cond'] {
  if (!car) return undefined
  const wear = car.wear.length === 4 ? car.wear.reduce((a, b) => a + b, 0) / 4 : 0
  return { fuel: car.fuel || undefined, wear: wear || undefined, tyre: car.compound || undefined, air: car.air || undefined, road: car.road || undefined }
}

export function createKeeper(run: ReturnType<typeof createRun>, kept?: () => void) {
  let queue: Promise<unknown> = Promise.resolve()
  let totalMs = 0
  const seen = new Set<string>()
  // el tramo que ya se guardó al quedarse quieto el cronómetro: después llegan su tiempo oficial y, a veces, el aviso del reinicio
  let stopped: { id: string; ms: number; car: string } | undefined
  let finishedWhenStopped = false

  const addKm = (r?: LapRun) => getTelemetryStatus().distanceKm + (r?.distanceM ?? 0) / 1000

  async function keepLap(l: LapDone, r?: LapRun): Promise<void> {
    const early = stopped
    stopped = undefined
    finishedWhenStopped = false // el siguiente reinicio ya es de otro intento
    if (early && early.car === l.car && isRally(l.game)) {
      const ms = Math.round(l.ms)
      await replaceLapTime(early.id, early.ms, ms)
      return updateStatus({ lastLapMs: l.ms, error: undefined, stageNote: `Tiempo oficial del tramo: ${fmtLapTime(l.ms)}.` })
    }
    const saved = await recordLap({ lap: l.lap, ms: l.ms, car: l.car, driver: l.driver ?? '' }, l.session, new Date(), l.game, r && l.sectors ? { ...r, sectors: l.sectors } : r)
    const tank = liveCar()?.tank
    if (tank && tank > 0) putRecord(TANKS_KEY, saved.vehicleId, Math.round(tank * 10) / 10, 200)
    const distanceKm = addKm(r)
    if (r) totalMs += l.ms
    updateStatus({ lastLapMs: l.ms, recorded: getTelemetryStatus().recorded + 1, distanceKm, avgKmh: totalMs ? distanceKm / (totalMs / 3_600_000) : undefined, error: undefined, activityId: saved.id })
    tellCoach(saved)
    kept?.()
  }

  async function keepStage(e: StageEnd): Promise<void> {
    const session = sessionOf(e.car, e.track)
    const lengthKm = await knownStageKm(session, e.game)
    const ofLength = lengthKm ? ` de ${lengthKm} km` : ''
    if (e.reason === 'frozen') {
      // cronómetro quieto: solo es el final si se ha recorrido casi todo el tramo (o un kilómetro, si es nuevo); si no, puede ser una pausa
      const m = run.peekDistanceM()
      if (!reachedFinish(lengthKm, m)) return updateStatus({ stageNote: `Cronómetro quieto a ${km(m)} km${ofLength}: no se tomó como final (puede ser una pausa).` })
      finishedWhenStopped = true
    }
    const r = run.abandoned()
    if (!r || r.distanceM < MIN_ABANDONED_M) return
    // con el cronómetro quieto ya está decidido: se guarda con su tiempo; un reinicio cuenta si llegó al 95 %
    const partial = e.reason === 'frozen' ? false : e.reason === 'retired' ? true : 'auto'
    const a: Activity = await recordLap({ lap: 0, ms: e.ms, car: e.car, driver: '' }, session, new Date(), e.game, r, partial)
    if (e.reason === 'frozen') stopped = { id: a.id, ms: e.ms, car: e.car }
    const { recorded, abandoned } = getTelemetryStatus()
    const finished = a.lapTimes?.at(-1) === e.ms // se añadió su tiempo: llegó a meta
    updateStatus({
      activityId: a.id,
      distanceKm: addKm(r),
      error: undefined,
      ...(finished
        ? { recorded: recorded + 1, lastLapMs: e.ms, stageNote: `Tramo terminado: ${fmtLapTime(e.ms)}.` }
        : { abandoned: abandoned + 1, stageNote: `Tramo abandonado o reiniciado a ${km(r.distanceM)} km${ofLength}: no se guardó su tiempo.` }),
    })
    if (finished) tellCoach(a)
  }

  return {
    lap(l: LapDone): void {
      const key = `${l.game}|${l.car}|${l.lap}|${l.ms}`
      if (seen.has(key)) return // algunos juegos repiten los avisos
      seen.add(key)
      // Se toma ahora, no cuando le toque a la cola, para que no se mezclen vueltas. En Rally el tiempo oficial
      // puede llevar penalizaciones: no sirve para recortar la traza.
      const done = run.lap(isRally(l.game) ? undefined : l.ms, l.at)
      const r = done && { ...done, cond: conditionsOf(liveCar()) }
      queue = queue.then(() => keepLap(l, r)).catch((e) => problem(e, 'No se pudo guardar la vuelta.'))
    },
    stageEnd(end: StageEnd): void {
      const e = { ...end, ms: Math.round(end.ms) }
      if (e.reason !== 'frozen' && finishedWhenStopped) {
        // este tramo ya se guardó al pararse el cronómetro: es el reinicio de después
        finishedWhenStopped = false
        stopped = undefined
        run.abandoned() // se descarta lo poco que quede del intento anterior
        return
      }
      queue = queue.then(() => keepStage(e)).catch((err) => problem(err, 'No se pudo guardar el tramo.'))
    },
  }
}

/** El coche entra al garaje nada más detectarlo, sin esperar a la primera vuelta. */
export const meetCar = (car: string, game: string): void => void ensureVehicle(car, game).catch(() => undefined)
