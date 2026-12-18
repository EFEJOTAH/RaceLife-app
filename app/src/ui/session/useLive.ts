import { liveQuery } from 'dexie'
import { useEffect, useState } from 'preact/hooks'

/** Resultado de una consulta de Dexie que se actualiza sola; `undefined` mientras carga. */
export function useLive<T>(query: () => Promise<T>): T | undefined {
  const [value, setValue] = useState<T>()
  useEffect(() => {
    const sub = liveQuery(query).subscribe({ next: setValue, error: (e) => console.error(e) })
    return () => sub.unsubscribe()
  }, [])
  return value
}
