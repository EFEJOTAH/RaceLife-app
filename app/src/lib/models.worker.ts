// Los modelos que corren en tu PC (voz, significado y quitar fondos), cada uno en su propio hilo: no frenan la pantalla
// y al cerrar el hilo se devuelve toda su memoria, también la de la tarjeta gráfica. Lo maneja models.ts.
import * as t from '@huggingface/transformers'
import type { Inputs, ModelName, Outputs } from './models'

t.env.allowLocalModels = false

const files = new Map<string, { loaded: number; total: number }>()
const progress_callback = (p: { status: string; file?: string; loaded?: number; total?: number }) => {
  if (p.status !== 'progress' || !p.file || !p.total) return
  files.set(p.file, { loaded: p.loaded ?? 0, total: p.total })
  let loaded = 0, total = 0
  for (const f of files.values()) {
    loaded += f.loaded
    total += f.total
  }
  postMessage({ percent: Math.min(99, Math.round((loaded / total) * 100)) })
}
// los tipos de la librería no describen cada modelo: aquí se dice lo que de verdad devuelve
const pipeline = t.pipeline as unknown as (task: string, model: string, opts: object) => Promise<(input: unknown, opts: object) => Promise<{ text: string; data: ArrayLike<number> }>>

type Run<K extends ModelName> = (input: Inputs[K]) => Promise<Outputs[K]>

const loaders: { [K in ModelName]: () => Promise<Run<K>> } = {
  /** Dictado. Con tarjeta gráfica corre el modelo «small»; sin ella, el «base» en el procesador, mucho más lento y algo peor. */
  async whisper() {
    const load = (model: string, opts: object) => pipeline('automatic-speech-recognition', model, { ...opts, progress_callback })
    const gpu = await (navigator as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu?.requestAdapter().catch(() => null)
    let device: 'gpu' | 'cpu' = 'cpu'
    let asr: Awaited<ReturnType<typeof load>> | undefined
    if (gpu) {
      try {
        asr = await load('onnx-community/whisper-small', { device: 'webgpu', dtype: { encoder_model: 'fp32', decoder_model_merged: 'q4' } })
        device = 'gpu'
      } catch {
        files.clear() // sin GPU utilizable: se sigue con el procesador
      }
    }
    const hear = asr ?? (await load('Xenova/whisper-base', { dtype: 'q8' }))
    return async (audio) => ({ device, text: audio ? (await hear(audio, { language: 'spanish', task: 'transcribe' })).text.trim() : '' })
  },
  /** Cada frase, a un vector de significado (unos 120 MB, se baja una vez). */
  async intents() {
    const extract = await pipeline('feature-extraction', 'Xenova/paraphrase-multilingual-MiniLM-L12-v2', { dtype: 'q8', progress_callback })
    return async (phrases) => {
      const out: number[][] = []
      for (const p of phrases) out.push(Array.from((await extract(p, { pooling: 'mean', normalize: true })).data))
      return out
    }
  },
  /** Qué parte de la foto es el coche (44 MB cuantizado; licencia de Bria: uso no comercial). Devuelve una máscara de 0 a 255. */
  async cutout() {
    const name = 'briaai/RMBG-1.4'
    const model = (await t.AutoModel.from_pretrained(name, { config: { model_type: 'custom' } as never, dtype: 'q8' })) as unknown as (i: object) => Promise<{ output: t.Tensor[] }>
    const processor = await t.AutoProcessor.from_pretrained(name, {
      config: {
        do_normalize: true, do_pad: false, do_rescale: true, do_resize: true,
        image_mean: [0.5, 0.5, 0.5], feature_extractor_type: 'ImageFeatureExtractor', image_std: [1, 1, 1],
        resample: 2, rescale_factor: 0.00392156862745098, size: { width: 1024, height: 1024 },
      } as never,
    })
    return async (photo) => {
      const image = await t.RawImage.fromBlob(photo)
      const { pixel_values } = await processor(image)
      const { output } = await model({ input: pixel_values })
      return new Uint8Array((await t.RawImage.fromTensor(output[0].mul(255).to('uint8')).resize(image.width, image.height)).data)
    }
  },
}

let model: Promise<(input: unknown) => Promise<unknown>> | undefined
addEventListener('message', async ({ data }: MessageEvent<{ id: number; name: ModelName; input: unknown }>) => {
  try {
    model ??= loaders[data.name]() as Promise<(input: unknown) => Promise<unknown>>
    postMessage({ id: data.id, value: await (await model)(data.input) })
  } catch (e) {
    postMessage({ id: data.id, error: e instanceof Error ? e.message : String(e) })
  }
})
