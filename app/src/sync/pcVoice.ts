import { readText } from '../lib/store'

export const CODE_KEY = 'petrolapp-sync-code'
const WAIT_MS = 8000
const AWAY_MS = 60_000
let awayUntil = 0

/** iPhone: la voz del ingeniero la hace el PC y suena aquí. Sin emparejar, o con el PC apagado, nada: habla la voz del móvil. */
export function pcVoice(): ((text: string, voice: number) => Promise<Uint8Array | null>) | undefined {
  const code = readText(CODE_KEY)
  if (!code || Date.now() < awayUntil) return undefined
  return async (text, voice) => {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), WAIT_MS)
    try {
      const res = await fetch('/say', { method: 'POST', headers: { 'x-petrol-code': code }, body: JSON.stringify({ text, voice }), signal: stop.signal })
      if (!res.ok) throw new Error(String(res.status))
      return new Uint8Array(await res.arrayBuffer())
    } catch {
      awayUntil = Date.now() + AWAY_MS // para no esperar al PC en cada frase
      return null
    } finally {
      clearTimeout(timer)
    }
  }
}
