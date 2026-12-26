// Todo lo que enseña Sesión, junto: la clasificación, tu coche, la vuelta en curso y lo que sale de seguir la carrera.
// Va en un solo paquete porque el iPhone lo pide entero al PC para verlo junto al volante.
import { readLocal, writeLocal } from '../lib/store'
import { around, type Near } from './around'
import type { CarData } from './carInfo'
import { coachContext, liveCar, liveDelta } from './coach'
import { liveState, shownSession, subscribeLive, type Live } from './live'
import { createRaceLog, lapsToGo, type RaceView, type SavedRace } from './race'
import { telemetryStage } from './status'

export interface Wall {
  live?: Live
  /** está llegando ahora; si no, es lo último que se vio */
  on: boolean
  car?: CarData
  fuelLaps?: number
  /** la vuelta en curso contra tu mejor vuelta con ese coche en ese circuito (ms; negativo = más rápido) */
  delta?: { ref: number; ms: number }
  race: RaceView
  /** quién tienes alrededor en pista, si el juego dice por dónde va cada uno */
  near?: { ahead: Near[]; behind: Near[] }
  /** cronómetro del tramo en marcha (ms), en los rallies */
  clock?: number
}

const CAR_KEY = 'racelife-last-car', RACE_KEY = 'racelife-last-race', LOG_KEY = 'racelife-race-log', SAVE_MS = 3000, LOG_MS = 15_000
const log = createRaceLog(readLocal(LOG_KEY) as SavedRace | null | undefined) // si se reabre la app en plena carrera, sigue por donde iba
type Kept = { car: CarData; laps?: number }
// si el juego calla (boxes, menú, cerrado) se ve lo último en vez de desaparecer, también al reabrir la app
const storedCar = readLocal(CAR_KEY) as Kept | null | undefined
let lastCar: Kept | undefined = storedCar?.car && Array.isArray(storedCar.car.wear) ? storedCar : undefined
const storedRace = readLocal(RACE_KEY) as RaceView | null | undefined
let lastRace: RaceView | undefined = storedRace && Array.isArray(storedRace.laps) ? storedRace : undefined
let carAt = 0, raceAt = 0, logAt = 0

const every = (at: number, now: number, ms = SAVE_MS) => now - at > ms || now < at

function myCar(now: number): Kept | undefined {
  const car = liveCar()
  if (!car) return lastCar
  lastCar = { car, laps: coachContext().fuelLaps }
  if (every(carAt, now)) {
    carAt = now
    writeLocal(CAR_KEY, lastCar)
  }
  return lastCar
}

subscribeLive(() => {
  const live = liveState()
  if (!live?.cars.length) return
  log.feed(live, liveCar())
  if (!every(raceAt, live.at)) return
  raceAt = live.at
  lastRace = log.view()
  writeLocal(RACE_KEY, lastRace)
  if (!every(logAt, live.at, LOG_MS)) return
  logAt = live.at
  writeLocal(LOG_KEY, log.save())
})

export function wall(now = Date.now()): Wall {
  const { data: live, on } = shownSession(now), mine = myCar(now), d = liveDelta()
  const race: RaceView = live?.cars.length ? (on ? log.view() : lastRace) ?? { laps: [], toGo: lapsToGo(live) } : { laps: d.laps.map((ms, i) => ({ n: i + 1, ms, pit: false })) }
  // recién reabierta la app el ingeniero aún no ha medido el consumo, pero la carrera guardada sí lo sabe
  const fuelLaps = mine?.laps ?? (on && race.burn && mine ? mine.car.fuel / race.burn : undefined)
  return { live, on, car: mine?.car, fuelLaps, race, near: live ? around(live.cars, live.session?.race ?? false) : undefined, clock: telemetryStage(), delta: d.ref !== undefined && d.ms !== undefined ? { ref: d.ref, ms: d.ms } : undefined }
}
