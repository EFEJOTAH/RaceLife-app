/** Lo que se le da a cada modelo y lo que devuelve. A la voz, sin audio, solo se le pide que esté lista. */
export type Inputs = { whisper: Float32Array | null; intents: string[]; cutout: Blob }
export type Outputs = { whisper: { text: string; device: 'gpu' | 'cpu' }; intents: number[][]; cutout: Uint8Array }
export type ModelName = keyof Inputs

export type Model<K extends ModelName> = { run(input: Inputs[K]): Promise<Outputs[K]>; /** Cierra el modelo y devuelve su memoria. */ stop(): void }

/** Abre un modelo en su propio hilo (models.worker.ts). Se descarga la primera vez y el navegador lo guarda: después funciona sin conexión. */
export function openModel<K extends ModelName>(name: K, onPercent: (percent: number) => void = () => undefined): Model<K> {
  const worker = new Worker(new URL('./models.worker.ts', import.meta.url), { type: 'module' })
  const waiting = new Map<number, { resolve(v: Outputs[K]): void; reject(e: Error): void }>()
  let last = 0
  const failAll = (text: string) => {
    for (const w of waiting.values()) w.reject(new Error(text))
    waiting.clear()
  }
  worker.onmessage = ({ data }: MessageEvent<{ percent: number } | { id: number; value: Outputs[K]; error?: string }>) => {
    if ('percent' in data) return onPercent(data.percent)
    const w = waiting.get(data.id)
    waiting.delete(data.id)
    if (data.error === undefined) w?.resolve(data.value)
    else w?.reject(new Error(data.error))
  }
  worker.onerror = (e) => failAll(e.message || 'El modelo no se pudo abrir.')
  return {
    run: (input) =>
      new Promise((resolve, reject) => {
        waiting.set(++last, { resolve, reject })
        worker.postMessage({ id: last, name, input })
      }),
    stop() {
      worker.terminate()
      failAll('El modelo se ha cerrado.')
    },
  }
}
