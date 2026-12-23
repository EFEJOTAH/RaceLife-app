/** Un valor al que las pantallas se suscriben: `get` lo lee, `set` cambia una parte y avisa. */
export function createStore<T extends object>(initial: T) {
  let value = initial
  const listeners = new Set<() => void>()
  return {
    get: (): T => value,
    set(patch: Partial<T>): void {
      value = { ...value, ...patch }
      listeners.forEach((l) => l())
    },
    /** Devuelve cómo dejar de escuchar. */
    on(cb: () => void): () => void {
      listeners.add(cb)
      return () => void listeners.delete(cb)
    },
  }
}

/** El texto guardado en este equipo con esa clave, si lo hay y se puede leer. */
export function readText(key: string): string | undefined {
  try {
    return localStorage.getItem(key) ?? undefined
  } catch {
    return undefined
  }
}
/** Guarda el texto; vacío lo quita. Sin almacenamiento (o lleno) no pasa nada: dura hasta cerrar la app. */
export function writeText(key: string, text: string): void {
  try {
    if (text) localStorage.setItem(key, text)
    else localStorage.removeItem(key)
  } catch {
    // ver arriba
  }
}
/** Lo guardado en este equipo con esa clave, si se puede leer. */
export function readLocal(key: string): unknown {
  try {
    return JSON.parse(readText(key) ?? 'null')
  } catch {
    return undefined
  }
}
export const writeLocal = (key: string, value: unknown): void => writeText(key, JSON.stringify(value))

/** Una lista de cosas por nombre (circuito y coche, frase…); cualquier otra cosa guardada ahí cuenta como vacía. */
export function readRecord<T>(key: string): Record<string, T> {
  const v = readLocal(key)
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, T>) : {}
}
/** Apunta `value` como lo último usado y tira lo que hace más que no usas a partir de `max`. */
export function putRecord<T>(key: string, name: string, value: T, max: number): void {
  const { [name]: _, ...rest } = readRecord<T>(key)
  writeLocal(key, Object.fromEntries([...Object.entries(rest), [name, value]].slice(-max)))
}

/** Borra todo lo guardado aquí menos esas claves. */
export function clearLocal(keep: string[]): void {
  try {
    for (const k of Object.keys(localStorage)) if (!keep.includes(k)) localStorage.removeItem(k)
  } catch {
    // sin almacenamiento no hay nada que borrar
  }
}
