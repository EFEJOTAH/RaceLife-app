// Gasolina para una carrera: qué vueltas valen para saber cuánto gastas y cuánto hay que cargar.
import type { Activity } from './types'

export interface FuelLap { ms: number; litres: number }

const PACE = 1.03 // a ritmo: hasta un 3 % más lenta que la mejor
const ODD = 1.6 // más de 1,6 veces lo normal no es consumo, es un fallo de medida

/**
 * Lo que gastas yendo rápido. Las vueltas lentas gastan menos y harían quedarse corto, así que solo cuentan las que van a ritmo,
 * y de ellas manda la que más gasta. `ms` es la media de esas vueltas.
 */
export function paceFuel<T extends FuelLap>(laps: T[]): { litres: number; ms: number; used: T[] } | undefined {
  if (!laps.length) return undefined
  const middle = laps.map((l) => l.litres).sort((a, b) => a - b)[(laps.length - 1) >> 1]
  const sane = laps.filter((l) => l.litres <= middle * ODD)
  const best = Math.min(...sane.map((l) => l.ms)), used = sane.filter((l) => l.ms <= best * PACE)
  return { litres: Math.max(...used.map((l) => l.litres)), ms: Math.round(used.reduce((s, l) => s + l.ms, 0) / used.length), used }
}

export interface Combo {
  key: string
  vehicleId: string
  circuitId: string
  /** vueltas con su consumo medido, de la más antigua a la más nueva */
  laps: (FuelLap & { date: string })[]
  /** sesiones de antes de medir cada vuelta: la media más alta que se guardó */
  average?: number
  best: number
  last: string
}

/** Tus coches en cada circuito, lo último que condujiste primero. */
export function combos(acts: Activity[]): Combo[] {
  const all = new Map<string, Combo>()
  for (const a of [...acts].sort((x, y) => x.date.localeCompare(y.date) || x.updatedAt - y.updatedAt)) {
    if (!a.circuitId || !a.lapTimes?.length) continue
    const key = `${a.vehicleId}|${a.circuitId}`
    const c = all.get(key) ?? { key, vehicleId: a.vehicleId, circuitId: a.circuitId, laps: [], best: Infinity, last: '' }
    all.delete(key)
    all.set(key, {
      ...c,
      laps: [...c.laps, ...a.lapTimes.flatMap((ms, i) => (a.lapFuel?.[i] ? [{ ms, litres: a.lapFuel[i], date: a.date }] : []))],
      average: a.fuelPerLap ? Math.max(c.average ?? 0, a.fuelPerLap) : c.average,
      best: Math.min(c.best, ...a.lapTimes),
      last: a.date,
    })
  }
  return [...all.values()].reverse()
}

/** Lo que gastas ahorrando, de normal y a tope: la vuelta que menos gastó, la media de las que van a ritmo y la que más. */
export function levels(laps: FuelLap[]): { low: FuelLap; mid: FuelLap; high: FuelLap } | undefined {
  const pace = paceFuel(laps)
  if (!pace) return undefined
  // una vuelta lentísima (un trompo, detrás del coche de seguridad) no es ahorrar
  const best = Math.min(...pace.used.map((l) => l.ms))
  const low = laps.filter((l) => l.ms <= best * 1.07).reduce((m, l) => (l.litres < m.litres ? l : m))
  return { low, mid: { litres: cents(pace.used.reduce((s, l) => s + l.litres, 0) / pace.used.length), ms: pace.ms }, high: { litres: pace.litres, ms: pace.ms } }
}

/** Litros por kilómetro de un coche, con lo medido en otros circuitos; para uno donde aún no ha rodado. */
export function perKm(list: Combo[], lengthOf: (circuitId: string) => number | undefined): { litres: number; from: { id: string; rate: number }[] } | undefined {
  const known = list.flatMap((c) => {
    const km = lengthOf(c.circuitId), litres = paceFuel(c.laps)?.litres ?? c.average
    return km && litres ? [{ id: c.circuitId, rate: litres / km }] : []
  })
  return known.length ? { litres: known.reduce((s, k) => s + k.rate, 0) / known.length, from: known } : undefined
}

export interface FuelRace {
  fuelPerLap?: number
  lapMs?: number
  raceMin?: number
  raceLaps?: number
  /** vueltas de más por seguridad (1 si no se dice) */
  reserveLaps?: number
  tank?: number
  /** hay vuelta de formación: gasta como una más antes de salir */
  formation?: boolean
  /** paradas que obliga a hacer el reglamento */
  minStops?: number
  /** segundos que se pierden en cada parada, con la entrada y la salida de boxes */
  pitSec?: number
  /** en qué vuelta parar, si se quiere mover; se ajusta a lo que da el depósito */
  at?: (number | undefined)[]
}
export interface FuelStop {
  /** al acabar qué vuelta */
  lap: number
  litres: number
  /** la primera y la última vuelta en que se puede parar sin quedarse sin gasolina ni necesitar otra parada */
  from: number
  to: number
}
export interface FuelPlan {
  /** Vueltas de carrera (por tiempo, la que empieza antes de acabar cuenta). */
  laps: number
  /** Litros de toda la carrera, con la reserva y la vuelta de formación. */
  litres: number
  /** Litros con los que se sale de boxes: todos o, si no caben, el depósito lleno. */
  start: number
  /** Litros que quedan al apagarse el semáforo. */
  grid: number
  stops: FuelStop[]
  /** Vueltas que sobran en meta. */
  spare: number
  /** Vueltas que da un depósito lleno. */
  perTank?: number
  /** Lo que dura la carrera, si se sabe el tiempo de vuelta. */
  ms?: number
}

const cents = (n: number) => Math.round(n * 100) / 100

/** Las vueltas que da tiempo a hacer: parar en boxes también gasta reloj. */
function lapsIn(raceMs: number, lapMs: number, pitMs: number, stops: (laps: number) => number): number {
  let n = Math.ceil(raceMs / lapMs - 1e-9)
  while (n > 1 && (n - 1) * lapMs + stops(n - 1) * pitMs >= raceMs) n--
  return n
}

function basics(o: FuelRace) {
  const f = o.fuelPerLap ?? 0, tank = o.tank || Infinity, form = o.formation ? 1 : 0, pitMs = Math.max(0, o.pitSec ?? 0) * 1000
  const perTank = f > 0 ? Math.floor(tank / f + 1e-9) : 0, min = Math.max(0, Math.floor(o.minStops ?? 0))
  const must = (laps: number) => Math.min(laps - 1, Math.max(min, perTank === Infinity ? 0 : Math.ceil((laps - perTank + form) / perTank)))
  const count = (stops: (laps: number) => number) => (o.raceLaps ? Math.ceil(o.raceLaps) : (o.raceMin ?? 0) > 0 && (o.lapMs ?? 0) > 0 ? lapsIn(o.raceMin! * 60_000, o.lapMs!, pitMs, stops) : 0)
  return { f, tank, form, pitMs, perTank, min, must, count }
}

/** Vueltas, litros y paradas de una carrera. undefined si falta un dato o no vale, o si en el depósito no cabe ni una vuelta. */
export function fuelPlan(o: FuelRace): FuelPlan | undefined {
  const { f, tank, form, pitMs, perTank, must, count } = basics(o)
  if (perTank - form < 1) return undefined
  const laps = count(must)
  if (!(laps > 0)) return undefined
  const reserve = Math.max(0, o.reserveLaps ?? 1), total = (form + laps + reserve) * f, many = must(laps)
  const start = Math.min(total, tank), stops: FuelStop[] = [], spread = many > basics({ ...o, minStops: 0 }).must(laps)
  let level = start - form * f, at = 0
  for (let i = 0; i < many; i++) {
    const after = many - i - 1 // las paradas que quedan detrás de esta
    const to = Math.min(laps - 1 - after, at + (i ? perTank : perTank - form))
    const from = Math.min(to, Math.max(at + 1, Math.ceil(laps + reserve - (after + 1) * perTank - 1e-9)))
    // la que obliga la gasolina, lo más tarde posible; las que obliga el reglamento, repartidas
    const lap = Math.min(to, Math.max(from, Math.round(o.at?.[i] ?? (spread ? (laps * (i + 1)) / (many + 1) : to))))
    level -= (lap - at) * f
    const full = Math.max(level, Math.min(tank, (laps + reserve - lap) * f))
    stops.push({ lap, litres: cents(full - level), from, to })
    level = full
    at = lap
  }
  return {
    laps, litres: cents(total), start: cents(start), grid: cents(start - form * f), stops, spare: cents(level / f - (laps - at)),
    perTank: perTank === Infinity ? undefined : perTank, ms: o.lapMs ? laps * o.lapMs + many * pitMs : undefined,
  }
}

/** Litros en el depósito al acabar una vuelta, antes de parar. */
export const levelAt = (plan: FuelPlan, perLap: number, lap: number): number => plan.grid + plan.stops.filter((s) => s.lap < lap).reduce((n, s) => n + s.litres, 0) - lap * perLap

/** Lo que habría que gastar por vuelta para hacer una parada menos. `worth`: segundos por vuelta que puedes perder ahorrando y aun así salir ganando. */
export function stopSaver(o: FuelRace, plan: FuelPlan): { perLap: number; less: number; share: number; worth?: number } | undefined {
  const { f, tank, form, pitMs, min, count } = basics(o), fewer = plan.stops.length - 1
  if (fewer < min || tank === Infinity) return undefined
  const laps = count(() => fewer), perLap = Math.floor((tank / Math.ceil((laps + form) / (fewer + 1))) * 100 + 1e-9) / 100
  if (perLap >= f || perLap < f * 0.85) return undefined // ahorrar más de un 15 % ya no es correr
  return { perLap, less: cents(f - perLap), share: 1 - perLap / f, worth: pitMs ? pitMs / 1000 / laps : undefined }
}
