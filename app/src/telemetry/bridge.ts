import { getMeta, saveSession, setMeta } from '../db/repo'
import { AC_SIM, isOwnLap, parseAcPacket, type AcSession } from './ac'
import { ensureVehicle, knownStageKm, recordLap, replaceLapTime } from './record'
import { fillGamePhotos } from './gamePhotos'
import { onTruckMessage, type TruckMessage } from '../truck/store'
import { startTruckExtras } from '../truck/extras'
import { BEAMNG_SIM, createBeamNg } from './beamng'
import { createRun, type LapRun } from './run'
import { createRbr, RBR_SIM } from './rbr'
import { createSessionRecorder } from './sessions'
import { reachedFinish } from './stageEnd'
import { onPositions, onSample, onStandings, type LiveCar, type SessionInfo } from './live'
import { coachCar, coachDrive, coachRivals } from './coach'
import { recordResults } from './results'
import type { CarData } from './carInfo'
import { startRadio } from './radio'
import { fmtLapTime } from '../domain/lapTime'
import type { Activity } from '../domain/types'

export type TelemetryStatus = { game?: string; car?: string; track?: string; lastLapMs?: number; recorded: number; abandoned: number; kmh?: number; gas?: number; brake?: number; steer?: number; gear?: number; distanceKm: number; avgKmh?: number; error?: string; /** actividad en la que se están guardando las vueltas de ahora */ activityId?: string; /** tiempo al volante (ms) de lo que conduces ahora */ driveMs?: number; /** cronómetro del tramo en marcha (ms); solo Rally */ clockMs?: number; /** Qué decidió la app en el último final de tramo (terminado, abandonado, pausa…). */ stageNote?: string }

/** Evento ya interpretado que manda shm.ps1 (ACC, AC Rally…). */
type ShmEvent = TruckMessage | ({ type: 'car'; game: string } & CarData) | { type: 'status'; game?: string | null } |{ type: 'lap'; game: string; lap: number; ms: number; car?: string; track?: string; sectors?: number[]; at?: number }
  | { type: 'standings'; game: string; track?: string; session?: SessionInfo; cars: LiveCar[] }
  | { type: 'rivals'; game: string; ts?: number; p?: number[]; r: number[] }
  | { type: 'stageEnd'; reason?: 'frozen' | 'retired'; game: string; ms: number; car?: string; track?: string }
  | { type: 'sample'; game: string; dist: number; x: number; z: number; kmh: number; ts?: number; gas?: number; brake?: number; steer?: number; gear?: number; sector?: number; lastSector?: number; fuel?: number; rpm?: number; tyre?: number; clock?: number; w?: number[]; beta?: number; dmg?: number[] }

type Bridge = {
  onPacket(cb: (b: Uint8Array) => void): () => void
  onEvent(cb: (e: ShmEvent) => void): () => void
  /** paquetes UDP en bruto de BeamNG (OutGauge y posición) y de RBR (con coche y tramo), con la hora en que llegaron a la app de escritorio */
  onUdp?(cb: (m: { tag: 'gauge' | 'sim' | 'rbr'; bytes: Uint8Array; ts?: number; car?: string; track?: string }) => void): () => void
  /** IP de la consola con Gran Turismo 7 (vacía = apagado) */
  setGt7Ip?(ip: string): void
  setupBeamng?(): Promise<'done' | 'already' | 'running' | 'other' | 'missing'>
  /** reconecta esas fuentes de datos; devuelve las que no han podido y por qué */
  sync?(ids: string[]): Promise<Record<string, string>>
}
declare global {
  interface Window {
    petrolTelemetry?: Bridge
  }
}

/** La telemetría solo existe en la app de Windows; en el navegador o el iPhone no hay puente. */
export const telemetryAvailable = (): boolean => typeof window !== 'undefined' && !!window.petrolTelemetry

const listeners = new Set<(s: TelemetryStatus) => void>()
let status: TelemetryStatus = { recorded: 0, abandoned: 0, distanceKm: 0 }
let totalMs = 0
export const getTelemetryStatus = (): TelemetryStatus => status
export function onTelemetryStatus(cb: (s: TelemetryStatus) => void): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}
const update = (patch: Partial<TelemetryStatus>) => {
  // otro juego, coche o tramo: lo que se estaba contando ya no es esto
  const other = (['game', 'car', 'track'] as const).some((k) => patch[k] !== undefined && status[k] !== undefined && patch[k] !== status[k])
  status = { ...status, ...(other ? { activityId: undefined, driveMs: 0, clockMs: undefined } : {}), ...patch }
  listeners.forEach((l) => l(status))
}

/** Guarda la IP de la consola y se la pasa a la app de escritorio. */
export async function saveGt7Ip(ip: string): Promise<void> {
  await setMeta('gt7Ip', ip.trim())
  window.petrolTelemetry?.setGt7Ip?.(ip.trim())
}

const MIN_ABANDONED_M = 100
let finishedWhenStopped = false // el último tramo ya se guardó al detenerse el cronómetro
let stoppedSave: { id: string; ms: number; car: string } | undefined // lo que se guardó entonces, por si llega después el tiempo oficial
let started = false
/** Empieza a escuchar y a guardar vueltas solas. Se llama una vez al abrir la app. */
export function startTelemetry(): void {
  const bridge = window.petrolTelemetry
  if (!bridge || started) return
  started = true
  getMeta<string>('gt7Ip').then((ip) => ip && bridge.setGt7Ip?.(ip)).catch(() => undefined)
  fillGamePhotos().catch(() => undefined) // los coches de simulador sin foto cogen la de su juego
  startTruckExtras() // cartel sobre el juego, aviso de velocidad y demás de ETS2 y ATS

  let acSession: AcSession | undefined
  let queue: Promise<unknown> = Promise.resolve() // las vueltas se guardan de una en una, en orden
  const seen = new Set<string>()
  const run = createRun()
  // la telemetría continua de cada sesión de juego se guarda al terminar (solo las dos últimas)
  const recorder = createSessionRecorder(saveSession, () => ({ car: status.car, track: status.track }))
  let sampleAt = 0
  setInterval(() => {
    recorder.tick()
    // sin muestras un rato (juego cerrado): ya no se está conduciendo
    if (status.kmh !== undefined && performance.now() - sampleAt > 10_000) update({ kmh: undefined, gas: undefined, brake: undefined, steer: undefined, gear: undefined, clockMs: undefined })
  }, 3000)
  // los datos llegan hasta 60 veces por segundo: se apuntan todos, pero la pantalla en directo se refresca unas 15
  let shownAt = 0
  const live = (patch: Partial<TelemetryStatus>) => {
    const now = performance.now()
    // tiempo al volante: entre muestras seguidas y con el coche en marcha o el cronómetro corriendo
    if (now - sampleAt < 2000 && (patch.kmh || patch.clockMs)) status.driveMs = (status.driveMs ?? 0) + (now - sampleAt)
    sampleAt = now
    if (patch.game === status.game && now - shownAt < 66) return
    shownAt = now
    update(patch)
  }
  /** `timed`: el tiempo del juego es lo que se tardó (sin penalizaciones) y sirve para recortar y ajustar la traza. */
  const save = (key: string, go: (r?: LapRun) => Promise<unknown>, ms: number, at?: number, timed = true) => {
    if (seen.has(key)) return // AC repite el saludo y puede repetir avisos
    seen.add(key)
    const r = run.lap(timed ? ms : undefined, at) // se toma ahora, no cuando le toque a la cola, para que no se mezclen vueltas
    queue = queue
      .then(() => go(r))
      .then((result) => {
        if (result === 'official') return update({ lastLapMs: ms, error: undefined, stageNote: `Tiempo oficial del tramo: ${fmtLapTime(ms)}.` })
        const km = status.distanceKm + (r?.distanceM ?? 0) / 1000
        totalMs += r ? ms : 0
        update({ lastLapMs: ms, recorded: status.recorded + 1, distanceKm: km, avgKmh: totalMs ? km / (totalMs / 3600000) : undefined, error: undefined, activityId: (result as Activity | undefined)?.id })
      })
      .catch((e) => update({ error: e instanceof Error ? e.message : 'No se pudo guardar la vuelta.' }))
  }

  bridge.onPacket((bytes) => {
    const p = parseAcPacket(bytes)
    if (p?.type === 'session') {
      acSession = p.session
      update({ game: AC_SIM, car: p.session.car, track: p.session.track })
      ensureVehicle(p.session.car, AC_SIM).catch(() => undefined) // el coche entra al garaje nada más detectarlo
    } else if (p?.type === 'lap' && isOwnLap(p.lap, acSession)) {
      const { lap } = p
      save(`ac|${lap.car}|${lap.lap}|${lap.ms}`, (r) => recordLap(lap, acSession, new Date(), AC_SIM, r), lap.ms)
    }
  })

  // BeamNG.drive: sin tiempos de vuelta propios, las vueltas se detectan por la posición (ver beamng.ts)
  startRadio()
  const beam = createBeamNg({
    frame: (s) => {
      run.sample(s)
      coachDrive({ ...s, type: 'sample' })
      recorder.sample({ game: BEAMNG_SIM, kmh: s.kmh, gas: s.gas, brake: s.brake, steer: s.steer, gear: s.gear, dist: s.dist })
      live({ game: BEAMNG_SIM, kmh: Math.round(s.kmh), gas: s.gas, brake: s.brake, steer: s.steer, gear: s.gear })
    },
    lap: (l) => {
      coachDrive({ type: 'lap', ms: l.ms })
      const session = { car: l.car, driver: '', track: 'BeamNG', trackConfig: '' }
      update({ game: BEAMNG_SIM, car: l.car, track: 'BeamNG' })
      save(`${BEAMNG_SIM}|${l.car}|${l.lap}|${l.ms}`, (r) => recordLap({ lap: l.lap, ms: l.ms, car: l.car, driver: '' }, session, new Date(), BEAMNG_SIM, r), l.ms, l.at)
    },
  })
  // Richard Burns Rally: sus salidas, metas y abandonos entran por el mismo camino que los de AC Rally
  const rbr = createRbr({
    start: (s) => {
      update({ game: RBR_SIM, car: s.car, track: s.track })
      ensureVehicle(s.car, RBR_SIM).catch(() => undefined)
    },
    frame: (s, finished) => {
      const sample = { type: 'sample' as const, game: RBR_SIM, ...s }
      if (finished) live({ game: RBR_SIM, kmh: Math.round(s.kmh), gas: s.gas, brake: s.brake, steer: s.steer, gear: s.gear, clockMs: s.clock || undefined })
      else onEvent(sample)
    },
    finish: (s) => onEvent({ type: 'lap', game: RBR_SIM, lap: s.attempt, ms: s.ms, car: s.car, track: s.track }),
    retire: (s) => onEvent({ type: 'stageEnd', reason: 'retired', game: RBR_SIM, ms: s.ms, car: s.car, track: s.track }),
  })
  bridge.onUdp?.((m) => {
    const ts = m.ts ?? performance.now()
    if (m.tag === 'rbr') rbr.packet(m.bytes, m, ts)
    else if (m.tag === 'gauge') beam.gauge(m.bytes)
    else beam.sim(m.bytes, ts)
  })

  const onEvent = (e: ShmEvent) => {
    // ETS2 y ATS van aparte: no hay vueltas, sino entregas
    if (e.type === 'truck' || e.type === 'truckEvent' || e.type === 'truckStatus') void onTruckMessage(e)
    else if (e.type === 'car') coachCar(e)
    else if (e.type === 'standings') { onStandings(e); recordResults() }
    else if (e.type === 'rivals') {
      coachRivals(e.r, e.ts ?? performance.now(), e.p)
      if (e.p) onPositions(e.game, e.p, e.r)
    }
    else if (e.type === 'status') {
      if (!e.game) recorder.end()
      update({ game: e.game ?? undefined, ...(e.game ? {} : { kmh: undefined, gas: undefined, brake: undefined, steer: undefined, gear: undefined, clockMs: undefined }) })
    } else if (e.type === 'sample') {
      coachDrive(e)
      run.sample(e)
      recorder.sample(e)
      onSample(e.game, e.x, e.z)
      live({ game: e.game, kmh: Math.round(e.kmh), gas: e.gas, brake: e.brake, steer: e.steer, gear: e.gear, clockMs: e.clock || undefined })
    }
    else if (e.type === 'stageEnd' && e.car) {
      const session = { car: e.car, driver: '', track: e.track ?? '', trackConfig: '' }
      const ms = Math.round(e.ms)
      if (e.reason !== 'frozen' && finishedWhenStopped) {
        // el tramo ya se guardó al quedarse parado el cronómetro; este aviso es el reinicio posterior
        finishedWhenStopped = false
        stoppedSave = undefined
        run.abandoned() // se descarta lo poco que quede del intento anterior
        return
      }
      queue = queue
        .then(async () => {
          const lenKm = await knownStageKm(session, e.game)
          const ofLen = lenKm ? ` de ${lenKm} km` : ''
          if (e.reason === 'frozen') {
            // cronómetro quieto: solo cuenta como final si se ha recorrido casi todo el tramo (o un kilómetro, si es nuevo); si no, puede ser una pausa
            const m = run.peekDistanceM()
            if (!reachedFinish(lenKm, m)) {
              update({ stageNote: `Cronómetro quieto a ${(m / 1000).toFixed(1)} km${ofLen}: no se tomó como final (puede ser una pausa).` })
              return undefined
            }
            finishedWhenStopped = true
          }
          const r = run.abandoned()
          if (!r || r.distanceM < MIN_ABANDONED_M) return undefined // un reinicio nada más empezar no es un intento
          // un final con el cronómetro quieto ya está decidido arriba: se guarda con su tiempo; el resto (reinicio) cuenta si llegó al 95 %
          return { r, ofLen, a: await recordLap({ lap: 0, ms, car: e.car!, driver: '' }, session, new Date(), e.game, r, e.reason === 'frozen' ? false : e.reason === 'retired' ? true : 'auto') }
        })
        .then((saved) => {
          if (!saved) return
          const { r, a, ofLen } = saved
          update({ activityId: a.id })
          if (e.reason === 'frozen') stoppedSave = { id: a.id, ms, car: e.car! }
          const finished = a.lapTimes?.[a.lapTimes.length - 1] === ms // se añadió su tiempo: llegó a meta
          const km = status.distanceKm + r.distanceM / 1000
          update(finished
            ? { recorded: status.recorded + 1, lastLapMs: ms, distanceKm: km, error: undefined, stageNote: `Tramo terminado: ${fmtLapTime(ms)}.` }
            : { abandoned: status.abandoned + 1, distanceKm: km, error: undefined, stageNote: `Tramo abandonado o reiniciado a ${(r.distanceM / 1000).toFixed(1)} km${ofLen}: no se guardó su tiempo.` })
        })
        .catch((err) => update({ error: err instanceof Error ? err.message : 'No se pudo guardar el tramo.' }))
    } else if (e.type === 'lap' && e.car) {
      coachDrive({ type: 'lap', ms: e.ms })
      const session = { car: e.car, driver: '', track: e.track ?? '', trackConfig: '' }
      update({ game: e.game, car: e.car, track: e.track })
      ensureVehicle(e.car, e.game).catch(() => undefined)
      // algunos juegos (rFactor 2, Le Mans Ultimate) dan los sectores de la vuelta ya hechos; el resto los saca el propio seguimiento
      save(`${e.game}|${e.car}|${e.lap}|${e.ms}`, async (r) => {
        const early = stoppedSave
        stoppedSave = undefined
        finishedWhenStopped = false // el siguiente reinicio ya es de otro intento
        if (early && early.car === e.car && /rally/i.test(e.game)) {
          await replaceLapTime(early.id, early.ms, Math.round(e.ms))
          return 'official'
        }
        return recordLap({ lap: e.lap, ms: e.ms, car: e.car!, driver: '' }, session, new Date(), e.game, r && e.sectors ? { ...r, sectors: e.sectors } : r)
      }, e.ms, e.at, !/rally/i.test(e.game)) // en Rally el tiempo oficial puede llevar penalizaciones
    }
  }
  bridge.onEvent(onEvent)
}
