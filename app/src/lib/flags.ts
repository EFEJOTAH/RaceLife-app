import { db } from '../db/db'
import { normalizeCountry } from '../domain/countries'

export interface FlagImage {
  mime: string
  bytes: ArrayBuffer
}

export const flagUrl = (code: string): string => `https://flagcdn.com/w80/${code.toLowerCase()}.png`

/**
 * Bandera PNG de un país. La primera vez se descarga de flagcdn.com y se guarda en el dispositivo (tabla `meta`);
 * después se ve sin conexión. Si no hay red o el código no vale, devuelve undefined sin lanzar.
 */
export async function getFlag(code: string, deps: { fetch?: typeof fetch } = {}): Promise<FlagImage | undefined> {
  const c = normalizeCountry(code)
  if (!c) return undefined
  const key = `flag:${c}`
  const cached = (await db.meta.get(key))?.value as FlagImage | undefined
  if (cached) return cached
  try {
    const res = await (deps.fetch ?? fetch)(flagUrl(c))
    const mime = res.headers.get('content-type') ?? ''
    if (!res.ok || !mime.startsWith('image/')) return undefined
    const flag = { mime, bytes: await res.arrayBuffer() }
    await db.meta.put({ key, value: flag })
    return flag
  } catch {
    return undefined
  }
}
