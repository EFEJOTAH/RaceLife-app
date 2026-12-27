// El ingeniero en directo: sigue la vuelta frente a tu mejor marca y recuerda lo que pasa en la sesión, para contestarte por la radio.
// Vive fuera de la pantalla: sigue en marcha aunque cambies de apartado mientras conduces.
import { createDriveWatch, type Incident } from '../analysis/driveWatch'
import { createEngineer } from '../analysis/engineer'
import { createIncidentWatch } from '../analysis/incidents'
import { createLiveCoach, DEFAULT_FOCUS, type Attempt, type CoachFocus } from '../analysis/liveCoach'
import { getCircuit, listLapTraces } from '../db/repo'
import type { Activity, LapTrace } from '../domain/types'
import { createStore, readLocal, writeLocal } from '../lib/store'
import { carClassLabel } from './carClass'
import { describeCar, type CarData } from './carInfo'
import { loadLearned, recordIncident, spotsText } from './coachLearn'
import { loadMemory, loadNotes, saveMemory, saveNotes } from './coachMemory'
import type { Command } from './commands'
import { onboardLap, onboardSample } from './onboard'
import { createRivals } from './rivals'
import { createSpotter } from './spotter'
import type { Speaker } from './turns'
import { createVoice } from './voice'

export type DriveEvent =
  | { type: 'sample'; game?: string; dist: number; kmh: number; gas?: number; brake?: number; gear?: number; steer?: number; x?: number; z?: number; fuel?: number; ts?: number; clock?: number; w?: number[]; beta?: number; dmg?: number[] }
  | { type: 'lap'; ms?: number }

// ---- Ajustes

export type CoachView = {
  /** interruptor general: apagado, el ingeniero ni habla ni contesta */
  enabled: boolean
  volume: number
  voiceId: number
}
const KEY = 'racelife.coach'
function saved(): CoachView {
  const s = readLocal(KEY) as Partial<CoachView> | null | undefined
  return { enabled: s?.enabled !== false, volume: typeof s?.volume === 'number' ? s.volume : 1, voiceId: typeof s?.voiceId === 'number' ? s.voiceId : 7 }
}
const store = createStore<CoachView>(saved())
export const getCoach = store.get
export const onCoach = store.on
export function setCoach(patch: Partial<CoachView>): void {
  store.set(patch)
  writeLocal(KEY, store.get())
  if (patch.enabled === false) voice.hush()
}

const voice = createVoice(() => ({ id: store.get().voiceId, volume: store.get().volume }))
/** Conduciendo no habla solo: contesta por la radio y, si le has pedido que te guíe, canta las curvas. */
export function speak(text: string, who: Extract<Speaker, 'coach'>): void {
  if (store.get().enabled) voice.say(text, who)
}
export const micOpen = voice.mic
/** Lo que le pides tú se dice aunque el ingeniero esté apagado en carrera. `cut`: le han cortado a medias. */
export const tell = (text: string, done?: () => void, cut?: () => void): void => voice.say(text, 'radio', done, cut)
export const hush = voice.hush
/** Hay que llamarlo dentro del toque en todo botón que acabe hablando: sin eso el iPhone se queda mudo. */
export const unlockVoice = voice.unlock

// ---- La sesión: se olvida al cambiar de coche o de circuito

type Logged = { kind: Incident['kind'] | 'off'; lap: number; text: string }
const newSession = () => ({
  engineer: createEngineer(),
  physics: createDriveWatch(),
  laps: [] as number[],
  lapsDone: 0,
  incidents: [] as Logged[],
  sectors: [] as number[],
})
let session = newSession()
const MAX_INCIDENTS = 12
const log = (kind: Logged['kind'], text: string) => {
  session.incidents = [...session.incidents, { kind, lap: session.lapsDone + 1, text }].slice(-MAX_INCIDENTS)
}

const rivals = createRivals()
// de qué lado crece el eje x depende del juego: se aprende una vez y se recuerda
const HAND_KEY = 'petrolapp-spotter-hand'
const spotter = createSpotter(undefined, {
  get: () => {
    const v = readLocal(HAND_KEY)
    return v === 1 || v === -1 ? v : undefined
  },
  set: (h) => writeLocal(HAND_KEY, h),
})

let car: { data: CarData; at: number } | undefined
let seat = { game: '', track: '', name: '' }
let fuel: number | undefined
let last: { kmh: number; gear?: number; at: number } | undefined

/** Lo llama la telemetría un par de veces por segundo con el estado del coche. */
export function coachCar(data: CarData): void {
  // en los menús algunos juegos dejan de decir el coche o el circuito: eso no es cambiar de sesión
  const now = { game: data.game ?? '', track: data.track || seat.track, name: data.car || seat.name }
  const otherTrack = now.game !== seat.game || now.track !== seat.track
  if (otherTrack || now.name !== seat.name) {
    session = newSession()
    follow(undefined)
  }
  if (otherTrack) {
    spotter.reset()
    rivals.reset() // el trazado con el que se miden los huecos ya no vale
  }
  seat = now
  car = { data, at: Date.now() }
}
/** Lo que marca el coche ahora, o nada si hace rato que no llega. */
export const liveCar = (): CarData | undefined => (car && Date.now() - car.at < 3000 ? car.data : undefined)

const RIVALS_MS = 450 // los huecos no cambian más deprisa; el spotter sí mira cada foto de la parrilla
let rivalsAt = -Infinity
/** Las posiciones de los demás coches (casilla, x, z, …): de ellas salen los huecos y quién va a tu lado. */
export function coachRivals(r: number[], ts: number, p?: number[]): void {
  if (ts - rivalsAt >= RIVALS_MS || ts < rivalsAt) {
    rivalsAt = ts
    rivals.rivals(r, ts)
  }
  if (p?.length === 2) spotter.update([p[0], p[1]], r, ts)
}

// ---- La referencia: tu mejor vuelta con el coche y en el circuito que llevas

const FLYING_KMH = 50
/** En circuito solo valen vueltas lanzadas: la de salida de boxes empieza parada y daría diferencias de decenas de segundos. Los tramos sí empiezan parados. */
export const bestRef = (traces: LapTrace[], stage = false): LapTrace | undefined =>
  traces.filter((t) => !t.driver && !t.profile.origin && (stage || t.profile.speed[0] >= FLYING_KMH)).sort((a, b) => a.ms - b.ms)[0]

let ref: LapTrace | undefined
let combo = '' // circuito y coche de la referencia
// cómo pasaste cada curva y tus notas: sobreviven a que mejore la referencia
let memory = new Map<number, Attempt>()
let notes = new Map<number, string>()
let focus: CoachFocus = DEFAULT_FOCUS
let step: ReturnType<typeof createLiveCoach> | undefined
let watch: ReturnType<typeof createIncidentWatch> | undefined
let seen: string | undefined // qué clase de suceso acaba de ver `watch`
let deltaMs: number | undefined

function follow(next: LapTrace | undefined): void {
  if (next && next.id === ref?.id) return
  ref = next
  deltaMs = undefined
  const now = next ? `${next.circuitId}|${next.vehicleId}` : ''
  if (now !== combo) {
    combo = now
    memory = loadMemory(combo)
    notes = loadNotes(combo)
    focus = DEFAULT_FOCUS
  }
  step = next && createLiveCoach(next.profile, focus, memory, notes)
  watch = next && createIncidentWatch(next.profile, (e) => {
    seen = e.kind
    return recordIncident(now, e)
  })
}

/** Una vuelta tuya se acaba de guardar: puede ser la nueva referencia. */
export async function coachSaved(a: Activity): Promise<void> {
  if (!a.circuitId) return
  session.sectors = a.sectors?.at(-1) ?? []
  const [traces, circuit] = await Promise.all([listLapTraces(a.circuitId, a.vehicleId), getCircuit(a.circuitId)])
  follow(bestRef(traces, circuit?.kind === 'stage'))
}

/** La vuelta en curso contra la de referencia, y las que llevas en esta sesión. */
export const liveDelta = (): { ref?: number; ms?: number; laps: number[] } => ({ ref: ref?.ms, ms: last && performance.now() - last.at < 3000 ? deltaMs : undefined, laps: session.laps })

// ---- Lo que sabe, para la radio

export function coachContext() {
  const { engineer, incidents, laps, lapsDone, sectors } = session
  const fuelLaps = fuel === undefined ? undefined : engineer.fuelLaps(fuel)
  const name = car?.data.car
  const count = (k: Logged['kind']) => incidents.filter((i) => i.kind === k).length
  const text = [
    car && Date.now() - car.at < 5000 ? describeCar(car.data, fuelLaps) : 'No llegan datos del coche: el juego está cerrado, o no es uno de los que los manda (Assetto Corsa, ACC, AC Rally, AC EVO).',
    name && `Por su nombre, este coche es de la categoría «${carClassLabel(name)}»: usa las ventanas de esa categoría. Un 911 GT3 RS es de calle, no un GT3 de carreras.`,
    incidents.length && `Incidentes de esta sesión (detectados con la física del coche): ${count('spin')} trompos, ${count('slide')} derrapadas, ${count('lock')} bloqueos de ruedas, ${count('crash')} choques. Los últimos: ${incidents.slice(-4).map((i) => `vuelta ${i.lap}: ${i.text}`).join(' | ')}`,
  ]
  return {
    ref: ref?.ms,
    deltaMs,
    laps,
    lapsDone,
    sectors,
    incidents,
    fuelLaps,
    car: text.filter(Boolean).join('\n'),
    now: last && performance.now() - last.at < 3000 ? last : undefined,
    fuelPlan: (toFinish?: number) => engineer.fuelNow({ lapsToFinish: toFinish }),
    spotter: spotter.state(),
    spots: combo ? spotsText(loadLearned(combo)) : undefined,
    rivals: rivals.near(performance.now()),
  }
}

/** Cumple lo que le has pedido por la radio y devuelve qué contestarte. */
export function runCommand(cmd: Command): string {
  if (!ref) return 'Primero da una vuelta completa: todavía no tengo ninguna tuya de este circuito con este coche.'
  if (cmd.kind === 'note') {
    notes.set(cmd.n, cmd.text)
    saveNotes(combo, notes)
    return `Apuntado. Cuando te cante la curva ${cmd.n} te recordaré: ${cmd.text}.`
  }
  focus = { ...DEFAULT_FOCUS, guided: cmd.kind === 'guided', only: cmd.kind === 'only' ? cmd.n : 0 }
  step = createLiveCoach(ref.profile, focus, memory, notes)
  if (cmd.kind === 'only') return `Vale, trabajamos solo la curva ${cmd.n}.`
  return cmd.kind === 'guided' ? 'Vuelta guiada. Te voy cantando cada curva.' : 'Vale, se acabó el entrenamiento. Me callo hasta que me preguntes.'
}

// ---- La vuelta en curso

let start: { dist: number; t: number } | undefined
let armed = false // se cruzó meta: la siguiente muestra es la salida
let lastClock = 0
let sampleAt: number | undefined, lineAt: number | undefined // reloj de la última muestra y de la última vez que se cruzó la meta

function lapDone(ms?: number): void {
  armed = true
  rivals.lap(ms ?? 0)
  onboardLap(ms)
  if (combo) saveMemory(combo, memory)
  const took = sampleAt !== undefined && lineAt !== undefined && sampleAt > lineAt ? sampleAt - lineAt : undefined
  lineAt = sampleAt
  session.lapsDone++
  if (!ms) return session.engineer.spoiled(took)
  session.laps = [...session.laps.slice(-7), ms]
  session.engineer.lap(ms, fuel)
}

/** Lo llama la telemetría con cada muestra y con cada vuelta terminada, de cualquier juego. */
export function coachDrive(e: DriveEvent): void {
  if (e.type === 'lap') return lapDone(e.ms)
  const now = performance.now()
  const t = e.ts ?? now
  sampleAt = t
  if (e.fuel !== undefined) {
    fuel = e.fuel
    session.engineer.fuel(e.fuel)
  }
  last = { kmh: e.kmh, gear: e.gear, at: now }
  spotter.motion(e.kmh, e.steer ?? 0)
  if (e.x !== undefined && e.z !== undefined) rivals.me(e.x, e.z, t)
  onboardSample(e.kmh, e.game)
  // trompos, bloqueos y choques salen de la física del coche: no necesitan vuelta de referencia
  if (e.w) {
    const hit = session.physics({ ms: t, kmh: e.kmh, gas: e.gas ?? 0, brake: e.brake ?? 0, steer: e.steer ?? 0, gear: e.gear, w: e.w, beta: e.beta, dmg: e.dmg, core: liveCar()?.core })
    if (hit) log(hit.kind, hit.text)
  }
  // en rally la salida la marca el cronómetro; en circuito, la vuelta anterior
  const clock = e.clock ?? 0
  if (armed || (clock > 0 && clock < 2000 && lastClock === 0)) {
    armed = false
    start = { dist: e.dist, t: t - clock }
  }
  lastClock = clock
  if (!start || !step || !ref) return
  const f = { m: e.dist - start.dist, ms: clock || t - start.t, kmh: e.kmh, gas: e.gas ?? 0, brake: e.brake ?? 0, gear: e.gear, steer: e.steer, x: e.x, z: e.z }
  if (f.m < 0) return
  // de lo que ve comparando con la referencia solo se apunta la salida de pista: lo demás ya lo ha visto la física
  const scare = watch?.(f)
  if (scare && seen === 'off') log('off', scare)
  const s = step(f)
  // una diferencia así no es conducir mejor o peor: la referencia no es de esta vuelta (salida de boxes, atajo, meta mal detectada)
  if (Math.abs(s.deltaMs) > Math.max(12_000, ref.ms * 0.12)) {
    deltaMs = undefined
    start = undefined
    return
  }
  deltaMs = s.deltaMs
  if (s.say && (focus.guided || focus.only)) speak(s.say, 'coach')
}
