// La sesión en directo (apartado Sesión): la última clasificación que manda el juego y los puntos por donde pasan los coches, que dibujan el circuito.
import { readLocal, writeLocal } from '../lib/store'
export interface LiveCar {
  id: number
  place: number
  name: string
  car: string
  /** modelo del coche («Ferrari 499P»), si el juego lo da aparte del nombre del equipo */
  model?: string
  cls: string
  laps: number
  /** milisegundos; 0 o negativo = sin tiempo */
  best: number
  last: number
  pit: boolean
  /** compuesto de neumáticos; vacío si el juego no lo dice */
  tyre: string
  me: boolean
  x: number
  z: number
  /** segundos y vueltas detrás del líder y del coche de delante (solo rFactor 2 y Le Mans Ultimate) */
  gap?: number
  gapLaps?: number
  int?: number
  intLaps?: number
  stops?: number
  /** litros que lleva y goma que le queda en cada rueda (%); solo rFactor 2 y Le Mans Ultimate */
  fuel?: number
  wear?: number[] | null
  /** 1 = en meta, 2 = abandono, 3 = descalificado (rFactor 2 y Le Mans Ultimate) */
  fin?: number
  /** sectores de la última vuelta y los mejores del piloto, en ms; 0 = sin dato */
  sec?: number[]
  own?: number[]
  /** por qué parte de la vuelta va, de 0 a 1, y lo que el juego calcula que tarda en darla (ms) */
  on?: number | null
  est?: number
  /** cuándo cruzó la meta por última vez, en el reloj de la sesión (s); solo rFactor 2 y Le Mans Ultimate */
  start?: number
}
export interface SessionInfo {
  /** en carrera las diferencias son en pista; en prácticas y clasificación, por mejor vuelta */
  race: boolean
  /** para guardar resultados; los juegos que no lo dicen no lo mandan */
  kind?: 'practice' | 'quali' | 'warmup' | 'race'
  /** vueltas totales si la carrera es a vueltas; 0 o nada si es por tiempo */
  laps?: number
  /** segundos que quedan; -1 si la sesión no va por tiempo */
  left: number
  /** 5 = bandera verde, 6 = amarilla en todo el circuito, 7 = parada, 8 = terminada (fases de rFactor 2) */
  phase: number
  air: number
  road: number
  /** lluvia y agua en la trazada (%), y mis sanciones por cumplir (rFactor 2 y Le Mans Ultimate) */
  rain?: number
  wet?: number
  /** hay amarilla en algún sector, aunque no sea donde estoy */
  yellow?: boolean
  pen?: number
  /** puntos por salirme de los límites de pista y a cuántos llega la sanción (Le Mans Ultimate) */
  cuts?: number
  cutsMax?: number
}
export interface Live {
  game: string
  track: string
  /** vacío en los juegos que solo dan posiciones (ACC, AC EVO): no hay tabla */
  cars: LiveCar[]
  session?: SessionInfo
  /** la bandera que me enseñan ahora mismo ('yellow', 'blue'…), en los juegos que la dicen */
  flag?: string
  /** qualy o carrera, y si ya cayó la bandera, en los juegos que no dan `session` (AMS2, RaceRoom) */
  kind?: string
  over?: boolean
  at: number
}

let state: Live | undefined
const listeners = new Set<() => void>()

/* La última sesión con tabla se queda en «Sesión» aunque se cierre el juego o la app. */
const LAST_KEY = 'racelife-last-session'
function stored(): Live | undefined {
  const s = readLocal(LAST_KEY) as Live | null | undefined
  return s && Array.isArray(s.cars) && s.cars.length ? s : undefined
}
let last = stored()
let savedAt = 0
function keep(s: Live): void {
  last = s
  if (Math.abs(s.at - savedAt) < 3000) return
  savedAt = s.at
  // sin mi nombre: el juego puede dar el real
  writeLocal(LAST_KEY, { ...s, cars: s.cars.map((c) => (c.me ? { ...c, name: 'Tú' } : c)) })
}
/** Qué se ve en «Sesión»: lo que llega con tabla; si no llega, la última (salvo que ahora corra un juego distinto, sin tabla). */
export function shownSession(now: number): { data?: Live; on: boolean } {
  const fresh = state && now - state.at < 10_000 ? state : undefined
  if (fresh?.cars.length) return { data: fresh, on: true }
  if (last && (!fresh || fresh.game === last.game)) return { data: last, on: false }
  return { data: fresh, on: !!fresh }
}

function publish(next: Omit<Live, 'at'>): void {
  // hay juegos que no dicen el circuito en cada aviso: vale el último que dijeron
  state = { ...next, track: next.track || (state?.game === next.game ? state.track : ''), at: Date.now() }
  if (next.cars.length) keep(state)
  listeners.forEach((l) => l())
}

/** Corriendo en línea el juego no manda la gasolina ni las gomas de los demás: pone a todos lo mismo. Eso no es un dato. */
function blank(cars: LiveCar[]): void {
  const others = cars.filter((c) => !c.me && c.laps > 0)
  const same = (of: (c: LiveCar) => unknown) => others.length > 3 && new Set(others.map((c) => JSON.stringify(of(c)))).size === 1
  const fuel = same((c) => c.fuel), wear = same((c) => c.wear)
  if (fuel || wear) for (const c of cars) if (!c.me) Object.assign(c, fuel && { fuel: undefined }, wear && { wear: undefined })
}

/**
 * Con la carrera acabada el juego sigue dando distancias, pero de la vuelta de vuelta a boxes. Las buenas son las de meta: a los que han
 * llegado, por cuándo la cruzaron; a los que faltan, la última de antes de que llegara el líder.
 */
function settle(cars: LiveCar[], before?: Live): void {
  const lead = cars[0]
  if (lead?.fin !== 1 || !lead.start) return
  const old = new Map(before?.cars.map((c) => [c.id, c])), ended = before?.cars[0]?.fin === 1
  for (const c of cars) { const was = old.get(c.id); if (c.fin === 1 && was?.fin === 1) c.start = was.start } // al pasar otra vez por meta ya no cuenta
  cars.forEach((c, i) => {
    if (!i) return void Object.assign(c, { gap: 0, gapLaps: 0, int: 0, intLaps: 0 })
    if (c.fin !== 1) { const was = ended ? old.get(c.id) : c; return void Object.assign(c, { gap: was?.gap, gapLaps: was?.gapLaps, int: was?.int, intLaps: was?.intLaps }) }
    const to = (a: LiveCar) => { const laps = Math.max(0, a.laps - c.laps), s = c.start! - a.start!; return laps ? { s: 0, laps } : { s: a.fin === 1 && s >= 0 ? s : undefined, laps: 0 } }
    const all = to(lead), next = to(cars[i - 1])
    // quien llegó antes que el de delante va detrás por una sanción: cuánto les separa no se sabe
    Object.assign(c, { gap: next.s === undefined ? undefined : all.s, gapLaps: all.laps, int: next.s, intLaps: next.laps })
  })
}

export function onStandings(e: { game: string; track?: string; session?: SessionInfo; kind?: string; over?: boolean; flag?: string; cars: LiveCar[] | LiveCar }): void {
  othersAt = Date.now()
  const cars = [e.cars].flat().sort((a, b) => (a.place || 999) - (b.place || 999)) // PowerShell 5.1 manda un solo coche sin lista
  blank(cars)
  if (e.session?.race) settle(cars, state?.game === e.game && state.track === (e.track ?? '') && state.session?.race ? state : undefined)
  publish({ game: e.game, track: e.track ?? '', cars, session: e.session, kind: e.kind, over: e.over, flag: e.flag })
}

let othersAt = -Infinity, meAt = -Infinity
/** Juegos sin clasificación: solo se sabe que se está en pista, y con cuál. */
export function onPositions(game: string): void {
  if (state?.game === game && state.cars.length && Date.now() - othersAt < 2000) return // ya llega la clasificación completa
  othersAt = Date.now()
  publish({ game, track: '', cars: [] })
}

/** Con cualquier juego: cada muestra de mi coche, por si no manda nada más. */
export function onSample(game: string): void {
  const now = Date.now()
  if (now - meAt < 250 || (state?.game === game && now - othersAt < 2000)) return
  meAt = now
  publish({ game, track: '', cars: [] })
}

/**
 * Lo que `b` va por detrás de `a` en carrera (negativo: por delante): segundos, o vueltas si les separa alguna entera. A los coches que
 * ha doblado el líder el juego les pone 0 segundos a todos: lo suyo sale de por dónde va cada uno, que es como lo calcula el juego.
 */
export function apart(a: LiveCar, b: LiveCar): { s?: number; laps?: number } {
  if (a.gap === undefined || b.gap === undefined) return {}
  if ((a.gapLaps ?? 0) === (b.gapLaps ?? 0) && (!a.gapLaps || a.gap || b.gap)) return { s: b.gap - a.gap }
  if (typeof a.on === 'number' && typeof b.on === 'number' && b.est && !a.fin && !b.fin) {
    const ahead = a.laps + a.on - b.laps - b.on, laps = Math.trunc(ahead)
    return laps ? { laps } : { s: (ahead * b.est) / 1000 }
  }
  const laps = (b.gapLaps ?? 0) - (a.gapLaps ?? 0)
  return laps ? { laps } : {}
}

export const liveState = (): Live | undefined => state
const PHASE_FLAGS: Record<number, string> = { 3: 'formation', 4: 'start', 5: 'green', 6: 'fcy', 7: 'red', 8: 'chequered' }
/** La bandera que toca: lo que para a toda la sesión manda; con la pista en verde (o sin fase), la que me enseñan a mí. */
export function flagKey(flag?: string, phase?: number): string | undefined {
  const session = PHASE_FLAGS[phase ?? -1]
  return session && session !== 'green' ? session : flag || session
}
/** La bandera de esta sesión. Al caer la de cuadros, la carrera sigue para quien aún no ha llegado a meta. */
export function flagOf(live?: Live, car?: { flag?: string }): string | undefined {
  const s = live?.session, me = live?.cars.find((c) => c.me)
  if (s?.race && me?.fin === 1) return 'chequered'
  if (s?.race && s.phase === 8 && me?.fin === 0) return 'last'
  return flagKey(live?.flag ?? car?.flag, s?.phase)
}
/** La categoría de mi coche, en los juegos que la dicen. */
export const myClass = (): string => state?.cars.find((c) => c.me)?.cls ?? ''
export function subscribeLive(l: () => void): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}
