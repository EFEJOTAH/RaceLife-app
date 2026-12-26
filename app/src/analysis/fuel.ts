import { paceFuel } from '../domain/fuel'
/** Cálculo de combustible por vuelta, portado de FuelCalculator de AiMotor: mediana contra valores raros, vueltas con repostaje descartadas, ventana móvil, combustible hasta meta, paradas y objetivo de ahorro. */
export type FuelStatus = 'unknown' | 'critical' | 'low' | 'adequate' | 'plenty'

export interface FuelSnapshot {
  liters?: number
  perLap?: number
  lapsLeft?: number
  last?: number
  min?: number
  max?: number
  samples: number
  noBurn: boolean
  status: FuelStatus
  toFinish?: number
  toAdd?: number
  stops?: number
  saveTarget?: number
  /** Fracción del consumo medio que hay que ahorrar (0,1 = un 10 %). Negativo: sobra. */
  saveDelta?: number
}

const MAX_BURN_OVER_MEDIAN = 1.6
const MIN_OUTLIER_PEERS = 2
const MAX_LAP_LITERS = 50
const REFUEL_LITERS = 0.5
const PACE_WINDOW = 30

const median = (v: number[]): number => {
  const a = [...v].sort((x, y) => x - y), m = a.length >> 1
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2
}

export function classify(lapsLeft?: number): FuelStatus {
  if (lapsLeft === undefined) return 'unknown'
  return lapsLeft < 1 ? 'critical' : lapsLeft < 2 ? 'low' : lapsLeft < 5 ? 'adequate' : 'plenty'
}

/** Paradas necesarias para llegar: cada depósito lleno rinde capacidad − una vuelta de margen. */
export function refuelStops(toFinish?: number, inTank?: number, capacity?: number, perLap?: number): number | undefined {
  if (toFinish === undefined || inTank === undefined || !capacity || capacity <= 0 || !perLap || perLap <= 0) return undefined
  if (toFinish <= capacity + 1e-6 || toFinish <= inTank + 1e-6) return undefined
  return Math.max(1, Math.ceil((toFinish - inTank) / Math.max(capacity - perLap, perLap) - 1e-9))
}

export function createFuel(opts: { window?: number; safety?: number } = {}) {
  const win = opts.window ?? 5, safety = opts.safety ?? 1
  let samples: number[] = []
  /** las vueltas medidas con su tiempo: con ellas el consumo sale de las que van a ritmo, no de la última */
  let timed: { ms: number; litres: number }[] = []
  let held: number | undefined
  let latest: number | undefined, prev: number | undefined
  let start: number | undefined
  let added = 0, atLine = false, hadAdd = false, noBurn = false

  const startLap = (line: boolean) => { start = latest; added = 0; atLine = line; hadAdd = false }
  const push = (burn: number) => {
    const h = held
    held = undefined
    if (samples.length >= MIN_OUTLIER_PEERS && burn > MAX_BURN_OVER_MEDIAN * median(samples)) {
      if (h === undefined) { held = burn; return } // un valor raro espera a ver si se repite
      samples.push(h)
    }
    samples.push(burn)
    samples = samples.slice(-win)
  }

  return {
    /** Litros en el depósito; se puede llamar en cada muestra o solo al cruzar meta. */
    frame(liters: number, pit = false): void {
      if (!Number.isFinite(liters) || liters < 0) return
      latest = liters
      if (start === undefined) start = liters
      if (prev !== undefined) {
        const d = liters - prev
        if (d > 0 && (pit || d >= REFUEL_LITERS)) { added += d; hadAdd = true }
      }
      prev = liters
    },
    /** Se cruzó meta: la vuelta cuenta si empezó en meta y no se repostó. */
    lap(ms?: number): void {
      if (start !== undefined && latest !== undefined && atLine && !hadAdd) {
        const burn = Math.max(0, start + added - latest)
        if (burn < 0.001) noBurn = true
        else if (burn <= MAX_LAP_LITERS) { noBurn = false; push(burn); if (ms) timed = [...timed, { ms, litres: burn }].slice(-PACE_WINDOW) }
      }
      startLap(true)
    },
    reset(): void { samples = []; timed = []; held = undefined; latest = prev = start = undefined; added = 0; atLine = hadAdd = noBurn = false },
    snapshot(x: { tank?: number; lapsToFinish?: number } = {}): FuelSnapshot {
      const perLap = paceFuel(timed)?.litres ?? (samples.length ? samples.reduce((a, b) => a + b, 0) / samples.length : undefined)
      const lapsLeft = perLap && latest !== undefined ? latest / perLap : undefined
      const lt = x.lapsToFinish && x.lapsToFinish > 0 ? x.lapsToFinish : undefined
      const toFinish = lt !== undefined && perLap ? (lt + safety) * perLap : undefined
      let toAdd = toFinish !== undefined && latest !== undefined ? Math.max(0, toFinish - latest) : undefined
      if (toAdd !== undefined && x.tank !== undefined && latest !== undefined) toAdd = Math.min(toAdd, Math.max(0, x.tank - latest))
      const saveTarget = lt !== undefined && latest !== undefined ? latest / (lt + Math.min(safety, lt * 0.05)) : undefined
      return {
        liters: latest, perLap, lapsLeft, samples: samples.length, noBurn,
        last: samples.at(-1), min: samples.length ? Math.min(...samples) : undefined, max: samples.length ? Math.max(...samples) : undefined,
        status: classify(lapsLeft), toFinish, toAdd, stops: refuelStops(toFinish, latest, x.tank, perLap),
        saveTarget, saveDelta: saveTarget !== undefined && perLap ? (perLap - saveTarget) / perLap : undefined,
      }
    },
  }
}
