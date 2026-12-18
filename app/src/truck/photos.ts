// Fotos reales (Wikimedia Commons, licencia libre) del camión que conduces y del tipo de remolque que llevas.
import { useEffect, useState } from 'preact/hooks'
import { commonsSearchUrl, pickCommonsImage, type CommonsImage } from '../lib/commons'
import type { TrailerKind } from './look'

const TRAILER_QUERY: Record<TrailerKind, string> = {
  lona: 'curtainsider semi-trailer truck filetype:bitmap',
  frigo: 'refrigerated semi-trailer truck filetype:bitmap',
  cisterna: 'tanker semi-trailer truck filetype:bitmap',
  plataforma: 'flatbed semi-trailer truck filetype:bitmap',
  contenedor: 'container semi-trailer truck filetype:bitmap',
  madera: 'logging truck trailer filetype:bitmap',
  volquete: 'tipper semi-trailer truck filetype:bitmap',
  coches: 'car transporter truck filetype:bitmap',
  gondola: 'lowboy semi-trailer truck filetype:bitmap',
}
export const trailerQuery = (kind: TrailerKind) => TRAILER_QUERY[kind]

const found = new Map<string, Promise<CommonsImage | undefined>>()

async function search(queries: string[]): Promise<CommonsImage | undefined> {
  for (const q of queries) {
    const res = await fetch(commonsSearchUrl(q))
    if (!res.ok) throw new Error(`Commons ${res.status}`)
    const image = pickCommonsImage(await res.json())
    if (image) return image
  }
  return undefined
}

/** De lo concreto a lo general: «Scania S 730 truck» no suele tener fotos, «Scania truck» sí. */
export function truckQueries(truck: string): string[] {
  const words = truck.trim().split(/\s+/).filter(Boolean)
  return words.length ? [...new Set([words.join(' '), words.slice(0, 2).join(' '), words[0]])].map((q) => `${q} truck`) : []
}

export function usePhoto(queries: string[]): CommonsImage | undefined {
  const key = queries.join('|')
  const [shown, setShown] = useState<{ key: string; image?: CommonsImage }>({ key })
  useEffect(() => {
    if (!key) return
    let alive = true
    let job = found.get(key)
    if (!job) {
      job = search(key.split('|')).catch(() => {
        found.delete(key) // sin conexión: se vuelve a intentar la próxima vez
        return undefined
      })
      found.set(key, job)
    }
    void job.then((image) => { if (alive) setShown({ key, image }) })
    return () => { alive = false }
  }, [key])
  return shown.key === key ? shown.image : undefined
}
