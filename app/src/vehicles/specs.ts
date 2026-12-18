import type { RealCarSpecs } from '../ai/groq'
import { inferClass } from '../domain/classify'
import type { Vehicle } from '../domain/types'

/** Todo lo externo entra por aquí (Wikipedia, IA, guardado), así la lógica se prueba sin red. */
export interface SpecsDeps {
  findText: (query: string) => Promise<{ title: string; text: string } | undefined>
  describe: (v: Vehicle, text: string) => Promise<RealCarSpecs>
  save: (input: Omit<Vehicle, 'updatedAt'>) => Promise<unknown>
}

export type SpecsResult = { fields: string[]; reason?: 'virtual' | 'complete' | 'no-text' | 'no-data' | 'ai' }

const FIELD_LABEL = { powerHp: 'potencia', category: 'categoría', subcategory: 'subcategoría', country: 'país', year: 'año', version: 'versión', notes: 'ficha técnica' } as const
type Field = keyof typeof FIELD_LABEL
const FIELDS = Object.keys(FIELD_LABEL) as Field[]

/**
 * Ajusta los datos de un coche REAL con lo que dice Wikipedia sobre su modelo y año, interpretado por la IA.
 * Por defecto solo rellena lo que falta; con `overwrite` también corrige lo que ya tenía. Nunca toca los vehículos virtuales,
 * y un coche con todo relleno no hace ninguna petición salvo que se pida corregir.
 */
export async function adjustVehicleData(v: Vehicle, deps: SpecsDeps, opts: { overwrite?: boolean } = {}): Promise<SpecsResult> {
  const missing = (k: Field) => v[k] === undefined || v[k] === ''
  if (!opts.overwrite && !FIELDS.some(missing)) return { fields: [], reason: 'complete' }

  const found = await deps.findText([v.make, v.model, v.year].filter(Boolean).join(' '))
  // la clase que dice el propio nombre («i20 N Rally2») es fiable: manda sobre lo que conteste la IA, y vale aunque la IA falle
  const named = inferClass(v.make, v.model, v.version)
  let specs: RealCarSpecs
  try {
    specs = await deps.describe(v, found?.text ?? '')
  } catch {
    if (!named) return { fields: [], reason: 'ai' }
    specs = {}
  }
  if (named) specs = { ...specs, ...named }

  const patch: Partial<Pick<Vehicle, Field>> = {}
  for (const k of FIELDS) {
    const value = specs[k]
    if (value !== undefined && value !== v[k] && (missing(k) || (opts.overwrite && k !== 'notes'))) Object.assign(patch, { [k]: value })
  }
  const fields = (Object.keys(patch) as Field[]).map((k) => FIELD_LABEL[k])
  if (fields.length === 0) return { fields: [], reason: 'no-data' }

  const { updatedAt: _updatedAt, ...rest } = v
  await deps.save({ ...rest, ...patch })
  return { fields }
}
