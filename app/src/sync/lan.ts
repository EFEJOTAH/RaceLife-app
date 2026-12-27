import { exportBackup, importBackup } from '../backup/backup'
import { readText } from '../lib/store'
import { wall, type Wall } from '../telemetry/pitwall'
import { CODE_KEY } from './pcVoice'

export { CODE_KEY }

type Lan = {
  info(): Promise<{ url?: string; setupUrl?: string; secure: boolean; code: string }>
  onSync(cb: (m: { id: number; bytes: Uint8Array }) => void): () => void
  onLive?(cb: (m: { id: number }) => void): () => void
  reply(id: number, bytes?: Uint8Array): void
}
declare global {
  interface Window {
    petrolLan?: Lan
  }
}

/** App de Windows: cuando el iPhone sincroniza, combina su copia con los datos de aquí y le devuelve la copia del PC. */
export function startLanHost(): (() => void) | undefined {
  const lan = window.petrolLan
  // el iPhone pide la sesión en directo: se le manda lo mismo que se ve aquí
  const offLive = lan?.onLive?.(({ id }) => lan.reply(id, new TextEncoder().encode(JSON.stringify(wall()))))
  const offSync = lan?.onSync(async ({ id, bytes }) => {
    try {
      await importBackup(new Blob([bytes as BlobPart]), 'merge')
      lan.reply(id, new Uint8Array(await (await exportBackup()).arrayBuffer()))
    } catch {
      lan.reply(id)
    }
  })
  return offSync && (() => { offSync(); offLive?.() })
}

export type LiveAnswer = { wall?: Wall; /** 'code': falta o no vale el código; 'away': el PC no contesta */ problem?: 'code' | 'away' }
/** iPhone: la sesión que se está viendo en el PC, con el código con el que ya está emparejado. */
export async function liveFromPc(): Promise<LiveAnswer> {
  const code = readText(CODE_KEY)
  if (!code) return { problem: 'code' }
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 4000)
  try {
    const res = await fetch('/live', { headers: { 'x-petrol-code': code }, cache: 'no-store', signal: stop.signal })
    return res.status === 401 ? { problem: 'code' } : res.ok ? { wall: (await res.json()) as Wall } : { problem: 'away' }
  } catch {
    return { problem: 'away' }
  } finally {
    clearTimeout(timer)
  }
}

/** iPhone (la app abierta desde el PC): manda su copia al PC, recibe la del PC y la combina aquí. Las dos partes quedan igual. */
export async function syncWithPc(code: string): Promise<{ vehicles: number; activities: number; circuits: number }> {
  const body = await exportBackup()
  const res = await fetch('/sync', { method: 'POST', headers: { 'x-petrol-code': code.trim() }, body }).catch(() => {
    throw new Error(`No encuentro el PC en ${location.hostname}. Comprueba que RaceLife está abierta en el PC y que los dos estáis en la misma wifi.`)
  })
  if (res.status === 429) throw new Error('Demasiados intentos seguidos. Espera un minuto y prueba otra vez.')
  if (res.status === 401) throw new Error('El código no coincide con el del PC.')
  if (!res.ok) throw new Error('El PC no pudo combinar los datos. Comprueba que la app de Windows está abierta.')
  return importBackup(await res.blob(), 'merge')
}
