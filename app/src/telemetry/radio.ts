// Radio con el ingeniero: mantienes pulsado un botón del volante, hablas, y te contesta con la voz del coach.
import { radioAnswer } from '../ai/engineer'
import { transcribe } from '../ai/groq'
import { toSamples16k, toWav16k } from './wav'
import { getWhisper, sleepWhisper, warmWhisper, whisperHear } from './whisper'
import { closestQuestion, fixSpeech, isGhost, recall, remember } from './speechFix'
import { askFrom, classify, getIntents, learn, MAYBE, noteMiss, sleepIntents, SURE, warmIntents } from './intent'
import { createStore, readLocal, writeLocal } from '../lib/store'
import { getGroqKey } from '../ai/key'
import { lapBrief } from '../analysis/lapBrief'
import { diagnosis, spokenDiagnosis } from '../analysis/diagnosis'
import { analyzeLap } from '../analysis/corners'
import { cornerTable, lapList, sessionBrief } from '../analysis/sessionBrief'
import { styleBrief } from '../analysis/driveStyle'
import { knowledgeFor, lookup } from '../ai/knowledge'
import { HELP, localAnswer } from './localAnswer'
import { wall, type Wall } from './pitwall'
import { hideNames, raceAnswer, raceBrief, type Asked } from './raceAnswer'
import { rivalsText } from './rivals'
import { listActivities, listAllLapTraces, listCircuits, listVehicles } from '../db/repo'
import { quickAnswer } from './carInfo'
import { coachContext, getCoach, liveCar, micOpen, runCommand, speak } from './coach'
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
export type RadioView = Prefs & { button?: Button; assigning: boolean; state: 'idle' | 'listening' | 'thinking'; heard?: string; answer?: string }

const KEY = 'racelife.radio'
function savedButton(): Button | undefined {
  const b = readLocal(KEY) as Button | null | undefined
  return b && typeof b.device === 'string' && typeof b.id === 'string' ? b : undefined
}
const PREFS = 'racelife.radio.prefs'
function savedPrefs(): Prefs {
  const p = readLocal(PREFS) as Partial<Prefs> | null | undefined
  return { name: String(p?.name ?? ''), mic: String(p?.mic ?? ''), toggle: p?.toggle === true }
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
  try {
    const key = await getGroqKey()
    if (!key && !window.petrolCoach?.listen) throw new Error('El dictado sin internet solo funciona en la app de Windows.')
    const stream = await navigator.mediaDevices.getUserMedia({ audio: store.get().mic ? { deviceId: { ideal: store.get().mic } } : true })
    if (!wanted) return stream.getTracks().forEach((t) => t.stop()) // soltó antes de que abriera el micro
    const chunks: Blob[] = []
    const since = performance.now()
    recorder = new MediaRecorder(stream)
    recorder.ondataavailable = (e) => chunks.push(e.data)
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop())
      recorder = undefined
      // el micro sigue «abierto» para los demás hasta que la radio tenga su respuesta: si no, el coach habla en medio
      if (performance.now() - since < 400) {
        micOpen(false)
        return emit({ state: 'idle' }) // un toque sin querer
      }
      void answer(new Blob(chunks, { type: 'audio/webm' }), key?.key)
    }
    micOpen(true)
    recorder.start()
    emit({ state: 'listening', heard: undefined, answer: undefined })
  } catch (e) {
    wanted = false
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
  return `Curva ${n}, en el metro ${Math.round(c.apexM)}: ${Math.abs(c.lossMs) < 40 ? 'igual que tu mejor vuelta' : `${c.lossMs > 0 ? 'pierdes' : 'ganas'} ${s} segundos frente a tu mejor`}. ${c.tips.slice(0, 3).join(' ')}`.trim()
}

/** La última vuelta guardada, curva a curva y comparada con la mejor otra del mismo coche y circuito. */
async function savedLap(): Promise<{ text: string; where: string; listed?: boolean; counted?: number[]; mistakes?: string; corner?: (n: number) => string | undefined }> {
  try {
    const all = (await listAllLapTraces()).filter((t) => !t.driver)
    const lap = [...all].sort((a, b) => b.at - a.at)[0]
    if (!lap) return { text: 'No hay ninguna vuelta guardada con telemetría.', where: '' }
    const ref = all.filter((t) => t.id !== lap.id && t.circuitId === lap.circuitId && t.vehicleId === lap.vehicleId).sort((a, b) => a.ms - b.ms)[0]
    const [circuits, vehicles] = await Promise.all([listCircuits(), listVehicles()])
    const v = vehicles.find((x) => x.id === lap.vehicleId)
    const where = [circuits.find((c) => c.id === lap.circuitId)?.name, v && `${v.make} ${v.model}`].filter(Boolean).join(', ')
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
    return { text: [apart, list, verdict, lapBrief(lap, ref, where), styleBrief(lap.profile), sessionBrief(session), cornerTable(session)].filter(Boolean).join('\n'), where, listed: times.length > 0, counted: times.filter((_, i) => traced[i]), mistakes: ref ? spokenDiagnosis(lap.profile, ref.profile) : undefined, corner: ref ? cornerSaid(lap.profile, ref.profile) : undefined }
  } catch {
    return { text: '', where: '' } // sin base de datos se contesta con lo que haya en vivo
  }
}

// lo último que se ha hablado, para que se le pueda repreguntar («¿y el de detrás?», «¿y en la 3?»)
let talked: string[] = []
type Thought = { text: string; asked?: Asked; /** lo que no estaba seguro de haber entendido: si dices que sí, se contesta */ offer?: { id: string; ask: string; said: string } }
let last: (Thought & { at: number }) | undefined
const TALK_MS = 2 * 60_000
const REPEAT = /^(repite|repitelo|repitemelo|otra vez|como( dices| has dicho)?|que( has dicho| dices)?|no te (he oido|oigo|entiendo|he entendido))$/

/** Lo que le has dicho, contestado: primero con los datos de la carrera y del coche; lo que no sale de ahí, con la IA si hay clave. */
export async function askEngineer(said: string): Promise<string> {
  const recent = last && Date.now() - last.at < TALK_MS ? last : undefined
  if (recent && REPEAT.test(fixSpeech(said))) return recent.text
  const yes = recent?.offer && /^(si|eso|eso es|exacto|correcto|afirmativo|claro)\b/.test(fixSpeech(said)) ? recent.offer : undefined
  if (yes) void learn(yes.id, yes.said)
  const thought = await think(yes?.ask ?? said, recent?.asked), { text } = thought
  if (/^Te copio/.test(text) && store.get().name) return text.replace(/\.$/, `, ${store.get().name}.`)
  last = { ...thought, asked: thought.asked ?? recent?.asked, at: Date.now() } // un «gracias» en medio no corta el hilo
  talked = [...talked.slice(-3), `Piloto: ${said}\nTú: ${text}`]
  return text
}

async function think(said: string, before?: Asked): Promise<Thought> {
  const heard = fixSpeech(said), race = wall()
  const now = raceAnswer(heard, race, before, said)
  if (now) return now
  const fact = quickAnswer(heard, liveCar())
  if (fact) return { text: fact }
  const c = coachContext()
  const lap = await savedLap()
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
  const thought = local ? undefined : await ai(hideNames(said, race), [raceBrief(race) ?? rivalsText(c.rivals), car && c.car, lap.text, knowledgeFor(heard, place)].map((p) => p && hideNames(p, race)), race)
  // 4) sin IA: la pregunta conocida que más se le parece por palabras, y lo que haya en el conocimiento guardado
  if (!local && !thought) {
    const near = closestQuestion(heard)
    local = near ? run(near) : undefined
    if (local && near) remember(heard, near)
    // solo a lo que pide una explicación: a lo demás, una frase cogida al vuelo confunde más que ayuda
    if (/^(y )?(que (es|son|significa|quiere decir)|como|por ?que|para que|explica|hablame|cuentame)\b|circuito|trazado/.test(heard)) local ??= lookup(`${heard} ${talked.at(-1) ?? ''}`, place)
  }
  if (!local && !thought) noteMiss({ said: heard, guess: hit?.id, score: hit && Math.round(hit.score * 100) / 100 })
  if (local ?? thought) return { text: (local ?? thought)! }
  if (!hit || hit.score < MAYBE || hit.id === 'fuera') return { text: `He entendido «${heard}». ${HELP}` }
  const ask = hit.ask.replace(/ (para )?\{n\}( vueltas)?/, '')
  return { text: `No estoy seguro de haberte entendido. ¿Preguntas «${ask}»?`, offer: { id: hit.id, ask, said: heard } }
}

/** La IA, con la telemetría como contexto y sin el nombre de nadie. Sin clave, sin internet o sin cupo, undefined. */
async function ai(heard: string, parts: (string | undefined | false)[], race: Wall): Promise<string | undefined> {
  try {
    const key = await getGroqKey()
    if (!key) return undefined
    const context = [...parts, talked.length ? `Lo último que habéis hablado:\n${hideNames(talked.join('\n'), race)}` : ''].filter(Boolean).join('\n').slice(0, 12_000)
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
  if (!key) throw new Error('El dictado sin internet solo funciona en la app de Windows.')
  return transcribe(audio, key)
}

const answer = (audio: Blob, key?: string): Promise<void> => reply(() => hear(audio, key))
/** Una pregunta escrita o tocada en pantalla: se contesta igual que si la hubieras dicho. */
export async function ask(text: string): Promise<void> {
  if (!getCoach().enabled || store.get().state !== 'idle') return
  emit({ heard: text, answer: undefined })
  await reply(async () => text)
}

async function reply(what: () => Promise<string>): Promise<void> {
  emit({ state: 'thinking' })
  try {
    const heard = await what()
    emit({ heard })
    const cmd = parseCommand(heard)
    const said = cmd ? runCommand(cmd) : await askEngineer(heard)
    emit({ state: 'idle', answer: said })
    micOpen(false)
    speak(said, 'radio')
  } catch (e) {
    const text = e instanceof Error ? e.message : 'No te he podido contestar.'
    emit({ state: 'idle', answer: text })
    micOpen(false)
    speak(text, 'radio')
  }
}
