// Lo que la telemetría enseña en pantalla: juego, coche, velocidad y cuántas vueltas lleva guardadas.
export type TelemetryStatus = {
  game?: string
  car?: string
  track?: string
  lastLapMs?: number
  recorded: number
  abandoned: number
  kmh?: number
  gas?: number
  brake?: number
  steer?: number
  gear?: number
  distanceKm: number
  avgKmh?: number
  error?: string
  /** actividad en la que se están guardando las vueltas de ahora */
  activityId?: string
  /** tiempo al volante (ms) de lo que conduces ahora */
  driveMs?: number
  /** cronómetro del tramo en marcha (ms); solo Rally */
  clockMs?: number
  /** Qué decidió la app en el último final de tramo (terminado, abandonado, pausa…). */
  stageNote?: string
}
/** Lo que se ve mientras el coche está en pista; al dejar de llegar muestras se borra. */
type Driving = Pick<TelemetryStatus, 'game' | 'kmh' | 'gas' | 'brake' | 'steer' | 'gear' | 'clockMs'>

const SHOW_MS = 66 // los datos llegan hasta 60 veces por segundo; la pantalla se refresca unas 15
const QUIET_MS = 10_000 // sin muestras este rato (juego cerrado, menús): ya no se está conduciendo
const PARKED: Omit<Driving, 'game'> = { kmh: undefined, gas: undefined, brake: undefined, steer: undefined, gear: undefined, clockMs: undefined }

const listeners = new Set<(s: TelemetryStatus) => void>()
let status: TelemetryStatus = { recorded: 0, abandoned: 0, distanceKm: 0 }
let sampleAt = 0
let shownAt = 0

export const getTelemetryStatus = (): TelemetryStatus => status
/** El cronómetro del tramo que se está corriendo; nada en circuito. */
export const telemetryStage = (): number | undefined => status.clockMs
export function onTelemetryStatus(cb: (s: TelemetryStatus) => void): () => void {
  listeners.add(cb)
  return () => void listeners.delete(cb)
}

export function updateStatus(patch: Partial<TelemetryStatus>): void {
  // otro juego, coche o tramo: lo que se estaba contando ya no es esto
  const other = (['game', 'car', 'track'] as const).some((k) => patch[k] !== undefined && status[k] !== undefined && patch[k] !== status[k])
  status = { ...status, ...(other ? { activityId: undefined, driveMs: 0, clockMs: undefined } : {}), ...patch }
  listeners.forEach((l) => l(status))
}

/** Una muestra del coche en marcha, de cualquier juego. */
export function showDriving(s: { game: string; kmh: number; gas?: number; brake?: number; steer?: number; gear?: number; clock?: number }): void {
  const now = performance.now()
  const kmh = Math.round(s.kmh)
  // tiempo al volante: entre muestras seguidas y con el coche en marcha o el cronómetro corriendo
  if (now - sampleAt < 2000 && (kmh || s.clock)) status.driveMs = (status.driveMs ?? 0) + (now - sampleAt)
  sampleAt = now
  if (s.game === status.game && now - shownAt < SHOW_MS) return
  shownAt = now
  updateStatus({ game: s.game, kmh, gas: s.gas, brake: s.brake, steer: s.steer, gear: s.gear, clockMs: s.clock || undefined })
}

/** El juego ha dicho que está abierto (con su nombre) o que se ha cerrado (sin él). */
export const showGame = (game?: string): void => updateStatus({ game, ...(game ? {} : PARKED) })

/** ¿Ha llegado alguna muestra hace poco? */
export const isDriving = (): boolean => sampleAt > 0 && performance.now() - sampleAt < QUIET_MS

/** Llamar cada pocos segundos: si el juego dejó de mandar datos, quita de la pantalla los últimos. */
export function checkDriving(): void {
  if (status.kmh !== undefined && !isDriving()) updateStatus(PARKED)
}
