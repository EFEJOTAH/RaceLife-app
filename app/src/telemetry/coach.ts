// Coach en vivo: vive fuera de la pantalla para seguir hablando aunque cambies de apartado mientras conduces.
import { createLiveCoach, DEFAULT_FOCUS, TOPICS, type Attempt, type CoachFocus, type CoachState } from '../analysis/liveCoach'
import { createEngineer } from '../analysis/engineer'
import { createSpotter, PHRASES } from './spotter'
import { loadMemory, loadNotes, saveMemory, saveNotes } from './coachMemory'
import { loadLearned, recordIncident, spotsText } from './coachLearn'
import { createIncidentWatch, createTyreWatch } from '../analysis/incidents'
import { createDriveWatch, type Incident } from '../analysis/driveWatch'
import type { Command } from './commands'
import { onboardLap, onboardSample } from './onboard'
import { createTurns, type Speaker } from './turns'
import { listAllLapTraces, listCircuits } from '../db/repo'
import { getColors, legible } from '../lib/colors'
import { describeCar, type CarData } from './carInfo'
import { spoken } from './spoken'
import { createRivals } from './rivals'
import { modelFor, CAR_MODELS } from '../ui/session/carModels'
import type { LapTrace } from '../domain/types'

export type DriveEvent =
  | { type: 'sample'; game?: string; dist: number; kmh: number; gas?: number; brake?: number; gear?: number; steer?: number; x?: number; z?: number; fuel?: number; tyre?: number; ts?: number; clock?: number; w?: number[]; beta?: number; dmg?: number[] }
  | { type: 'lap'; ms?: number }

export const WIDGETS = {
  tip: 'Dónde aplicar los consejos',
  countdown: 'Brake Countdown',
  delta: 'Delta to Reference',
  sectors: 'Delta Sectors',
  pedals: 'Pedals',
  steering: 'Steering',
  speed: 'Speed Trace',
  dash: 'Gear & Speed',
  gear: 'Suggested Gear',
  map: 'Track Map',
  history: 'Lap History',
  fuel: 'Fuel',
  grade: 'Corner Grade',
  tyres: 'Tyres',
}
export type Widget = keyof typeof WIDGETS

declare global {
  interface Window {
    petrolCoach?: { overlay(data: unknown): void; listen?(wav: Uint8Array): Promise<{ text?: string; error?: string }>; say?(text: string, voice: number): Promise<Uint8Array | null>; cancel?(): void; screenId?(game: string): Promise<string | null> }
  }
}

type Beeps = {
  brake: boolean
  throttle: boolean
  steer: boolean
  /** solo en las curvas de las que habla el coach con «peores curvas» */
  worst: boolean
  /** segundos que se adelanta cada pitido */
  early: number
}

export type AutoRef = 'best' | 'last'

type Settings = {
  voice: boolean
  /** interruptor general: apagado, el ingeniero no habla ni contesta */
  enabled: boolean
  /** el ingeniero canta tiempos y combustible */
  engineer: boolean
  /** avisa de trompos, sustos y salidas de pista */
  incidents: boolean
  /** avisos de coches al lado: «coche a la izquierda», «libre»… */
  spotter: boolean
  /** avisa de neumáticos fríos y en temperatura */
  tyres: boolean
  volume: number
  /** 0 a 9: voces neuronales; -1: la clásica */
  voiceId: number
  /** vueltas de la sesión que se rueda sin consejos */
  outlaps: number
  /** vueltas de combustible que el ingeniero se guarda al avisar */
  fuelMargin: number
  beeps: Beeps
  focus: CoachFocus
  widgets: Widget[]
  opacity: number
}

export type CoachView = Settings & {
  ref?: LapTrace
  /** la referencia se elige sola: tu mejor vuelta con el coche y el circuito que llevas */
  auto: AutoRef | false
  /** ya se sabe dónde está la salida de la vuelta */
  synced: boolean
  live?: CoachState & { kmh: number; gas: number; brake: number }
  said?: string
}

const KEY = 'racelife.coach'
const defaults: Settings = { enabled: true, voice: true, engineer: true, incidents: true, spotter: true, tyres: true, volume: 1, voiceId: 7, outlaps: 0, fuelMargin: 0, beeps: { brake: false, throttle: false, steer: false, worst: false, early: 0 }, focus: DEFAULT_FOCUS, widgets: [], opacity: 0.9 }
function saved(): Settings {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>
    const focus = { ...defaults.focus, ...s.focus }
    if (!Array.isArray(focus.topics)) focus.topics = defaults.focus.topics
    focus.topics = focus.topics.filter((t) => t in TOPICS)
    return { ...defaults, ...s, focus, beeps: { ...defaults.beeps, ...(typeof s.beeps === 'object' ? s.beeps : { brake: s.beeps === true }) }, widgets: (Array.isArray(s.widgets) ? s.widgets : []).filter((w) => w in WIDGETS) }
  } catch {
    return defaults
  }
}

let view: CoachView = { ...saved(), auto: false, synced: false }
const listeners = new Set<() => void>()
const emit = (patch: Partial<CoachView>) => {
  view = { ...view, ...patch }
  listeners.forEach((l) => l())
}
export const getCoach = (): CoachView => view
export function onCoach(cb: () => void): () => void {
  listeners.add(cb)
  return () => void listeners.delete(cb)
}

let step: ReturnType<typeof createLiveCoach> | undefined
let watch: ReturnType<typeof createIncidentWatch> | undefined
let tyres = createTyreWatch()
let physics = createDriveWatch()
// lo que ha pasado en la sesión, para que el ingeniero lo sepa si se lo preguntas
let incidentLog: { kind: Incident['kind'] | 'off'; lap: number; text: string }[] = []
let watched: string | undefined // qué clase de suceso acaba de avisar el vigilante de la referencia
let physicsAt = -Infinity
const rivals = createRivals()
// de qué lado crece el eje x depende del juego: se aprende una vez y se recuerda
const HAND_KEY = 'petrolapp-spotter-hand'
const spotter = createSpotter(undefined, {
  get: () => { try { const v = localStorage.getItem(HAND_KEY); return v === '1' ? 1 : v === '-1' ? -1 : undefined } catch { return undefined } },
  set: (h) => { try { localStorage.setItem(HAND_KEY, String(h)) } catch { /* sin almacenamiento: se vuelve a aprender */ } },
})
let lastNow: { kmh: number; gear?: number } | undefined
let nowAt = -Infinity
let notes = new Map<number, string>()
let start: { dist: number; t: number } | undefined
let armed = false // se cruzó meta: la siguiente muestra es la salida
let lastClock = 0
let paintedAt = 0
let trace: [number, number][] = []
let speeds: [number, number][] = []
let history: number[] = []
let outline: [number, number][] = []
let engineer = createEngineer()
let fuel: number | undefined

/** La vuelta de referencia como puntos de 0 a 1, para el minimapa. */
function outlineOf(p: LapTrace['profile']): [number, number][] {
  const minX = Math.min(...p.x), minZ = Math.min(...p.z)
  const size = Math.max(Math.max(...p.x) - minX, Math.max(...p.z) - minZ) || 1
  return p.x.map((x, k): [number, number] => [(x - minX) / size, (p.z[k] - minZ) / size])
}
let sectors: (number | null)[] = [null, null, null]
let beeped = { n: -1, count: 0, gas: false, steer: false }
let lapsDone = 0
// cómo pasaste cada curva: sobrevive a que mejore la referencia, se olvida al cambiar de coche o de circuito
let memory = new Map<number, Attempt>()
let memoryOf = ''

let playing: AudioBufferSourceNode | undefined
let saying = 0

function stopVoice(): void {
  saying++
  playing?.stop()
  playing = undefined
  window.petrolCoach?.cancel?.()
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel()
}

const turns = createTurns(play, stopVoice)
export const speak = (text: string, who: Speaker = 'coach'): void => {
  // conduciendo no habla: solo contesta cuando le preguntas por la radio
  if (view.enabled && who === 'radio') turns.say(text, who)
}
export const micOpen = (open: boolean): void => turns.mic(open)

/** Habla con la voz neuronal de la app de Windows; sin ella, con la del sistema. */
function play(text: string, end: () => void): void {
  const say = window.petrolCoach?.say
  if (!say) return systemVoice(text, end)
  const turn = ++saying
  // frase a frase: la primera suena en cuanto está lista mientras se preparan las demás
  const ctx = (audio ??= new AudioContext())
  const parts = (spoken(text).match(/[^.!?]+[.!?]*/g) ?? [text]).map((p) => p.trim()).filter(Boolean)
  const ready = parts.map((p) =>
    say(p, view.voiceId)
      .then((wav) => (wav ? ctx.decodeAudioData(wav.slice().buffer) : null))
      .catch(() => null),
  )
  const go = async (i: number): Promise<void> => {
    const buffer = await ready[i]
    if (turn !== saying) return
    if (!buffer) return i ? end() : systemVoice(text, end)
    playing = ctx.createBufferSource()
    playing.buffer = buffer
    const gain = ctx.createGain()
    gain.gain.value = view.volume
    playing.connect(gain).connect(ctx.destination)
    playing.onended = () => (i + 1 < ready.length ? void go(i + 1) : end())
    playing.start()
  }
  void go(0)
}

function systemVoice(text: string, end: () => void): void {
  if (typeof speechSynthesis === 'undefined') return end()
  const u = new SpeechSynthesisUtterance(spoken(text))
  u.lang = 'es-ES'
  u.voice = speechSynthesis.getVoices().find((v) => v.lang.startsWith('es')) ?? null
  u.rate = 1.15
  u.volume = view.volume
  u.onend = u.onerror = end
  speechSynthesis.speak(u)
}

let audio: AudioContext | undefined
export function beep(last = false): void {
  if (typeof AudioContext === 'undefined') return
  audio ??= new AudioContext()
  const o = audio.createOscillator()
  const g = audio.createGain()
  o.frequency.value = last ? 1320 : 880
  g.gain.setValueAtTime(0.25, audio.currentTime)
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + (last ? 0.25 : 0.12))
  o.connect(g).connect(audio.destination)
  o.start()
  o.stop(audio.currentTime + 0.3)
}

const FLYING_KMH = 50

/**
 * La mejor vuelta tuya del coche y circuito de la última que guardaste. En circuito solo valen vueltas lanzadas: la de salida de boxes
 * empieza parada, dura mucho más y daría diferencias de decenas de segundos. Los tramos sí empiezan parados.
 */
export function autoRef(traces: LapTrace[], stages: Set<string> = new Set(), mode: AutoRef = 'best'): LapTrace | undefined {
  const mine = traces.filter((t) => !t.driver && !t.profile.origin && (stages.has(t.circuitId) || t.profile.speed[0] >= FLYING_KMH))
  const last = mine.sort((a, b) => b.at - a.at)[0]
  if (!last) return undefined
  if (mode === 'last') return last
  return mine.filter((t) => t.circuitId === last.circuitId && t.vehicleId === last.vehicleId).sort((a, b) => a.ms - b.ms)[0]
}

function use(ref: LapTrace | undefined, keepLap = false): void {
  emit({ ref, ...(keepLap ? {} : { synced: false, live: undefined, said: undefined }) })
  if (ref && memoryOf !== `${ref.circuitId}|${ref.vehicleId}`) {
    memoryOf = `${ref.circuitId}|${ref.vehicleId}`
    memory = loadMemory(memoryOf)
    notes = loadNotes(memoryOf)
    tyres = createTyreWatch()
    engineer = createEngineer()
    lapsDone = 0
    incidentLog = []
  }
  step = ref ? createLiveCoach(ref.profile, view.focus, memory, notes) : undefined
  watch = ref ? createIncidentWatch(ref.profile, (e) => { watched = e.kind; return memoryOf ? recordIncident(memoryOf, e) : undefined }) : undefined
  outline = ref ? outlineOf(ref.profile) : []
  if (!keepLap) {
    start = undefined
    armed = false
  }
  if (!ref) window.petrolCoach?.overlay(null)
}

async function refreshAuto(keepLap: boolean): Promise<void> {
  const [traces, circuits] = await Promise.all([listAllLapTraces(), listCircuits()])
  if (!view.auto) return
  const best = autoRef(traces, new Set(circuits.filter((c) => c.kind === 'stage').map((c) => c.id)), view.auto)
  if (!view.auto || best?.id === view.ref?.id) return
  const lapDone = armed
  use(best, keepLap)
  armed = keepLap && (lapDone || armed)
}

/** Lo que sabe el coach de la sesión, para que la radio pueda contestar. */
let car: { data: CarData; at: number } | undefined
/** Lo llama la telemetría un par de veces por segundo con el estado del coche. */
export function coachCar(data: CarData): void {
  if (data.car !== car?.data.car) {
    physics = createDriveWatch() // otro coche: las ruedas miden distinto
    incidentLog = []
  }
  if (data.track !== car?.data.track) spotter.reset()
  if (data.track !== car?.data.track) rivals.reset() // otra pista: el trazado con el que se miden los huecos ya no vale
  car = { data, at: Date.now() }
}
/** Las posiciones de los demás coches (casilla, x, z, …): de ellas salen los huecos con delante y detrás. */
let rivalsAt = -Infinity
export function coachRivals(r: number[], ts: number, p?: number[]): void {
  // la clasificación de huecos se calcula cada 450 ms; el spotter, con cada foto de la parrilla
  if (ts - rivalsAt >= 450 || ts < rivalsAt) {
    rivalsAt = ts
    rivals.rivals(r, ts)
  }
  if (p?.length === 2 && view.spotter) {
    const call = spotter.update([p[0], p[1]], r, ts)
    if (call) speak(PHRASES[call], 'alert')
  }
}
/** Lo que marca el coche ahora, o nada si hace rato que no llega. */
export const liveCar = (): CarData | undefined => (car && Date.now() - car.at < 3000 ? car.data : undefined)

export function coachContext() {
  const worst = [...memory].map(([n, a]): [number, number] => [n, a.lossMs]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 3)
  const info = car && Date.now() - car.at < 5000 ? describeCar(car.data, fuel === undefined ? undefined : (engineer.fuelLaps(fuel) ?? undefined)) : 'No llegan datos del coche: el juego está cerrado, o no es uno de los que los manda (Assetto Corsa, ACC, AC Rally, AC EVO).'
  const name = car?.data.car
  const kind = name ? `\nPor su nombre, este coche es de la categoría «${CAR_MODELS.find(([id]) => id === modelFor(name))?.[1]}»: usa las ventanas de esa categoría. Un 911 GT3 RS es de calle, no un GT3 de carreras.` : ''
  const count = (k: Incident['kind']) => incidentLog.filter((i) => i.kind === k).length
  const events = incidentLog.length
    ? `\nIncidentes de esta sesión (detectados con la física del coche): ${count('spin')} trompos, ${count('slide')} derrapadas, ${count('lock')} bloqueos de ruedas, ${count('crash')} choques. Los últimos: ${incidentLog.slice(-4).map((i) => `vuelta ${i.lap}: ${i.text}`).join(' | ')}`
    : ''
  return { ref: view.ref?.ms, laps: history, deltaMs: view.live?.deltaMs, worst, car: info + kind + events, now: performance.now() - nowAt < 3000 ? lastNow : undefined, sectors, fuelLaps: fuel === undefined ? undefined : (engineer.fuelLaps(fuel) ?? undefined), lapsDone, fuelPlan: (laps?: number) => engineer.fuelNow({ lapsToFinish: laps }), spotter: spotter.state(), incidents: incidentLog, spots: memoryOf ? spotsText(loadLearned(memoryOf)) : undefined, rivals: rivals.near(performance.now()) }
}

export function setCoach(patch: Partial<Settings> & { ref?: LapTrace; auto?: AutoRef }): void {
  const { ref, auto, ...settings } = patch
  if (settings.voice === false || settings.enabled === false) turns.hush()
  emit(settings)
  if (Object.keys(settings).length) {
    const { enabled, voice, engineer, incidents, spotter: spot, tyres, volume, voiceId, outlaps, fuelMargin, beeps, focus, widgets, opacity } = view
    try {
      localStorage.setItem(KEY, JSON.stringify({ enabled, voice, engineer, incidents, spotter: spot, tyres, volume, voiceId, outlaps, fuelMargin, beeps, focus, widgets, opacity }))
    } catch {
      // sin almacenamiento: los ajustes duran hasta cerrar la app
    }
  }
  if (settings.widgets?.length === 0) window.petrolCoach?.overlay(null)
  if (settings.focus && view.ref) step = createLiveCoach(view.ref.profile, view.focus, memory, notes)
  if (auto) {
    emit({ auto })
    use(undefined)
    void refreshAuto(false)
  } else if ('ref' in patch) {
    emit({ auto: false })
    use(ref)
  }
}

/** Cumple lo que le has pedido por la radio y devuelve qué contestarte. */
export function runCommand(cmd: Command): string {
  if (cmd.kind === 'note') {
    if (!view.ref) return 'Primero da una vuelta, todavía no sé en qué circuito estás.'
    notes.set(cmd.n, cmd.text)
    saveNotes(memoryOf, notes)
    return `Apuntado. En la curva ${cmd.n} te recordaré: ${cmd.text}.`
  }
  if (cmd.kind === 'only') {
    setCoach({ focus: { ...view.focus, only: cmd.n } })
    return `Vale, trabajamos solo la curva ${cmd.n}.`
  }
  if (cmd.kind === 'guided') {
    setCoach({ focus: { ...view.focus, guided: true, only: 0 } })
    return 'Vuelta guiada. Te voy cantando cada curva.'
  }
  setCoach({ focus: { ...view.focus, guided: false, only: 0 } })
  return 'Vale, vuelvo a todas las curvas.'
}

/** Lo llama la telemetría con cada muestra y con cada vuelta terminada, de cualquier juego. */
export function coachDrive(e: DriveEvent): void {
  if (e.type === 'lap') {
    armed = true
    rivals.lap(e.ms ?? 0)
    onboardLap(e.ms)
    if (memoryOf) saveMemory(memoryOf, memory)
    if (e.ms) {
      history = [...history.slice(-7), e.ms]
      lapsDone++
      const line = engineer.lap(e.ms, fuel, view.fuelMargin)
      if (view.engineer) speak(line, 'engineer')
    }
    // la vuelta tarda en guardarse, a veces bastante: se mira dos veces
    if (view.auto) for (const ms of [2500, 10_000]) setTimeout(() => void refreshAuto(true), ms)
    return
  }
  if (e.fuel !== undefined) {
    fuel = e.fuel
    engineer.fuel(e.fuel)
  }
  lastNow = { kmh: e.kmh, gear: e.gear }
  spotter.motion(e.kmh, e.steer ?? 0)
  nowAt = performance.now()
  if (e.x !== undefined && e.z !== undefined) rivals.me(e.x, e.z, e.ts ?? performance.now())
  onboardSample(e.kmh, e.game)
  const wheels = liveCar()?.core
  const tyre = tyres(wheels?.length === 4 && wheels.every((c) => c > 5) ? wheels : e.tyre, e.kmh)
  if (tyre && view.tyres) speak(tyre, 'engineer')
  // trompos, bloqueos y choques salen de la física del coche: no necesitan vuelta de referencia
  if (e.w) {
    const hit = physics({ ms: e.ts ?? performance.now(), kmh: e.kmh, gas: e.gas ?? 0, brake: e.brake ?? 0, steer: e.steer ?? 0, gear: e.gear, w: e.w, beta: e.beta, dmg: e.dmg, core: wheels })
    if (hit) {
      incidentLog = [...incidentLog.slice(-11), { kind: hit.kind, lap: lapsDone + 1, text: hit.text }]
      physicsAt = performance.now()
      if (view.incidents) speak(hit.text, 'alert')
    }
  }
  if (!step || !view.ref) return
  const t = e.ts ?? performance.now()
  const clock = e.clock ?? 0
  // en rally la salida la marca el cronómetro; en circuito, la vuelta anterior
  if (armed || (clock > 0 && clock < 2000 && lastClock === 0)) {
    armed = false
    start = { dist: e.dist, t: t - clock }
    sectors = [null, null, null]
    emit({ synced: true })
  }
  lastClock = clock
  if (!start) return
  const f = { m: e.dist - start.dist, ms: clock || t - start.t, kmh: e.kmh, gas: e.gas ?? 0, brake: e.brake ?? 0, gear: e.gear, steer: e.steer, x: e.x, z: e.z }
  if (f.m < 0) return
  const scare = watch?.(f)
  if (scare && watched === 'off') incidentLog = [...incidentLog.slice(-11), { kind: 'off', lap: lapsDone + 1, text: scare }]
  if (scare && view.incidents && performance.now() - physicsAt > 6000) speak(scare)
  const s = step(f)
  // una diferencia así no es conducir mejor o peor: la referencia no es de esta vuelta (salida de boxes, atajo, meta mal detectada)
  if (Math.abs(s.deltaMs) > Math.max(12_000, view.ref.ms * 0.12)) {
    const said = 'Esta vuelta no se puede comparar con la referencia. Espero a la siguiente.'
    if (view.said !== said) emit({ live: undefined, said })
    if (view.widgets.length) window.petrolCoach?.overlay({ show: ['tip'], opacity: view.opacity, tip: said })
    start = undefined
    return
  }
  if (s.say && view.voice && lapsDone >= view.outlaps && !(scare && view.incidents)) speak(s.say)
  const b = view.beeps
  if (s.next && f.kmh > 30 && (s.next.worst || !b.worst)) {
    if (s.next.n !== beeped.n) beeped = { n: s.next.n, count: 0, gas: false, steer: false }
    const mps = f.kmh / 3.6
    if (b.brake) {
      // tres pitidos hacia la frenada; el agudo es «frena»
      const left = s.next.inM / mps - b.early
      const due = left <= 0.15 ? 3 : left <= 0.65 ? 2 : left <= 1.15 ? 1 : 0
      if (due > beeped.count) {
        beeped.count = due
        beep(due === 3)
      }
    }
    if (b.steer && !beeped.steer && s.next.turnInM !== undefined && s.next.turnInM / mps - b.early <= 0.15) {
      beeped.steer = true
      beep()
    }
    if (b.throttle && !beeped.gas && s.next.inM === 0 && s.next.gasInM / mps - b.early <= 0.15) {
      beeped.gas = true
      beep(true)
    }
  }
  const third = Math.min(2, Math.floor((f.m / view.ref.profile.length) * 3))
  const before = sectors.slice(0, third).reduce<number>((a, v) => a + (v ?? 0), 0)
  sectors[third] = s.deltaMs - before
  const now = performance.now()
  if (!s.say && now - paintedAt < 50) return
  paintedAt = now
  trace = [...trace.slice(-119), [f.gas, f.brake]]
  speeds = [...speeds.slice(-119), [f.kmh, s.refKmh]]
  emit({ live: { ...s, kmh: f.kmh, gas: f.gas, brake: f.brake }, ...(s.say ? { said: s.say } : {}) })
  if (view.widgets.length) {
    window.petrolCoach?.overlay({ show: view.widgets, color: legible(getColors().main), opacity: view.opacity, deltaMs: s.deltaMs, gear: e.gear ?? 0, refGear: s.refGear, kmh: f.kmh, fuel: fuel ?? -1, fuelLaps: fuel === undefined ? -1 : (engineer.fuelLaps(fuel) ?? -1), grades: [...memory].sort((a, b) => a[0] - b[0]).slice(0, 30).map(([n, a]) => [n, a.lossMs]), steer: e.steer ?? 0, tyres: liveCar()?.core ?? [], brakeIn: s.next ? s.next.inM : -1, speeds, history, outline: view.widgets.includes('map') ? outline.filter((_, k) => k % Math.ceil(outline.length / 150) === 0) : [], pos: outline[s.i] ?? [0, 0], sectors, trace, next: s.next ? `Curva ${s.next.n}: frenada en ${Math.round(s.next.inM)} m` : 'Última recta', tip: view.said ?? '' })
  }
}
