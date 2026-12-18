// Dictado en tu PC con Whisper: se descarga una vez y después funciona sin internet. No usa ningún servicio de IA.
// Con tarjeta gráfica (WebGPU) corre el modelo «small»; sin ella, el «base» en el procesador, que es mucho más lento y algo peor.
export type WhisperState = { status: 'idle' | 'loading' | 'ready' | 'error'; percent: number; device?: 'gpu' | 'cpu'; lastMs?: number; error?: string }
let state: WhisperState = { status: 'idle', percent: 0 }
const listeners = new Set<() => void>()
const set = (s: WhisperState) => {
  state = s
  listeners.forEach((l) => l())
}
export const getWhisper = (): WhisperState => state
export function onWhisper(cb: () => void): () => void {
  listeners.add(cb)
  return () => void listeners.delete(cb)
}

type Asr = (audio: Float32Array, opts: Record<string, unknown>) => Promise<{ text: string }>
let loaded: Promise<Asr> | undefined

async function hasGpu(): Promise<boolean> {
  try {
    const gpu = (navigator as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu
    return !!(await gpu?.requestAdapter())
  } catch {
    return false
  }
}

/** Empieza a bajar y cargar el modelo en segundo plano. Se puede llamar las veces que haga falta. */
export function warmWhisper(): Promise<Asr> {
  loaded ??= (async () => {
    set({ status: 'loading', percent: 0 })
    const t = await import('@huggingface/transformers')
    t.env.allowLocalModels = false
    const files = new Map<string, { loaded: number; total: number }>()
    const progress_callback = (p: { status: string; file?: string; loaded?: number; total?: number }) => {
      if (p.status !== 'progress' || !p.file || !p.total) return
      files.set(p.file, { loaded: p.loaded ?? 0, total: p.total })
      const all = [...files.values()]
      const total = all.reduce((a, f) => a + f.total, 0)
      set({ ...state, status: 'loading', percent: Math.min(99, Math.round((all.reduce((a, f) => a + f.loaded, 0) / total) * 100)) })
    }
    const make = (model: string, opts: Record<string, unknown>) => t.pipeline('automatic-speech-recognition', model, { ...opts, progress_callback } as never) as unknown as Promise<Asr>
    let asr: Asr | undefined
    let device: 'gpu' | 'cpu' = 'cpu'
    if (await hasGpu()) {
      try {
        asr = await make('onnx-community/whisper-small', { device: 'webgpu', dtype: { encoder_model: 'fp32', decoder_model_merged: 'q4' } })
        device = 'gpu'
      } catch {
        files.clear() // sin GPU utilizable: se sigue con el procesador
      }
    }
    asr ??= await make('Xenova/whisper-base', { dtype: 'q8' })
    set({ status: 'ready', percent: 100, device })
    return asr
  })().catch((e) => {
    loaded = undefined // sin conexión la primera vez: se reintenta en la próxima
    set({ status: 'error', percent: 0, error: e instanceof Error ? e.message : String(e) })
    throw e
  })
  return loaded
}

/** Lo que dices, a texto, en español. Falla si el modelo aún no está listo: se avisa con getWhisper(). */
export async function whisperHear(samples: Float32Array): Promise<string> {
  if (state.status !== 'ready') throw new Error('El modelo de voz aún se está preparando.')
  const asr = await warmWhisper()
  const t0 = performance.now()
  const text = (await asr(samples, { language: 'spanish', task: 'transcribe' })).text.trim()
  set({ ...state, lastMs: Math.round(performance.now() - t0) })
  return text
}
