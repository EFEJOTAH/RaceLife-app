import { buildProfile, type LapProfile, type RawFrame } from '../analysis/profile'
import { slips } from '../analysis/slip'
import type { LapTrace } from '../domain/types'
import type { LatLon } from '../lib/geo'

/**
 * Una muestra del juego, ya en el formato común de todos los juegos: distancia recorrida en la sesión (m), posición en el mundo (m),
 * velocidad (km/h) y, si el juego los da, pedales (0–1), volante, marcha, sector, combustible y la hora de la muestra (ms).
 */
export type Sample = {
  dist: number
  rpm?: number
  x: number
  z: number
  kmh: number
  gas?: number
  brake?: number
  steer?: number
  gear?: number
  /** reloj del juego o del lector en ms: da el tiempo entre muestras con más precisión que la hora de llegada */
  ts?: number
  /** índice del sector actual */
  sector?: number
  /** tiempo (ms) del último sector completado */
  lastSector?: number
  /** litros en el depósito */
  fuel?: number
  /** cronómetro del tramo que enseña el juego (ms); solo Rally lo da */
  clock?: number
  /** giro de las cuatro ruedas (rad/s) y cuántas pisan fuera de la pista, si el juego lo da */
  w?: number[]
  off?: number
}
export type LapRun = {
  distanceM: number
  trace: LatLon[]
  maxKmh: number
  /** tiempos de sector de la vuelta, en orden */
  sectors?: number[]
  /** litros gastados en la vuelta */
  fuelL?: number
  /** con cuánta gasolina, qué goma y qué temperaturas se hizo */
  cond?: LapTrace['cond']
  /** la vuelta remuestreada cada 5 m, para compararla con otra */
  profile?: LapProfile
  /** tiempo real al volante (ms) mientras se recorría esto: las pausas largas sin muestras no cuentan */
  driveMs?: number
  /** metros de la vuelta cronometrada, sin lo rodado antes de la salida (espera, vuelta anulada); si falta, vale `distanceM` */
  lapM?: number
  /** distancia en línea recta entre donde empezó y donde acabó la vuelta cronometrada: en una vuelta entera es casi cero */
  closeM?: number
  /** el seguimiento empezó con la vuelta ya en marcha: no vale para dibujar el mapa ni para medir el circuito */
  cut?: boolean
}

const REFUEL_LITERS = 0.5 // si el depósito sube más que esto, se ha repostado: esa vuelta no dice lo que se gasta
const MAX_FRAMES = 120000 // a 60 muestras por segundo, media hora: la vuelta más larga cabe y una sesión sin vueltas no llena la memoria
const PAUSE_MS = 1000 // un hueco así entre muestras es una pausa o un menú: no es tiempo de vuelta
const TRACE_STEP_M = 2
const TELEPORT_M = 150 // a 60 muestras por segundo ni a 300 km/h se avanzan 150 m entre dos muestras

const CLOCK_START_MS = 2000 // si el cronómetro ya iba por encima al empezar a seguir, se perdió la salida

type Frame = RawFrame & { clock?: number; w?: number[] }

const M_PER_DEG = 111320 // los metros del mundo del juego se pasan a grados cerca del ecuador: el dibujo sale con su forma real

/** El reloj de las muestras sin los huecos de las pausas. */
function drivingClock(frames: RawFrame[]): RawFrame[] {
  let gap = 0
  return frames.map((f, i) => {
    const step = i ? f.t - frames[i - 1].t : 0
    if (step > PAUSE_MS) gap += step
    return { ...f, t: f.t - gap }
  })
}

/** La muestra que habría en el instante `t`, entre dos seguidas: la meta casi nunca cae justo en una. */
function between(a: Frame, b: Frame, t: number): Frame {
  const k = (t - a.t) / (b.t - a.t), near = k < 0.5 ? a : b
  const lerp = (key: 'd' | 'kmh' | 'gas' | 'brake' | 'steer' | 'x' | 'z') => a[key] + (b[key] - a[key]) * k
  return { ...near, t, d: lerp('d'), kmh: lerp('kmh'), gas: lerp('gas'), brake: lerp('brake'), steer: lerp('steer'), x: lerp('x'), z: lerp('z') }
}

/**
 * La vuelta cronometrada son los últimos `ms` al volante antes de cruzar la meta: así se quita lo rodado antes de la salida y el
 * tiempo de la traza coincide con el oficial del juego. Devuelve [] si no hay muestras de la vuelta entera.
 */
function timedLap(frames: RawFrame[], ms: number): RawFrame[] {
  const f = drivingClock(frames)
  const end = f[f.length - 1]?.t
  if (end === undefined || end - f[0].t < ms - Math.max(1000, ms * 0.02)) return []
  let i = f.length - 1
  while (i > 0 && f[i].t > end - ms) i--
  const cut = f[i].t < end - ms && f[i + 1] ? [between(f[i], f[i + 1], end - ms), ...f.slice(i + 1)] : f.slice(i)
  const { t, d } = cut[0]
  const k = end > t ? ms / (end - t) : 1
  return cut.map((x) => ({ ...x, d: x.d - d, t: (x.t - t) * k }))
}

/** Sin tiempo oficial, la vuelta empieza cuando el coche se pone en marcha, no cuando empezó la espera en la salida. */
function fromMoving(frames: RawFrame[]): RawFrame[] {
  let i = 0
  while (i + 1 < frames.length && frames[i + 1].d <= frames[0].d) i++
  return drivingClock(frames.slice(i))
}

/**
 * Con el cronómetro del juego (Rally) la vuelta va de la salida a la meta exactas y su tiempo es el del cronómetro: fuera la espera
 * en la salida, lo rodado tras la meta y la parada. Devuelve undefined si no hay cronómetro o se perdió la salida.
 */
function byClock(frames: Frame[]): RawFrame[] | undefined {
  const c = (i: number) => frames[i].clock ?? 0
  let e = frames.length - 1
  while (e >= 0 && c(e) <= 0) e--
  if (e < 0) return undefined
  while (e > 0 && c(e - 1) === c(e)) e-- // el cronómetro se para en la meta: la primera muestra con el tiempo final
  let s = e
  while (s > 0 && c(s - 1) > 0 && c(s - 1) <= c(s)) s--
  if (c(s) > CLOCK_START_MS) return undefined
  const from = Math.max(0, s - 1) // la última muestra en la salida, con el cronómetro a cero
  return frames.slice(from, e + 1).map((f, i) => ({ ...f, d: f.d - frames[from].d, t: i === 0 && from < s ? 0 : f.clock! }))
}

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)

/** Si el juego no da sectores, la app parte la vuelta en tres tramos de igual distancia con el tiempo de la traza. */
export function thirdsOf(p: { t: number[] } | undefined, ms?: number): number[] | undefined {
  if (!p || !ms || p.t.length < 9) return undefined
  const at = (f: number) => p.t[Math.round(f * (p.t.length - 1))]
  const a = at(1 / 3), b = at(2 / 3), end = p.t[p.t.length - 1]
  if (!(a > 0 && b > a && end > b)) return undefined
  const k = ms / end // la traza puede acabar un poco antes o después del tiempo oficial
  const s1 = Math.round(a * k), s2 = Math.round((b - a) * k)
  return [s1, s2, ms - s1 - s2]
}

/** Los sectores solo valen si suman el tiempo de la vuelta; algunos juegos los dan acumulados desde la salida y entonces se restan. */
function lapSectors(s: number[], ms?: number): number[] | undefined {
  if (s.length < 2 || s.length > 8) return undefined
  if (!ms) return s
  const near = (n: number) => Math.abs(n - ms) <= 1000
  if (near(sum(s))) return s
  if (near(s[s.length - 1]) && s.every((v, i) => i === 0 || v > s[i - 1])) return s.map((v, i) => v - (i ? s[i - 1] : 0))
  return undefined
}

/** Quita lo que no se sabe: así no se guarda un campo vacío. */
const defined = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

/** La parte cronometrada de unas muestras: su traza cada 5 m, su longitud, si acaba donde empezó y si le falta la salida. */
function measure(frames: Frame[], ms?: number): Pick<LapRun, 'profile' | 'lapM' | 'closeM' | 'cut'> {
  const clocked = byClock(frames)
  const timed = clocked ?? (ms ? timedLap(frames, ms) : fromMoving(frames))
  const first = timed[0], final = timed[timed.length - 1]
  slips(timed)
  const placed = timed.length > 1 && [first.x, first.z, final.x, final.z].every(Number.isFinite)
  return {
    profile: buildProfile(timed),
    lapM: (clocked || ms) && final ? final.d : undefined,
    closeM: placed ? Math.hypot(first.x - final.x, first.z - final.z) : undefined,
    cut: (!clocked && !!ms && !final) || undefined,
  }
}

/** Va acumulando las muestras de la vuelta en curso; `lap()` entrega lo recorrido desde la vuelta anterior y empieza de nuevo. */
export function createRun() {
  let start: number | undefined
  let last: number | undefined
  let trace: LatLon[] = []
  let maxKmh = 0
  let stash: LapRun | undefined // lo recorrido antes del último reinicio de la sesión
  let stashFrames: Frame[] = [] // sus muestras: si el aviso de vuelta llega tras el reinicio del contador (Rally en karting, a veces circuitos), la vuelta está aquí
  let sectors: number[] = []
  let lastSector: number | undefined
  let fuelStart: number | undefined
  let fuelNow: number | undefined
  let refuelled = false
  let frames: Frame[] = []
  let driveMs = 0
  let lastTs: number | undefined
  const reset = (dist?: number) => {
    driveMs = 0
    start = dist
    trace = []
    maxKmh = 0
    sectors = []
    fuelStart = fuelNow
    refuelled = false
    frames = []
  }
  return {
    sample(s: Sample): void {
      if (![s.dist, s.x, s.z, s.kmh].every(Number.isFinite)) return
      if (!s.dist && !s.x && !s.z && !s.kmh) return // menús y esperas: Rally los manda con todo a cero; si entraran, el mapa saldría con una raya hasta (0, 0) y la duración sumaría el tiempo de espera
      if (last !== undefined && s.dist < last - 1) {
        // la sesión se reinició: el contador vuelve a cero; lo anterior se guarda por si hay que registrarlo como abandonado
        // menos de 100 m (lo rodado tras la meta) no es un intento: guardarlo haría que el siguiente se midiera como ese resto
        if (start !== undefined && last - start >= 100) { stash = { distanceM: Math.max(0, last - start), trace, maxKmh, driveMs }; stashFrames = frames } // sin sectores ni consumo: un intento cortado no cuenta para eso
        reset(s.dist)
      }
      start ??= s.dist
      last = s.dist
      const now = s.ts ?? Date.now()
      if (lastTs !== undefined && now > lastTs && now - lastTs < 2000) driveMs += now - lastTs // más de 2 s sin muestras es una pausa
      lastTs = now
      const p: LatLon = [s.z / M_PER_DEG, s.x / M_PER_DEG]
      let prev: LatLon | undefined = trace[trace.length - 1]
      if (prev && Math.hypot(p[0] - prev[0], p[1] - prev[1]) * M_PER_DEG > TELEPORT_M) { trace = []; prev = undefined } // el juego recolocó el coche: no se une con una raya
      if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) * M_PER_DEG >= TRACE_STEP_M) trace.push(p)
      if (s.kmh > maxKmh) maxKmh = s.kmh
      if (frames.length >= MAX_FRAMES) frames.splice(0, MAX_FRAMES / 4) // se conserva lo último, que es lo que se cronometra
      frames.push({ d: s.dist - start, t: now, kmh: s.kmh, gas: s.gas ?? 0, brake: s.brake ?? 0, steer: s.steer ?? 0, gear: s.gear ?? 0, x: s.x, z: s.z, rpm: s.rpm, clock: s.clock, w: s.w, off: s.off })
      if (Number.isFinite(s.fuel) && (s.fuel ?? 0) > 0) {
        if (fuelNow !== undefined && s.fuel! - fuelNow >= REFUEL_LITERS) refuelled = true
        fuelNow = s.fuel
        fuelStart ??= s.fuel
      }
      // al cambiar de sector, el juego da el tiempo del que se acaba de terminar; solo se apunta si están todos los anteriores de la vuelta
      if (s.sector !== undefined && s.sector !== lastSector) {
        if (lastSector === 0) sectors = []
        if (lastSector !== undefined && sectors.length === lastSector && (s.lastSector ?? 0) > 0) sectors.push(s.lastSector!)
        lastSector = s.sector
      }
    },
    /** Lo recorrido en un intento que no llegó a meta: lo de antes del último reinicio o, si no lo hubo, lo acumulado hasta ahora. */
    abandoned(): LapRun | undefined {
      const r = stash ?? this.lap()
      stash = undefined
      stashFrames = []
      return r
    },
    /** Acaba una vuelta que no vale: lo rodado se queda, pero su gasolina no es de la siguiente. */
    skipLap(): void {
      fuelStart = fuelNow
      refuelled = false
    },
    /** Lo recorrido en el intento en curso, sin consumirlo. */
    peekDistanceM(): number {
      return start === undefined || last === undefined ? 0 : Math.max(0, last - start)
    },
    /** `ms` es el tiempo oficial de la vuelta; `at`, cuándo se cruzó la meta (reloj de las muestras) si el aviso llega tarde. */
    lap(ms?: number, at?: number): LapRun | undefined {
      if (start === undefined || last === undefined) return undefined
      // el contador de distancia se reinició justo al cruzar la meta: la vuelta que se acaba de terminar es la guardada, no los metros de la siguiente
      if (stash && stashFrames.length && last - start < 100 && (at === undefined || at >= stashFrames[stashFrames.length - 1].t)) {
        const old = { ...stash, ...measure(stashFrames, ms) }
        stash = undefined
        stashFrames = []
        return defined({ ...old, sectors: thirdsOf(old.profile, ms) })
      }
      // lo posterior al cruce de meta ya es de la vuelta siguiente
      let n = frames.length
      if (at !== undefined) while (n > 1 && frames[n - 1].t > at) n--
      const a = frames[n - 1], b = frames[n]
      const line = a && b && at !== undefined && at > a.t && b.t - a.t < PAUSE_MS ? between(a, b, at) : undefined
      const after = line ? [line, ...frames.slice(n)] : frames.slice(Math.max(0, n - 1))
      const end = line ? start + line.d : n < frames.length ? start + a.d : last
      const lap = measure(line ? [...frames.slice(0, n), line] : frames.slice(0, n), ms)
      const distanceM = Math.max(0, end - start)
      // el aviso de la vuelta puede llegar antes que la muestra que cierra el último sector: ese se saca restando
      let done = sectors
      if (ms && lastSector && sectors.length === lastSector) done = ms - sum(sectors) > ms * 0.08 ? [...sectors, ms - sum(sectors)] : []
      const used = fuelStart !== undefined && fuelNow !== undefined ? fuelStart - fuelNow : 0
      const wholeLap = !lap.cut && (lap.lapM === undefined || distanceM - lap.lapM < 100) // con rodaje de más o de menos no es el consumo de una vuelta
      const out: LapRun = defined({
        distanceM,
        trace,
        maxKmh,
        driveMs,
        ...lap,
        sectors: lapSectors(done, ms) ?? thirdsOf(lap.profile, ms),
        fuelL: wholeLap && !refuelled && used > 0.05 && used < 100 ? Math.round(used * 100) / 100 : undefined,
      })
      reset(end)
      frames = after.map((f) => ({ ...f, d: f.d - after[0].d }))
      return out
    },
  }
}
