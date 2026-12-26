// Resultados del simulador: de lo que manda el juego a la clasificación final de la qualy y de la carrera, el palmarés y los trofeos.
// Sin pantalla ni base de datos.
import type { Live, LiveCar } from '../telemetry/live'

export type ResultKind = 'quali' | 'race'
export type ResultRow = Pick<LiveCar, 'place' | 'name' | 'car' | 'model' | 'cls' | 'laps' | 'best' | 'gap' | 'gapLaps' | 'stops' | 'fin' | 'me' | 'tyre'> & {
  /** se fue antes del final (desconectado): se queda con lo último que llevaba */
  gone?: boolean
}
/** Una vuelta mía; `ms` 0 = sin tiempo (anulada); `s` = sus tres sectores, si el juego los da. */
export interface MyLap { n: number; ms: number; s?: number[] }
export interface Result {
  id: string
  at: number
  updatedAt: number
  game: string
  track: string
  kind: ResultKind
  rows: ResultRow[]
  /** cayó la bandera a cuadros (para mí, en carrera) */
  done: boolean
  /** mi puesto en la clase al empezar la carrera */
  grid?: number
  /** mi vuelta a vuelta (las carreras guardadas antes no lo tienen) */
  laps?: MyLap[]
  /** segundos que quedaban: si suben, la sesión se reinició */
  left: number
}

/** La categoría como la pinta el WEC: rojo Hypercar, azul LMP2, morado LMP3, naranja GT. */
export function classOf(cls: string): { key: string; label: string } {
  if (/hyper|lmh|lmdh|gtp/i.test(cls)) return { key: 'hyper', label: 'Hypercar' }
  if (/lmp2/i.test(cls)) return { key: 'lmp2', label: 'LMP2' }
  if (/lmp3/i.test(cls)) return { key: 'lmp3', label: 'LMP3' }
  if (/gt/i.test(cls)) return { key: 'gt', label: /lmgt3/i.test(cls) ? 'LMGT3' : /gte/i.test(cls) ? 'GTE' : /gt4/i.test(cls) ? 'GT4' : 'GT3' }
  return { key: 'none', label: cls }
}

/** Puesto dentro de su categoría; `rows` va ya ordenada. */
export const classPlace = (rows: ResultRow[], row: ResultRow): number => rows.filter((r) => r.cls === row.cls).indexOf(row) + 1
export const classSize = (rows: ResultRow[], row: ResultRow): number => rows.filter((r) => r.cls === row.cls).length
const me = (r?: { rows: ResultRow[] }) => r?.rows.find((x) => x.me)

const row = (c: LiveCar): ResultRow => ({ place: c.place, name: c.name, car: c.car, model: c.model, cls: c.cls, laps: c.laps, best: c.best, gap: c.gap, gapLaps: c.gapLaps, stops: c.stops, fin: c.fin, me: c.me, tyre: c.tyre })

/** Apunta la vuelta que acabo de cerrar; si el juego tarda una foto en dar su tiempo, se corrige con la siguiente. */
function lapsSoFar(same: Result | undefined, kind: ResultKind, mine?: LiveCar): MyLap[] | undefined {
  const laps = same?.laps
  if (!mine || mine.laps < 1 || (kind === 'race' && same?.done)) return laps // tras la bandera, la vuelta de honor no cuenta
  const had = laps?.find((l) => l.n === mine.laps)
  if (had && !(mine.last > 0)) return laps
  const s = mine.last > 0 && mine.sec?.every((t) => t > 0) ? mine.sec : undefined
  const lap: MyLap = { n: mine.laps, ms: Math.max(0, mine.last), ...(s ? { s } : {}) }
  return [...(laps ?? []).filter((l) => l.n !== mine.laps), lap].sort((a, b) => a.n - b.n)
}

/** La clasificación tras recibir otra foto del juego; `undefined` si no es qualy ni carrera. */
export function follow(prev: Result | undefined, live: Live, now: number): Result | undefined {
  const s = live.session
  const kind = live.kind || s?.kind
  if ((kind !== 'quali' && kind !== 'race') || !live.cars.length) return undefined
  const left = s?.left ?? -1
  const cur = live.cars.map(row)
  const mine = cur.find((r) => r.me), before = me(prev)
  const restarted = !!prev && ((!!mine && !!before && mine.laps < before.laps) || (left >= 0 && prev.left >= 0 && left - prev.left > 60))
  const same = prev && !restarted && prev.game === live.game && prev.track === live.track && prev.kind === kind && now - prev.updatedAt < 15 * 60_000 ? prev : undefined
  const gone = (same?.rows ?? []).filter((r) => !cur.some((c) => c.name === r.name && c.car === r.car)).map((r) => ({ ...r, gone: true }))
  const rows = [...cur, ...gone]
  // la parrilla se apunta antes del verde; si se llega tarde, con la primera foto de la vuelta 0
  let grid = same?.grid
  if (kind === 'race' && mine && mine.laps === 0 && (grid === undefined || (s?.phase ?? 5) < 5)) grid = classPlace(rows, mine)
  const laps = lapsSoFar(same, kind, live.cars.find((c) => c.me))
  return {
    id: same?.id ?? `${now}-${kind}`,
    at: same?.at ?? now,
    updatedAt: now,
    game: live.game,
    track: live.track,
    kind,
    rows,
    done: !!same?.done || (kind === 'race' ? !!mine && (mine.fin ?? 0) > 0 : !!live.over || s?.phase === 8 || (mine?.fin ?? 0) > 0),
    ...(grid !== undefined ? { grid } : {}),
    ...(laps ? { laps } : {}),
    left,
  }
}

/** Sin un tiempo (qualy) o una vuelta (carrera) no hay nada que guardar. */
export const worthKeeping = (r: Result): boolean => r.rows.some((x) => (r.kind === 'quali' ? x.best > 0 : x.laps > 0))

const WEEKEND_MS = 3 * 3600_000
export interface Weekend { quali?: Result; race?: Result }

/** Cada carrera con su qualy (la última del mismo circuito en las tres horas de antes); la más reciente primero. */
export function weekends(all: Result[]): Weekend[] {
  const sorted = [...all].sort((a, b) => a.at - b.at)
  const out: Weekend[] = []
  for (const r of sorted) {
    if (r.kind === 'quali') { out.push({ quali: r }); continue }
    const open = [...out].reverse().find((w) => !w.race && w.quali!.game === r.game && w.quali!.track === r.track && r.at - w.quali!.at < WEEKEND_MS)
    if (open) open.race = r
    else out.push({ race: r })
  }
  return out.sort((a, b) => (b.race ?? b.quali)!.at - (a.race ?? a.quali)!.at)
}

/** Dónde salí en la carrera, en mi categoría: lo que se apuntó antes del verde o, si no, el puesto de la qualy. */
function gridOf(w: Weekend): number | undefined {
  const q = me(w.quali)
  return w.race?.grid ?? (q ? classPlace(w.quali!.rows, q) : undefined)
}

/** Una carrera acabada, de la salida a la meta; sin `finish`, abandono o descalificación. */
export interface Trip { id: string; at: number; track: string; grid?: number; finish?: number }

/** Mis carreras de la más antigua a la más reciente. */
export function journey(all: Result[]): Trip[] {
  return weekends(all).reverse().flatMap((w) => {
    const m = me(w.race), fin = m?.fin ?? 0
    if (!w.race || !m || (fin === 0 && !w.race.done)) return [] // la dejé antes del final: no cuenta
    return [{ id: w.race.id, at: w.race.at, track: w.race.track, grid: gridOf(w), finish: fin >= 2 ? undefined : classPlace(w.race.rows, m) }]
  })
}

export interface Career {
  races: number
  wins: number
  seconds: number
  thirds: number
  podiums: number
  poles: number
  fastest: number
  retired: number
  gained: number
  best: number
}
/** El palmarés, contando solo mi puesto en mi categoría. */
export function career(all: Result[]): Career {
  const c: Career = { races: 0, wins: 0, seconds: 0, thirds: 0, podiums: 0, poles: 0, fastest: 0, retired: 0, gained: 0, best: 0 }
  for (const w of weekends(all).reverse()) {
    const q = me(w.quali)
    const pole = !!q && q.best > 0 && classPlace(w.quali!.rows, q) === 1
    if (pole) c.poles++
    const m = me(w.race)
    if (!w.race || !m) continue
    const fin = m.fin ?? 0
    if (fin === 0 && !w.race.done) continue // la dejé antes del final: no cuenta
    c.races++
    if (fin >= 2) { c.retired++; continue }
    const pos = classPlace(w.race.rows, m)
    const times = w.race.rows.filter((r) => r.cls === m.cls && r.best > 0).map((r) => r.best)
    const fast = m.best > 0 && m.best <= Math.min(...times)
    if (fast) c.fastest++
    if (pos === 1) c.wins++
    if (pos === 2) c.seconds++
    if (pos === 3) c.thirds++
    if (!c.best || pos < c.best) c.best = pos
    const from = gridOf(w)
    if (from !== undefined) c.gained += from - pos
  }
  c.podiums = c.wins + c.seconds + c.thirds
  return c
}
