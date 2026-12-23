// Dictado en tu PC con Whisper: se descarga una vez y después funciona sin internet. No usa ningún servicio de IA.
import { openModel, type Model } from '../lib/models'
import { createStore } from '../lib/store'

export type WhisperState = { status: 'idle' | 'loading' | 'ready' | 'error'; percent: number; device?: 'gpu' | 'cpu'; lastMs?: number; error?: string }
const store = createStore<WhisperState>({ status: 'idle', percent: 0 })
export const getWhisper = store.get
export const onWhisper = store.on

let model: Model<'whisper'> | undefined

/** Empieza a bajar y cargar el modelo en segundo plano. Se puede llamar las veces que haga falta. */
export async function warmWhisper(): Promise<void> {
  if (model) return
  const mine = (model = openModel('whisper', (percent) => store.set({ percent })))
  store.set({ status: 'loading', percent: 0, error: undefined })
  try {
    const { device } = await mine.run(null)
    store.set({ status: 'ready', percent: 100, device })
  } catch (e) {
    if (model !== mine) return // se cerró mientras cargaba
    sleepWhisper()
    store.set({ status: 'error', error: e instanceof Error ? e.message : String(e) }) // sin conexión la primera vez: se reintenta al hablar
  }
}

/** Suelta el modelo y su memoria; al volver a usarlo se carga otra vez, ya sin descargar. */
export function sleepWhisper(): void {
  model?.stop()
  model = undefined
  store.set({ status: 'idle', percent: 0 })
}

/** Lo que dices, a texto, en español. Falla si el modelo aún no está listo: se avisa con getWhisper(). */
export async function whisperHear(samples: Float32Array): Promise<string> {
  if (!model || store.get().status !== 'ready') throw new Error('El modelo de voz aún se está preparando.')
  const t0 = performance.now()
  const { text } = await model.run(samples)
  store.set({ lastMs: Math.round(performance.now() - t0) })
  return text
}
