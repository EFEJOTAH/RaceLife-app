import type { Jobs } from './away.worker'

/** Hace una de las cuentas de away.worker.ts en su propio hilo, que se cierra al acabar. `hand` se entrega sin copiarlo. */
export async function away<K extends keyof Jobs>(name: K, args: Parameters<Jobs[K]>, hand: Transferable[] = []): Promise<ReturnType<Jobs[K]>> {
  const worker = new Worker(new URL('./away.worker.ts', import.meta.url), { type: 'module' })
  try {
    return await new Promise((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<{ value: ReturnType<Jobs[K]>; error?: string }>) => (data.error === undefined ? resolve(data.value) : reject(new Error(data.error)))
      worker.onerror = (e) => reject(new Error(e.message || 'No se pudo hacer el cálculo.'))
      worker.postMessage({ name, args }, hand)
    })
  } finally {
    worker.terminate()
  }
}
