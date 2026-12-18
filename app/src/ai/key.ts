import { db } from '../db/db'
import { getMeta } from '../db/repo'

// La clave vive solo en la tabla `meta` de este dispositivo: la copia de seguridad no la exporta
// y «Sustituir todo» no toca `meta`.
const KEY = 'groqKey'
const MODEL = 'groqModel'

/** Limpia lo que suele traer una clave pegada: espacios, saltos de línea y comillas alrededor. */
export function cleanKey(raw: string): string {
  return raw.replace(/\s+/g, '').replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
}

export async function getGroqKey(): Promise<{ key: string; model: string } | undefined> {
  const [key, model] = await Promise.all([getMeta<string>(KEY), getMeta<string>(MODEL)])
  return key && model ? { key, model } : undefined
}

export async function setGroqKey(raw: string, model: string): Promise<void> {
  const key = cleanKey(raw)
  if (!key) throw new Error('La clave está vacía.')
  await db.meta.bulkPut([
    { key: KEY, value: key },
    { key: MODEL, value: model },
  ])
}

export async function clearGroqKey(): Promise<void> {
  await db.meta.bulkDelete([KEY, MODEL])
}
