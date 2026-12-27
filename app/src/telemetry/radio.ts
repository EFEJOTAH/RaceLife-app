// Radio con el ingeniero: mantienes pulsado un botón del volante, hablas, y te contesta con la voz del coach.
import { asksBraking, brakeAnswer, brakeRefs, type BrakeRef } from '../analysis/brakeRefs'
import { detectCorners } from '../analysis/corners'
import { realTrackKey } from '../circuits/realTracks'
import { radioAnswer } from '../ai/engineer'
import { transcribe } from '../ai/groq'
import { toSamples16k, toWav16k } from './wav'
import { getWhisper, sleepWhisper, warmWhisper, whisperHear } from './whisper'
import { closestQuestion, fixSpeech, isGhost, numbersToDigits, recall, remember } from './speechFix'
import { askFrom, classify, getIntents, learn, MAYBE, noteMiss, sleepIntents, SURE, warmIntents } from './intent'
import { createStore, readLocal, writeLocal } from '../lib/store'
import { getGroqKey } from '../ai/key'
import { lapBrief } from '../analysis/lapBrief'
import { diagnosis, spokenDiagnosis } from '../analysis/diagnosis'
import { analyzeLap } from '../analysis/corners'
import { cornerTable, lapList, sessionBrief } from '../analysis/sessionBrief'
import { styleBrief } from '../analysis/driveStyle'
import { calcSaid } from '../ai/calc'
import { categoryOfCar, categorySaid } from '../ai/categories'
import { carSaid } from '../ai/garage'
import { deeper, knowledgeFor, lookup, MORE, sourceOf, teach } from '../ai/knowledge'
import { SRC, type Source } from '../ai/sources'
import { habits, pace } from '../analysis/history'
import { habitSaid, lesson, paceSaid } from '../analysis/lesson'
import { carTip } from '../analysis/guide'
import { causes } from '../analysis/causes'
import { carClass } from './carClass'
import { HELP, localAnswer } from './localAnswer'
import { wall } from './pitwall'
import { hideNames, raceAnswer, raceBrief, type Asked } from './raceAnswer'
import { rivalsText } from './rivals'
import { listActivities, listAllLapTraces, listCircuits, listVehicles } from '../db/repo'
import { quickAnswer } from './carInfo'
import { coachContext, getCoach, liveCar, micOpen, runCommand, tell } from './coach'
import { audioFor } from './voice'
import type { LapTrace } from '../domain/types'
import { liveFromPc } from '../sync/lan'
import { parseCommand } from './commands'
import { isController, layout, readReport, type Field, type HidCollection } from './hid'
import { fmtSec } from '../lib/format'

type Device = {
  vendorId: number
  productId: number
  productName: string
  opened: boolean
  collections: HidCollection[]
  open(): Promise<void>
  addEventListener(type: 'inputreport', cb: (e: { reportId: number; data: DataView }) => void): void
}
type Hid = { getDevices(): Promise<Device[]>; requestDevice(o: { filters: unknown[] }): Promise<Device[]> }
const hid = (): Hid | undefined => (typeof navigator === 'undefined' ? undefined : (navigator as { hid?: Hid }).hid)

type Button = { device: string; name: string; id: string }
type Prefs = { name: string; mic: string; /** pulsar para empezar y volver a pulsar para enviar */ toggle: boolean }
export type RadioView = Prefs & { button?: Button; assigning: boolean; state: 'idle' | 'listening' | 'thinking'; heard?: string; answer?: string; /** de dónde sale lo que ha contestado, si es de un libro o de un reglamento */ source?: Source }

const KEY = 'racelife.radio'
function savedButton(): Button | undefined {
  const b = readLocal(KEY) as Button | null | undefined
  return b && typeof b.device === 'string' && typeof b.id === 'string' ? b : undefined
}
/** Los modelos, el botón del volante y el dictado sin internet son de la app de Windows. */
const onPc = (): boolean => typeof window !== 'undefined' && !!window.petrolCoach
const NO_DICTATION = 'Para hablarle desde aquí hace falta la clave gratuita de Groq (Ajustes, Avanzado). Las preguntas de abajo funcionan sin ella.'
const PREFS = 'racelife.radio.prefs'
function savedPrefs(): Prefs {
  const p = readLocal(PREFS) as Partial<Prefs> | null | undefined
  return { name: String(p?.name ?? ''), mic: String(p?.mic ?? ''), toggle: typeof p?.toggle === 'boolean' ? p.toggle : !onPc() } // con el dedo, mantener pulsado se corta solo
}

const store = createStore<RadioView>({ ...savedPrefs(), button: savedButton(), assigning: false, state: 'idle' })
export const getRadio = store.get
export const onRadio = store.on
const emit = store.set
export function setRadio(patch: Partial<Prefs>): void {
  emit(patch)
  const { name, mic, toggle } = store.get()
  writeLocal(PREFS, { name, mic, toggle })
}

// Los dos modelos ocupan más de un giga (casi todo en la tarjeta gráfica, que hace falta para el juego): solo están abiertos mientras se usan.
const IDLE_MS = 10 * 60_000
let idle: ReturnType<typeof setTimeout> | undefined
function sleep(): void {
  clearTimeout(idle)
  if (getWhisper().status !== 'idle') sleepWhisper()
  if (getIntents().status !== 'idle') sleepIntents()
}
/** Abre los modelos y los deja abiertos diez minutos más. */
function wake(): void {
  if (!onPc()) return // más de un giga en un móvil, no
  clearTimeout(idle)
  idle = setTimeout(sleep, IDLE_MS)
  void warmWhisper()
  void warmIntents()
}
/** Lo llama la telemetría cada pocos segundos mientras conduces: así la radio ya entiende bien la primera pregunta. */
export function radioDriving(): void {
  if (!getCoach().enabled) return sleep()
  // sin internet la primera vez se queda en «error»: se reintenta al hablar, no cada pocos segundos
  if (store.get().button && getWhisper().status !== 'error' && getIntents().status !== 'error') wake()
}

/** Se pulsa el botón de la radio (en el volante o en pantalla). */
export function press(): void {
  if (store.get().toggle && store.get().state === 'listening') stopTalking()
  else void talk()
}
export function release(): void {
  if (!store.get().toggle) stopTalking()
}
const attached = new WeakSet<Device>()
async function attach(devices: Device[]): Promise<void> {
  for (const d of devices) {
    if (attached.has(d) || !isController(d.collections)) continue
    try {
      if (!d.opened) await d.open()
    } catch {
      continue // lo tiene otro programa en exclusiva
    }
    attached.add(d)
    const fields: Field[] = layout(d.collections).filter((f) => f.kind === 'button')
    const key = `${d.vendorId}:${d.productId}`
    const was = new Map<string, number>()
    d.addEventListener('inputreport', (e) => {
      for (const [f, v] of readReport(fields, e.reportId, e.data)) {
        const before = was.get(f.id)
        was.set(f.id, v)
        if (before === undefined || before === v) continue // el primer informe solo dice cómo estaba
        if (store.get().assigning) {
          if (!v) continue
          const button = { device: key, name: d.productName, id: f.id }
          writeLocal(KEY, button)
          emit({ button, assigning: false })
        } else if (store.get().button?.device === key && store.get().button?.id === f.id) {
          if (v) press()
          else release()
        }
      }
    })
  }
}

export function startRadio(): void {
  void hid()?.getDevices().then(attach, () => undefined)
}

export function assignButton(): void {
  const api = hid()
  if (!api) return emit({ answer: 'El botón del volante solo funciona en la app de Windows.' })
  emit({ assigning: !store.get().assigning, answer: undefined })
  void api.getDevices().then(async (found) => attach(found.length ? found : await api.requestDevice({ filters: [] })), () => undefined)
}

let recorder: MediaRecorder | undefined
let wanted = false

export async function talk(): Promise<void> {
  if (!getCoach().enabled) return // ingeniero apagado
  if (wanted || store.get().state !== 'idle') return
  wanted = true
  wake()
  audioFor('play-and-record')
  try {
    const key = await getGroqKey()
    if (!key && !window.petrolCoach?.listen) throw new Error(NO_DICTATION)
    const stream = await navigator.mediaDevices.getUserMedia({ audio: store.get().mic ? { deviceId: { ideal: store.get().mic } } : true })
    if (!wanted) { // soltó antes de que abriera el micro
      audioFor('playback')
      return stream.getTracks().forEach((t) => t.stop())
    }
    const chunks: Blob[] = []
    const since = performance.now()
    recorder = new MediaRecorder(stream)
    recorder.ondataavailable = (e) => chunks.push(e.data)
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop())
      const type = recorder?.mimeType || 'audio/webm'
      recorder = undefined
      audioFor('playback')
      // el micro sigue «abierto» para los demás hasta que la radio tenga su respuesta: si no, el coach habla en medio
      if (performance.now() - since < 400) {
        micOpen(false)
        return emit({ state: 'idle' }) // un toque sin querer
      }
      void answer(new Blob(chunks, { type }), key?.key)
    }
    micOpen(true)
    recorder.start()
    emit({ state: 'listening', heard: undefined, answer: undefined, source: undefined })
  } catch (e) {
    wanted = false
    audioFor('playback')
    micOpen(false)
    emit({ state: 'idle', answer: e instanceof Error ? e.message : 'No se pudo abrir el micrófono.' })
  }
}

export function stopTalking(): void {
  wanted = false
  if (recorder?.state === 'recording') recorder.stop()
}

/** Una curva de la vuelta frente a la mejor, con los datos tal cual salen del análisis. */
const cornerSaid = (lap: Parameters<typeof analyzeLap>[0], ref: Parameters<typeof analyzeLap>[1]) => (n: number) => {
  const c = analyzeLap(lap, ref).corners.find((x) => x.n === n)
  if (!c) return `No encuentro la curva ${n} en tu última vuelta.`
  const s = fmtSec(c.lossMs)
  return `Curva ${n}: ${Math.abs(c.lossMs) < 40 ? 'igual que tu mejor vuelta' : `${c.lossMs > 0 ? 'pierdes' : 'ganas'} ${s} segundos frente a tu mejor`}. ${c.tips.slice(0, 3).join(' ')}`.trim()
}

/** Lo que un entrenador sabe de ti por tus vueltas guardadas: qué repites, lo regular que eres, qué practicar y cómo se lleva tu coche. */
function coachSaid(q: string, all: LapTrace[], lap: LapTrace, ref: LapTrace | undefined, times: number[], car?: { name: string; category?: string }): string | undefined {
  if (/que (error|errores|fallo|fallos)? ?(repito|mas repito)|errores (repito|tipicos|de siempre|habituales)|(mala|malas) costumbre|que me pasa siempre|mis vicios/.test(q)) {
    const h = habits(all)
    return h.list.length ? habitSaid(h) : 'Todavía no veo ningún error que repitas. Necesito varias vueltas tuyas guardadas para saberlo.'
  }
  if (/(soy|he sido|voy|estoy siendo) (muy |mas )?(regular|constante|consistente)|mi (regularidad|constancia|consistencia)/.test(q)) {
    const p = pace(times)
    return p ? paceSaid(p) : 'Me faltan vueltas para saberlo: da al menos cinco seguidas en la misma sesión.'
  }
  if (/que (ejercicio|practico|entreno|trabajo)|(ejercicio|que puedo hacer|que hago) para mejorar|como (entreno|mejoro|bajo) (mi|mis|el) (tiempo|vuelta|ritmo)|en que me (centro|concentro)|que (hago|pruebo) en la proxima vuelta/.test(q)) {
    if (!ref) return 'Da otra vuelta completa y te digo qué practicar: ahora no tengo con qué compararte.'
    return lesson({ gapMs: lap.ms - ref.ms, rows: causes(lap.profile, ref.profile, { sameCar: true }), unlike: [] }).at(-1)!.text
  }
  if (/como (se )?(conduzco|conduce|llevo|lleva|piloto|pilota) (este|mi|el) coche|(consejo|truco)s? (para|de|con) (este|mi) coche/.test(q) && car) return carTip(car.name, carClass(car.name, car.category))
  return undefined
}

const braking = (track: string, p: LapTrace['profile']) => ({
  refs: brakeRefs(track, p),
  mine: (n: number) => { const c = detectCorners(p).find((x) => x.n === n); return c && c.brakeEnd > c.brakeStart ? Math.round((c.apex - c.brakeStart) * p.step) : undefined },
})

/** La última vuelta guardada, curva a curva y comparada con la mejor otra del mismo coche y circuito. */
async function savedLap(): Promise<{ text: string; where: string; /** marca y modelo */ car?: string; track?: string; braking?: { refs: Map<number, BrakeRef>; mine: (n: number) => number | undefined }; listed?: boolean; counted?: number[]; mistakes?: string; coach?: (q: string) => string | undefined; corner?: (n: number) => string | undefined }> {
  try {
    const all = (await listAllLapTraces()).filter((t) => !t.driver)
    const lap = [...all].sort((a, b) => b.at - a.at)[0]
    if (!lap) return { text: 'No hay ninguna vuelta guardada con telemetría.', where: '' }
    const ref = all.filter((t) => t.id !== lap.id && t.circuitId === lap.circuitId && t.vehicleId === lap.vehicleId).sort((a, b) => a.ms - b.ms)[0]
    const [circuits, vehicles] = await Promise.all([listCircuits(), listVehicles()])
    const v = vehicles.find((x) => x.id === lap.vehicleId)
    const track = circuits.find((c) => c.id === lap.circuitId)?.name ?? ''
    const where = [track, v && `${v.make} ${v.model}`].filter(Boolean).join(', ')
    const session = all.filter((t) => t.circuitId === lap.circuitId && t.vehicleId === lap.vehicleId)
    // la sesión entera, también las vueltas que no se pudieron guardar con telemetría
    const act = (await listActivities()).find((a) => a.id === lap.activityId)
    const times = act?.lapTimes ?? []
    const traced = times.map((_, i) => all.some((t) => t.activityId === lap.activityId && t.lap === i + 1))
    const list = lapList(times, traced)
    const now = liveCar()
    const words = (now?.car ?? '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && w !== 'ks')
    const apart = now?.car && words.length && !words.some((w) => where.toLowerCase().includes(w)) ? `Ojo: el coche en pista ahora es «${now.car}`  + (now.track ? ` en ${now.track}` : '') + `» y estas vueltas guardadas son de ${where}: si no coinciden, de este coche aún no hay vueltas guardadas.` : ''
    const before = session.filter((t) => t.id !== lap.id && t.id !== ref?.id && !t.profile.origin).sort((a, b) => b.at - a.at).slice(0, 2).map((t) => t.profile)
    const verdict = ref ? diagnosis(lap.profile, ref.profile, before) : ''
    return { text: [apart, list, verdict, lapBrief(lap, ref, where), styleBrief(lap.profile), sessionBrief(session), cornerTable(session)].filter(Boolean).join('\n'), where, car: v && `${v.make} ${v.model}`, track, braking: braking(track, lap.profile), listed: times.length > 0, counted: times.filter((_, i) => traced[i]), mistakes: ref ? spokenDiagnosis(lap.profile, ref.profile) : undefined, coach: (q) => coachSaid(q, all, lap, ref, times, v && { name: `${v.make} ${v.model}`, category: v.category }), corner: ref ? cornerSaid(lap.profile, ref.profile) : undefined }
  } catch {
    return { text: '', where: '' } // sin base de datos se contesta con lo que haya en vivo
  }
}

// lo último que se ha hablado, para que se le pueda repreguntar («¿y el de detrás?», «¿y en la 3?»)
let talked: string[] = []
type Thought = { text: string; asked?: Asked; source?: Source; /** la pregunta de saber que contesta, por si pides más detalle */ about?: string; /** lo que no estaba seguro de haber entendido: si dices que sí, se contesta */ offer?: { id: string; ask: string; said: string } }
let last: (Thought & { at: number }) | undefined
const TALK_MS = 2 * 60_000
const REPEAT = /^(repite|repitelo|repitemelo|otra vez|como( dices| has dicho)?|que( has dicho| dices)?|no te (he oido|oigo|entiendo|he entendido))$/

/** Lo que le has dicho, contestado: primero con los datos de la carrera y del coche; lo que no sale de ahí, con la IA si hay clave. */
export async function askEngineer(said: string): Promise<string> {
  const recent = last && Date.now() - last.at < TALK_MS ? last : undefined
  if (recent && REPEAT.test(fixSpeech(said))) return recent.text
  const more = recent?.about && MORE.test(fixSpeech(said)) ? (deeper(recent.about, recent.text) ?? 'De eso ya te he dado el detalle que tengo.') : undefined
  if (recent && more) {
    last = { text: more, source: sourceOf(more), about: recent.about, asked: recent.asked, at: Date.now() }
    return more
  }
  const yes = recent?.offer && /^(si|eso|eso es|exacto|correcto|afirmativo|claro)\b/.test(fixSpeech(said)) ? recent.offer : undefined
  if (yes) void learn(yes.id, yes.said)
  const thought = await think(yes?.ask ?? said, recent?.asked), { text } = thought
  if (/^Te copio/.test(text) && store.get().name) return text.replace(/\.$/, `, ${store.get().name}.`)
  last = { ...thought, asked: thought.asked ?? recent?.asked, at: Date.now() } // un «gracias» en medio no corta el hilo
  talked = [...talked.slice(-3), `Piloto: ${said}\nTú: ${text}`]
  return text
}

/** Dónde se frena: lo que recomiendan las guías del circuito y, donde no dicen nada, lo que haces tú en la última. */
async function brakingSaid(heard: string): Promise<Thought | undefined> {
  if (!asksBraking(heard)) return undefined
  const saved = await savedLap(), track = liveCar()?.track
  const here = !track || realTrackKey(track) === realTrackKey(saved.track ?? '') // tus curvas solo valen si estás en el mismo circuito
  const known = brakeAnswer(heard, track ?? saved.track, here ? saved.braking?.refs : undefined)
  if (known) return known
  const n = Number(heard.match(/\b(?:curva|la) (\d{1,2})\b/)?.[1]), m = here ? saved.braking?.mine(n) : undefined
  return m ? { text: `De la curva ${n} no tengo una referencia publicada. En tu última vuelta empiezas a frenar ${m} metros antes del vértice: busca ahí algo fijo, como un cartel o el principio de un piano.` } : undefined
}

async function think(said: string, before?: Asked): Promise<Thought> {
  const heard = fixSpeech(said)
  const sum = calcSaid(numbersToDigits(said)) // antes de limpiar la frase: necesita las comas
  if (sum) return { text: sum }
  // el coche concreto antes que su categoría; sin juego abierto, el de la última vuelta guardada
  const mine = liveCar()?.car ?? (/\b(mi|este|el) coche\b|(mi|esta) (categoria|clase)/.test(heard) ? (await savedLap()).car : undefined) ?? ''
  const one = carSaid(heard, mine)
  if (one) return { ...one, about: heard }
  const kind = categorySaid(heard, categoryOfCar(mine)) // antes que la carrera: «la clasificación de la F1» no es la tuya
  if (kind) return { text: kind.text, source: kind.src && SRC[kind.src], about: heard }
  const braking = await brakingSaid(heard)
  if (braking) return { ...braking, about: heard }
  const race = onPc() ? wall() : (await liveFromPc()).wall ?? wall() // en el móvil, la carrera es la del PC
  const now = raceAnswer(heard, race, before, said)
  if (now) return now
  const fact = quickAnswer(heard, liveCar())
  if (fact) return { text: fact }
  const taught = teach(heard) // «qué es», «cómo se hace»: si está en el libro, no hace falta más
  const c = coachContext()
  const lap = await savedLap()
  const coached = lap.coach?.(heard)
  if (coached) return { text: coached }
  if (taught) return { text: taught, source: sourceOf(taught), about: heard }
  const car = liveCar()
  const run = (q: string) =>
    localAnswer(q, {
      laps: lap.counted?.length ? lap.counted : c.laps,
      ref: c.ref,
      deltaMs: c.deltaMs,
      rivals: rivalsText(c.rivals, 2),
      mistakes: lap.mistakes,
      car,
      fuelLaps: c.fuelLaps,
      lapsDone: c.lapsDone,
      fuelPlan: c.fuelPlan,
      spotter: c.spotter,
      now: c.now,
      sectors: c.sectors,
      incidents: c.incidents,
      spots: c.spots,
      corner: lap.corner,
    })
  const place = `${lap.where} ${car?.car ?? ''} ${car?.track ?? ''}`
  // 1) por el significado: la pregunta conocida más parecida, diga lo que diga; solo si está bastante seguro
  const hit = await classify(heard).catch(() => undefined)
  let local: string | undefined
  if (hit && hit.score >= SURE) {
    const r = askFrom(hit, heard)
    if ('say' in r) local = r.say
    else if ((hit.id === 'errores' || hit.id === 'pierdo') && !lap.mistakes) local = 'Aún no tengo una vuelta tuya guardada con la que compararte. Da una vuelta completa y te digo dónde pierdes.'
    else {
      const known = raceAnswer(r.ask, race, before)
      if (known) {
        void learn(hit.id, heard)
        return known
      }
      local = run(r.ask)
      if (local) void learn(hit.id, heard) // así dicho, la próxima vez ya lo entiende
    }
  }
  // 2) si no hay modelo o no está seguro: como se dijo
  local ??= run(heard) ?? run(recall(heard) ?? '')
  // 3) lo que no es un dato suelto (qué hacer, por qué, comparar, explicar), la IA con toda la carrera delante
  const thought = local ? undefined : await ai(hideNames(said, race), [raceBrief(race) ?? rivalsText(c.rivals), talked.length > 0 && `Lo último que habéis hablado:\n${talked.join('\n')}`, car && c.car, knowledgeFor(heard, place), lap.text].map((p) => p && hideNames(p, race)))
  // 4) sin IA: la pregunta conocida que más se le parece por palabras, y lo que haya en el conocimiento guardado
  if (!local && !thought) {
    const near = closestQuestion(heard)
    local = near ? run(near) : undefined
    if (local && near) remember(heard, near)
    // solo a lo que pide una explicación: a lo demás, una frase cogida al vuelo confunde más que ayuda
    if (/^(y )?(que (es|son|significa|quiere decir)|como|por ?que|para que|explica|hablame|cuentame)\b|circuito|trazado/.test(heard)) local ??= lookup(`${heard} ${talked.at(-1) ?? ''}`, place)
  }
  if (!local && !thought) noteMiss({ said: heard, guess: hit?.id, score: hit && Math.round(hit.score * 100) / 100 })
  if (local ?? thought) return { text: (local ?? thought)!, source: sourceOf(local ?? '') }
  if (!hit || hit.score < MAYBE || hit.id === 'fuera') return { text: `He entendido «${heard}». ${HELP}` }
  const ask = hit.ask.replace(/ (para )?\{n\}( vueltas)?/, '')
  return { text: `No estoy seguro de haberte entendido. ¿Preguntas «${ask}»?`, offer: { id: hit.id, ask, said: heard } }
}

/** La IA, con la telemetría como contexto y sin el nombre de nadie. Sin clave, sin internet o sin cupo, undefined. */
async function ai(heard: string, parts: (string | undefined | false)[]): Promise<string | undefined> {
  try {
    const key = await getGroqKey()
    if (!key) return undefined
    // el cupo gratis son 8.000 tokens por minuto con lo que contesta: lo del final, las tablas de vueltas, es lo que se recorta
    const context = parts.filter(Boolean).join('\n').slice(0, 7_500)
    return await radioAnswer(heard, context, key.key, key.model)
  } catch {
    return undefined
  }
}

/** Lo que dices, a texto: con el reconocedor de Windows sin internet; fuera de la app de Windows, con Whisper de Groq si hay clave. */
async function hear(audio: Blob, key?: string): Promise<string> {
  // Whisper en tu PC entiende mucho mejor que el reconocedor de Windows; mientras se abre (o se descarga la primera vez), se usa el de Windows
  if (getWhisper().status === 'ready') {
    const text = await whisperHear(await toSamples16k(audio))
    if (!text || isGhost(text)) throw new Error('No te he oído. Repite.')
    return text
  }
  const local = window.petrolCoach?.listen
  if (local) {
    const r = await local(await toWav16k(audio))
    if (r.error) throw new Error(r.error)
    if (!r.text) throw new Error('No te he oído. Repite.')
    return r.text
  }
  if (!key) throw new Error(NO_DICTATION)
  return transcribe(audio, key)
}

const answer = (audio: Blob, key?: string): Promise<void> => reply(() => hear(audio, key))
/** Una pregunta escrita o tocada en pantalla: se contesta igual que si la hubieras dicho. */
export async function ask(text: string): Promise<void> {
  if (store.get().state !== 'idle') return
  emit({ heard: text, answer: undefined, source: undefined })
  await reply(async () => text)
}

async function reply(what: () => Promise<string>): Promise<void> {
  emit({ state: 'thinking' })
  try {
    const heard = await what()
    emit({ heard })
    const cmd = parseCommand(heard)
    const said = cmd ? runCommand(cmd) : await askEngineer(heard)
    emit({ state: 'idle', answer: said, source: cmd || last?.text !== said ? undefined : last.source })
    micOpen(false)
    tell(said) // se lo has preguntado tú: siempre en voz alta
  } catch (e) {
    const text = e instanceof Error ? e.message : 'No te he podido contestar.'
    emit({ state: 'idle', answer: text, source: undefined })
    micOpen(false)
    tell(text)
  }
}
