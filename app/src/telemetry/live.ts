// La sesión en directo (apartado Sesión): la última clasificación que manda el juego y los puntos por donde pasan los coches, que dibujan el circuito.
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
}
export interface Live {
  game: string
  track: string
  /** vacío en los juegos que solo dan posiciones (ACC, AC EVO): hay mapa pero no tabla */
  cars: LiveCar[]
  dots: { x: number; z: number; me: boolean }[]
  session?: SessionInfo
  /** la bandera que me enseñan ahora mismo ('yellow', 'blue'…), en los juegos que la dicen */
  flag?: string
  /** qualy o carrera, y si ya cayó la bandera, en los juegos que no dan `session` (AMS2, RaceRoom) */
  kind?: string
  over?: boolean
  at: number
}

const GRID_M = 6
const MAX_OUTLINE = 6000
const outline = new Map<string, [number, number]>()
let state: Live | undefined
const listeners = new Set<() => void>()

/* La última sesión con tabla se queda en «Sesión» aunque se cierre el juego o la app. */
const LAST_KEY = 'racelife-last-session'
function stored(): Live | undefined {
  try {
    const s = JSON.parse(localStorage.getItem(LAST_KEY) ?? 'null')
    return s && Array.isArray(s.cars) && s.cars.length ? s : undefined
  } catch {
    return undefined
  }
}
let last = stored()
let savedAt = 0
function keep(s: Live): void {
  last = s
  if (Math.abs(s.at - savedAt) < 3000) return
  savedAt = s.at
  try {
    // sin mi nombre: el juego puede dar el real
    localStorage.setItem(LAST_KEY, JSON.stringify({ ...s, dots: [], cars: s.cars.map((c) => (c.me ? { ...c, name: 'Tú' } : c)) }))
  } catch { /* sin almacenamiento: vale mientras la app siga abierta */ }
}
export const lastSession = (): Live | undefined => last
/** Qué se ve en «Sesión»: lo que llega con tabla; si no llega, la última (salvo que ahora corra un juego distinto, sin tabla). */
export function shownSession(now: number): { data?: Live; on: boolean } {
  const fresh = state && now - state.at < 10_000 ? state : undefined
  if (fresh?.cars.length) return { data: fresh, on: true }
  if (last && (!fresh || fresh.game === last.game)) return { data: last, on: false }
  return { data: fresh, on: !!fresh }
}

function publish(game: string, track: string, cars: LiveCar[], dots: Live['dots'], session?: SessionInfo, kind?: string, over?: boolean, flag?: string): void {
  if (state && (state.game !== game || (track && state.track && state.track !== track))) outline.clear()
  for (const d of dots) {
    if (outline.size >= MAX_OUTLINE || (!d.x && !d.z)) continue
    const key = `${Math.round(d.x / GRID_M)},${Math.round(d.z / GRID_M)}`
    if (!outline.has(key)) outline.set(key, [d.x, d.z])
  }
  state = { game, track: track || (state?.game === game ? state.track : ''), cars, dots, session, kind, over, flag, at: Date.now() }
  if (cars.length) keep(state)
  listeners.forEach((l) => l())
}

export function onStandings(e: { game: string; track?: string; session?: SessionInfo; kind?: string; over?: boolean; flag?: string; cars: LiveCar[] | LiveCar }): void {
  othersAt = Date.now()
  const cars = [e.cars].flat().sort((a, b) => (a.place || 999) - (b.place || 999)) // PowerShell 5.1 manda un solo coche sin lista
  publish(e.game, e.track ?? '', cars, cars.map((c) => ({ x: c.x, z: c.z, me: c.me })), e.session, e.kind, e.over, e.flag)
}

/** Juegos sin clasificación: solo mi posición y las de los demás (casilla, x, z…). */
export function onPositions(game: string, p: number[], r: number[]): void {
  if (state?.game === game && state.cars.length && Date.now() - othersAt < 2000) return // ya llega la clasificación completa
  othersAt = Date.now()
  const dots = [{ x: p[0], z: p[1], me: true }]
  for (let i = 0; i + 2 < r.length; i += 3) dots.push({ x: r[i + 1], z: r[i + 2], me: false })
  publish(game, '', [], dots)
}

let othersAt = -Infinity, meAt = -Infinity
/** Con cualquier juego: mi posición, para que haya mapa aunque no diga nada de los demás. */
export function onSample(game: string, x: number, z: number): void {
  const now = Date.now()
  if (now - meAt < 250 || (state?.game === game && now - othersAt < 2000)) return
  meAt = now
  publish(game, '', [], [{ x, z, me: true }])
}

export const liveState = (): Live | undefined => state
const PHASE_FLAGS: Record<number, string> = { 3: 'formation', 4: 'start', 5: 'green', 6: 'fcy', 7: 'red', 8: 'chequered' }
/** La bandera que toca: lo que para a toda la sesión manda; con la pista en verde (o sin fase), la que me enseñan a mí. */
export function flagKey(flag?: string, phase?: number): string | undefined {
  const session = PHASE_FLAGS[phase ?? -1]
  return session && session !== 'green' ? session : flag || session
}
/** La categoría de mi coche, en los juegos que la dicen. */
export const myClass = (): string => state?.cars.find((c) => c.me)?.cls ?? ''
export const liveOutline = (): [number, number][] => [...outline.values()]
export function subscribeLive(l: () => void): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}
