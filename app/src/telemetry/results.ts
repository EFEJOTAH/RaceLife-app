// Guarda solo la qualy y la carrera según llegan: así no depende de cazar el momento exacto del final.
import { listResults, saveResult } from '../db/repo'
import { follow, worthKeeping, type Result } from '../domain/results'
import { liveState } from './live'

let current: Result | undefined
let savedAt = 0
let loading: Promise<void> | undefined
let loaded = false

export function recordResults(): void {
  // hasta leer lo ya guardado no se anota nada: si no, al reabrir la app en mitad de una carrera se duplicaba
  loading ??= listResults()
    .then((all) => { current = all.sort((a, b) => b.updatedAt - a.updatedAt)[0] })
    .catch(console.error)
    .then(() => { loaded = true })
  if (!loaded) return
  const live = liveState()
  const next = live && follow(current, live, Date.now())
  if (!next) return
  const closing = next.done && !current?.done
  const last = current
  current = next
  if (!worthKeeping(next)) return
  // al cambiar de sesión, la anterior se guarda como quedó
  if (last && last.id !== next.id && worthKeeping(last)) void saveResult(last).catch(console.error)
  if (!closing && next.id === last?.id && next.updatedAt - savedAt < 5000) return
  savedAt = next.updatedAt
  void saveResult(next).catch(console.error)
}
