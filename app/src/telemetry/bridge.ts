// Une la app de escritorio, que lee los juegos, con el resto: cada aviso va a quien le toca (guardar, pantalla, ingeniero, sesión, camiones).
import { getMeta, saveSession, setMeta } from '../db/repo'
import { startTruckExtras } from '../truck/extras'
import { onTruckMessage, type TruckMessage } from '../truck/store'
import { AC_SIM, isOwnLap, parseAcPacket, type AcSession } from './ac'
import { BEAMNG_SIM, createBeamNg } from './beamng'
import type { CarData } from './carInfo'
import { coachCar, coachDrive, coachRivals } from './coach'
import { fillGamePhotos } from './gamePhotos'
import { createKeeper, meetCar, sessionOf } from './keeper'
import { onPositions, onSample, onStandings, type LiveCar, type SessionInfo } from './live'
import './pitwall' // sigue la sesión vuelta a vuelta aunque no tengas Sesión abierta
import { radioDriving, startRadio } from './radio'
import { createRbr, RBR_SIM } from './rbr'
import { recordResults } from './results'
import { createRun, type Sample } from './run'
import { createSessionRecorder } from './sessions'
import { checkDriving, getTelemetryStatus, isDriving, showDriving, showGame, updateStatus } from './status'

import { createRivalLaps, type RivalLap } from './rivalLaps'
export { getTelemetryStatus, onTelemetryStatus, type TelemetryStatus } from './status'

type GameSample = Sample & { game: string; tyre?: number; w?: number[]; beta?: number; dmg?: number[] }
/** Lo que manda el lector de juegos de la app de escritorio, ya interpretado. */
type GameEvent =
  | TruckMessage
  | ({ type: 'car'; game: string } & CarData)
  | { type: 'status'; game?: string | null }
  | { type: 'lap'; game: string; lap: number; /** 0 = vuelta anulada */ ms: number; car?: string; track?: string; sectors?: number[]; at?: number }
  | { type: 'standings'; game: string; track?: string; session?: SessionInfo; cars: LiveCar[] }
  | ({ type: 'rivalLap' } & RivalLap)
  | { type: 'rivals'; game: string; ts?: number; p?: number[]; r: number[] }
  | { type: 'stageEnd'; reason?: 'frozen' | 'retired'; game: string; ms: number; car?: string; track?: string }
  | ({ type: 'sample' } & GameSample)

type Bridge = {
  onPacket(cb: (b: Uint8Array) => void): () => void
  onEvent(cb: (e: GameEvent) => void): () => void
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

/** Guarda la IP de la consola y se la pasa a la app de escritorio. */
export async function saveGt7Ip(ip: string): Promise<void> {
  await setMeta('gt7Ip', ip.trim())
  window.petrolTelemetry?.setGt7Ip?.(ip.trim())
}

const TICK_MS = 3000
let started = false

/** Empieza a escuchar y a guardar vueltas solas. Se llama una vez al abrir la app. */
export function startTelemetry(): void {
  const bridge = window.petrolTelemetry
  if (!bridge || started) return
  started = true
  getMeta<string>('gt7Ip').then((ip) => ip && bridge.setGt7Ip?.(ip)).catch(() => undefined)
  fillGamePhotos().catch(() => undefined) // los coches de simulador sin foto cogen la de su juego
  startTruckExtras() // cartel sobre el juego, aviso de velocidad y demás de ETS2 y ATS
  startRadio()

  const run = createRun()
  const rivalLaps = createRivalLaps()
  const keeper = createKeeper(run, rivalLaps.flush)
  // la telemetría continua de cada sesión de juego se guarda al terminar (solo las dos últimas)
  const recorder = createSessionRecorder(saveSession, () => ({ car: getTelemetryStatus().car, track: getTelemetryStatus().track }))
  setInterval(() => {
    recorder.tick()
    checkDriving()
    if (isDriving()) radioDriving()
  }, TICK_MS)

  /** Una muestra del coche en marcha, de cualquier juego: vuelta en curso, ingeniero, sesión grabada y pantalla. */
  const onDrive = (s: GameSample) => {
    coachDrive({ ...s, type: 'sample' })
    run.sample(s)
    recorder.sample(s)
    showDriving(s)
  }
  const onLap = (l: { game: string; lap: number; ms: number; car: string; track?: string; sectors?: number[]; at?: number }) => {
    coachDrive({ type: 'lap', ms: l.ms })
    updateStatus({ game: l.game, car: l.car, track: l.track })
    keeper.lap({ ...l, session: sessionOf(l.car, l.track) })
  }

  const onEvent = (e: GameEvent) => {
    switch (e.type) {
      // ETS2 y ATS van aparte: no hay vueltas, sino entregas
      case 'truck':
      case 'truckEvent':
      case 'truckStatus':
        return void onTruckMessage(e)
      case 'car':
        return coachCar(e)
      case 'standings':
        onStandings(e)
        return recordResults()
      case 'rivals':
        coachRivals(e.r, e.ts ?? performance.now(), e.p)
        if (e.p) onPositions(e.game)
        return
      case 'rivalLap':
        return void rivalLaps.lap(e)
      case 'status':
        if (!e.game) recorder.end()
        return showGame(e.game ?? undefined)
      case 'sample':
        onDrive(e)
        return onSample(e.game)
      case 'stageEnd':
        return e.car ? keeper.stageEnd({ ...e, car: e.car }) : undefined
      case 'lap':
        if (!e.car) return
        meetCar(e.car, e.game)
        if (!(e.ms > 0)) {
          // anulada por salirse de la pista: ni se guarda ni tiene tiempo, pero ha gastado y la siguiente empieza de cero
          run.skipLap()
          return coachDrive({ type: 'lap' })
        }
        return onLap({ ...e, car: e.car })
    }
  }
  bridge.onEvent(onEvent)

  // Assetto Corsa: sus avisos de vuelta llegan por su propio protocolo de red
  let acSession: AcSession | undefined
  bridge.onPacket((bytes) => {
    const p = parseAcPacket(bytes)
    if (p?.type === 'session') {
      acSession = p.session
      updateStatus({ game: AC_SIM, car: p.session.car, track: p.session.track })
      meetCar(p.session.car, AC_SIM)
    } else if (p?.type === 'lap' && isOwnLap(p.lap, acSession)) keeper.lap({ ...p.lap, game: AC_SIM, session: acSession })
  })

  // BeamNG.drive: sin tiempos de vuelta propios, las vueltas se detectan por la posición (ver beamng.ts)
  const beam = createBeamNg({
    frame: (s) => onDrive({ ...s, game: BEAMNG_SIM }),
    lap: (l) => onLap({ ...l, game: BEAMNG_SIM, track: 'BeamNG' }),
  })
  // Richard Burns Rally: sus salidas, metas y abandonos entran por el mismo camino que los de AC Rally
  const rbr = createRbr({
    start: (s) => {
      updateStatus({ game: RBR_SIM, car: s.car, track: s.track })
      meetCar(s.car, RBR_SIM)
    },
    // pasada la meta ya no cuenta para el tramo: solo se enseña
    frame: (s, finished) => (finished ? showDriving({ ...s, game: RBR_SIM }) : onEvent({ type: 'sample', game: RBR_SIM, ...s })),
    finish: (s) => onEvent({ type: 'lap', game: RBR_SIM, lap: s.attempt, ms: s.ms, car: s.car, track: s.track }),
    retire: (s) => onEvent({ type: 'stageEnd', reason: 'retired', game: RBR_SIM, ms: s.ms, car: s.car, track: s.track }),
  })
  bridge.onUdp?.((m) => {
    const ts = m.ts ?? performance.now()
    if (m.tag === 'rbr') rbr.packet(m.bytes, m, ts)
    else if (m.tag === 'gauge') beam.gauge(m.bytes)
    else beam.sim(m.bytes, ts)
  })
}
