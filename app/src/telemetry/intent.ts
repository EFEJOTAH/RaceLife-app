// Entender qué preguntas, sea como sea que lo digas: un modelo pequeño (unos 120 MB, se baja una vez y corre en tu PC) pasa cada frase a un vector de
// significado y se busca la pregunta conocida más parecida. Es lo que hace que «cómo están las gomas de atrás» y «qué temperatura tienen los neumáticos
// traseros» sean lo mismo. No usa ningún servicio de IA, y lo que se contesta sale siempre de los datos del juego.
import bank from './intents.json'

const MODEL = 'Xenova/paraphrase-multilingual-MiniLM-L12-v2'
/** Por debajo no se contesta: se pregunta si se ha entendido bien. */
export const SURE = 0.8
export const MAYBE = 0.6

type Intent = { id: string; ask: string; examples: string[] }
export type Hit = { id: string; ask: string; score: number; margin: number }

type Extractor = (text: string, opts: Record<string, unknown>) => Promise<{ data: Float32Array | number[] }>
export type IntentState = { status: 'idle' | 'loading' | 'ready' | 'error'; percent: number }
let state: IntentState = { status: 'idle', percent: 0 }
const listeners = new Set<() => void>()
const set = (s: IntentState) => {
  state = s
  listeners.forEach((l) => l())
}
export const getIntents = (): IntentState => state
export function onIntents(cb: () => void): () => void {
  listeners.add(cb)
  return () => void listeners.delete(cb)
}

const LEARNED = 'racelife.engineer.learned'
const MAX_LEARNED = 30
function learned(): Record<string, string[]> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(LEARNED) ?? '{}')
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, string[]>) : {}
  } catch {
    return {}
  }
}

let rows: { id: string; v: number[] }[] = []
let extract: Extractor | undefined
let loaded: Promise<void> | undefined

const vector = async (s: string): Promise<number[]> => Array.from((await (extract as Extractor)(s, { pooling: 'mean', normalize: true })).data)

/** Baja el modelo la primera vez y prepara las frases de ejemplo, más las que ya te ha entendido. Se puede llamar las veces que haga falta. */
export function warmIntents(): Promise<void> {
  loaded ??= (async () => {
    set({ status: 'loading', percent: 0 })
    const t = await import('@huggingface/transformers')
    t.env.allowLocalModels = false
    const files = new Map<string, { loaded: number; total: number }>()
    extract = (await t.pipeline('feature-extraction', MODEL, {
      dtype: 'q8',
      progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => {
        if (p.status !== 'progress' || !p.file || !p.total) return
        files.set(p.file, { loaded: p.loaded ?? 0, total: p.total })
        const all = [...files.values()]
        set({ status: 'loading', percent: Math.min(99, Math.round((all.reduce((a, f) => a + f.loaded, 0) / all.reduce((a, f) => a + f.total, 0)) * 100)) })
      },
    } as never)) as unknown as Extractor
    const mine = learned()
    const built: typeof rows = []
    for (const it of bank as Intent[]) for (const e of [...it.examples, ...(mine[it.id] ?? [])]) built.push({ id: it.id, v: await vector(e) })
    rows = built
    set({ status: 'ready', percent: 100 })
  })().catch((e) => {
    loaded = undefined // sin conexión la primera vez: se reintenta en la próxima
    set({ status: 'error', percent: 0 })
    throw e
  })
  return loaded
}

/** La pregunta conocida que más se parece. undefined si el modelo aún no está listo. */
export async function classify(text: string): Promise<Hit | undefined> {
  if (state.status !== 'ready' || !text.trim()) return undefined
  const v = await vector(text)
  const best = new Map<string, number>()
  for (const r of rows) best.set(r.id, Math.max(best.get(r.id) ?? -1, r.v.reduce((s, x, i) => s + x * v[i], 0)))
  const [first, second] = [...best.entries()].sort((a, b) => b[1] - a[1])
  if (!first) return undefined
  const intent = (bank as Intent[]).find((i) => i.id === first[0]) as Intent
  return { id: first[0], ask: intent.ask, score: first[1], margin: first[1] - (second?.[1] ?? 0) }
}

/** Cómo lo dijiste, apuntado como ejemplo de esa pregunta: la próxima vez que lo digas así, ya lo entiende. */
export async function learn(id: string, said: string): Promise<void> {
  if (state.status !== 'ready' || id === 'fuera') return
  const store = learned()
  const list = store[id] ?? []
  if (list.includes(said) || (bank as Intent[]).some((i) => i.id === id && i.examples.includes(said))) return
  rows.push({ id, v: await vector(said) })
  try {
    localStorage.setItem(LEARNED, JSON.stringify({ ...store, [id]: [...list, said].slice(-MAX_LEARNED) }))
  } catch {
    // sin almacenamiento: dura hasta cerrar la app
  }
}

const MISSES = 'racelife.engineer.misses'
export type Miss = { said: string; guess?: string; score?: number }
export const getMisses = (): Miss[] => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(MISSES) ?? '[]')
    return Array.isArray(v) ? (v as Miss[]) : []
  } catch {
    return []
  }
}
/** Lo que no ha sabido contestar, para verlo en el panel y poder enseñárselo. */
export function noteMiss(m: Miss): void {
  try {
    localStorage.setItem(MISSES, JSON.stringify([m, ...getMisses().filter((x) => x.said !== m.said)].slice(0, 20)))
  } catch {
    // sin almacenamiento: no se apunta
  }
}

/** La pregunta ya hecha de forma que el ingeniero la sepa contestar, con el número de curva o de vueltas que hayas dicho. */
export function askFrom(hit: Hit, heard: string): { ask: string } | { say: string } {
  const n = /\b(\d{1,3})\b/.exec(heard)?.[1]
  if (hit.id === 'curva') return n ? { ask: hit.ask.replace('{n}', n) } : { say: 'Dime el número de la curva.' }
  if (hit.id === 'gasolina_plan') return { ask: n ? hit.ask.replace('{n}', n) : hit.ask.replace(' para {n} vueltas', '') }
  if (hit.id === 'fuera') return { say: 'Eso no es de carreras. Pregúntame por tus tiempos, la gasolina, los neumáticos, los rivales, tus errores o una curva.' }
  return { ask: hit.ask }
}
