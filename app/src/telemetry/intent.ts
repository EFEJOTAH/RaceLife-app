// Entender qué preguntas, sea como sea que lo digas: un modelo pequeño (unos 120 MB, se baja una vez y corre en tu PC) pasa cada frase a un vector de
// significado y se busca la pregunta conocida más parecida. Es lo que hace que «cómo están las gomas de atrás» y «qué temperatura tienen los neumáticos
// traseros» sean lo mismo. No usa ningún servicio de IA, y lo que se contesta sale siempre de los datos del juego.
import { openModel, type Model } from '../lib/models'
import { createStore, readLocal, writeLocal } from '../lib/store'
import { plain } from '../lib/text'
import bank from './intents.json'

/** Por debajo no se contesta: se pregunta si se ha entendido bien. */
export const SURE = 0.8
export const MAYBE = 0.6

type Intent = { id: string; ask: string; examples: string[] }
export type Hit = { id: string; ask: string; score: number; margin: number }
const intents = bank as Intent[]

const stems = (text: string): string[] => plain(text).split(/[^a-z0-9ñ]+/).filter((w) => w.length > 3 && !/^(cuant|como|tengo|para|llev|esta|estoy|dime|hace|sobre|desde)/.test(w)).map((w) => w.slice(0, 5))
/** Con frases cortas el modelo se cree seguro de cosas que no se parecen en nada: si no comparten ni una palabra de peso, se pregunta antes de contestar. */
export function trusted(hit: Hit, said: string, examples: string[]): Hit {
  const words = new Set(stems(said))
  return hit.score < SURE || examples.some((e) => plain(e) === plain(said) || stems(e).some((w) => words.has(w))) ? hit : { ...hit, score: SURE - 0.01 }
}

export type IntentState = { status: 'idle' | 'loading' | 'ready' | 'error'; percent: number }
const store = createStore<IntentState>({ status: 'idle', percent: 0 })
export const getIntents = store.get
export const onIntents = store.on

const LEARNED = 'racelife.engineer.learned'
const MAX_LEARNED = 30
function learned(): Record<string, string[]> {
  const v = readLocal(LEARNED)
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, string[]>) : {}
}

let model: Model<'intents'> | undefined
let rows: { id: string; v: number[] }[] = []

/** Baja el modelo la primera vez y prepara las frases de ejemplo, más las que ya te ha entendido. Se puede llamar las veces que haga falta. */
export async function warmIntents(): Promise<void> {
  if (model) return
  const mine = (model = openModel('intents', (percent) => store.set({ percent })))
  store.set({ status: 'loading', percent: 0 })
  const said = learned()
  const examples = intents.flatMap((it) => [...it.examples, ...(said[it.id] ?? [])].map((text) => ({ id: it.id, text })))
  try {
    const vectors = await mine.run(examples.map((e) => e.text))
    rows = examples.map((e, i) => ({ id: e.id, v: vectors[i] }))
    store.set({ status: 'ready', percent: 100 })
  } catch {
    if (model !== mine) return // se cerró mientras cargaba
    sleepIntents()
    store.set({ status: 'error' }) // sin conexión la primera vez: se reintenta al hablar
  }
}

/** Suelta el modelo y su memoria. */
export function sleepIntents(): void {
  model?.stop()
  model = undefined
  rows = []
  store.set({ status: 'idle', percent: 0 })
}

/** La pregunta conocida que más se parece. undefined si el modelo aún no está listo. */
export async function classify(text: string): Promise<Hit | undefined> {
  if (!model || store.get().status !== 'ready' || !text.trim()) return undefined
  const [v] = await model.run([text])
  const best = new Map<string, number>()
  for (const r of rows) best.set(r.id, Math.max(best.get(r.id) ?? -1, r.v.reduce((s, x, i) => s + x * v[i], 0)))
  const [first, second] = [...best.entries()].sort((a, b) => b[1] - a[1])
  if (!first) return undefined
  const intent = intents.find((i) => i.id === first[0])
  return intent && trusted({ id: first[0], ask: intent.ask, score: first[1], margin: first[1] - (second?.[1] ?? 0) }, text, [...intent.examples, ...(learned()[first[0]] ?? [])])
}

/** Cómo lo dijiste, apuntado como ejemplo de esa pregunta: la próxima vez que lo digas así, ya lo entiende. */
export async function learn(id: string, said: string): Promise<void> {
  if (!model || store.get().status !== 'ready' || id === 'fuera') return
  const all = learned()
  const list = all[id] ?? []
  if (list.includes(said) || intents.some((i) => i.id === id && i.examples.includes(said))) return
  writeLocal(LEARNED, { ...all, [id]: [...list, said].slice(-MAX_LEARNED) })
  rows.push({ id, v: (await model.run([said]))[0] })
}

const MISSES = 'racelife.engineer.misses'
export type Miss = { said: string; guess?: string; score?: number }
export function getMisses(): Miss[] {
  const v = readLocal(MISSES)
  return Array.isArray(v) ? (v as Miss[]) : []
}
/** Lo que no ha sabido contestar, para verlo en el panel y poder enseñárselo. */
export const noteMiss = (m: Miss): void => writeLocal(MISSES, [m, ...getMisses().filter((x) => x.said !== m.said)].slice(0, 20))

/** La pregunta ya hecha de forma que el ingeniero la sepa contestar, con el número de curva o de vueltas que hayas dicho. */
export function askFrom(hit: Hit, heard: string): { ask: string } | { say: string } {
  const n = /\b(\d{1,3})\b/.exec(heard)?.[1]
  if (hit.id === 'curva') return n ? { ask: hit.ask.replace('{n}', n) } : { say: 'Dime el número de la curva.' }
  if (hit.id === 'gasolina_plan') return { ask: n ? hit.ask.replace('{n}', n) : hit.ask.replace(' para {n} vueltas', '') }
  if (hit.id === 'fuera') return { say: 'Eso no es de carreras. Pregúntame por tus tiempos, la gasolina, los neumáticos, los rivales, tus errores o una curva.' }
  return { ask: hit.ask }
}
