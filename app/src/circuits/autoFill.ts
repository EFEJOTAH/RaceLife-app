import { describeCircuit } from '../ai/places'
import { getGroqKey } from '../ai/key'
import { saveCircuit, setCircuitImage } from '../db/repo'
import { countryCodeFromName, countryName } from '../domain/countries'
import type { Circuit } from '../domain/types'
import { resizePhoto } from '../lib/image'
import { gameStageImages } from './gameImages'
import { downloadCandidate, findCandidates, photoQueries, placeWords, rankCandidates, type PhotoCandidate } from './photoSearch'

export interface DataResult {
  /** Lo que se ha rellenado, en palabras («país y bandera», «longitud»…). */
  fields: string[]
  /** Por qué no se rellenó nada: sin clave de Groq, o la IA no sabía nada más. */
  reason?: 'no-key' | 'no-data'
}

/**
 * Rellena lo que falta de un circuito: la bandera (del país que ya tiene o, si no, el que dice la IA), el país, la longitud y una descripción.
 * Nunca pisa lo que ya hay: lo que tú escribiste o midió la telemetría se queda como está.
 */
export async function fillCircuitData(c: Circuit): Promise<DataResult> {
  const patch: Partial<Circuit> = {}
  const fields: string[] = []
  const known = c.countryCode ?? countryCodeFromName(c.country)
  if (known && !c.countryCode) {
    patch.countryCode = known
    fields.push('bandera')
  }
  const missing = !known || (!c.lengthKm && c.kind !== 'stage') || !c.notes
  let reason: DataResult['reason']
  if (missing) {
    const ai = await getGroqKey()
    if (!ai) reason = 'no-key'
    else {
      const info = await describeCircuit({ name: c.name, sim: c.sim, country: c.country }, ai.key, ai.model)
      if (!known && info.countryCode) {
        patch.countryCode = info.countryCode
        if (!c.country) patch.country = countryName(info.countryCode)
        fields.splice(0, fields.length, 'país y bandera', ...fields.filter((f) => f !== 'bandera'))
      }
      // la longitud de un tramo la mide la telemetría: la app la usa para decidir si un tramo se terminó, y un dato inventado por la IA lo estropearía
      if (info.lengthKm && !c.lengthKm && c.kind !== 'stage') {
        patch.lengthKm = info.lengthKm
        fields.push('longitud')
      }
      if (info.notes && !c.notes) {
        patch.notes = info.notes
        fields.push('descripción')
      }
    }
  }
  if (fields.length === 0) return { fields, reason: reason ?? 'no-data' }
  await saveCircuit({ ...c, ...patch })
  return { fields }
}

/** Una imagen que sirve: se lee, no es diminuta y no es un icono. */
async function usable(file: File): Promise<boolean> {
  try {
    const bmp = await createImageBitmap(file)
    const ok = bmp.width >= 400 && bmp.height >= 250
    bmp.close()
    return ok
  } catch {
    return false
  }
}

/**
 * Busca fotos del circuito en internet y le pone la primera que se pueda descargar, a partir de la candidata `from`.
 * Solo cuentan las que hablan del propio tramo o circuito (rally, pista, carrera…), no las del lugar a secas.
 * Devuelve la lista y la que se puso, para poder pedir «otra foto» con la siguiente; undefined si no se encontró ninguna.
 */
export async function putCircuitPhoto(c: Circuit, from = 0, cached?: PhotoCandidate[]): Promise<{ list: PhotoCandidate[]; index: number } | undefined> {
  let list = cached
  if (!list) {
    const queries = await photoQueries(c, await getGroqKey())
    // solo valen fotos de carreras que nombren el lugar (el del circuito o el que sugirió la IA), nunca de YouTube ni de videojuegos
    const web = rankCandidates(await findCandidates(queries), placeWords([c.name, ...queries]))
    // primero la imagen oficial del tramo sacada de los archivos del propio juego (si la hay); después, fotos de internet
    const game: PhotoCandidate[] = gameStageImages(c).map((g) => ({ url: `stages/acr/${g.file}`, title: g.title, source: 'game' }))
    list = [...game, ...web]
  }
  for (let i = from; i < Math.min(list.length, from + 10); i++) {
    try {
      const file = await downloadCandidate(list[i])
      if (!(await usable(file))) continue
      await setCircuitImage(c.id, await resizePhoto(file, 1600))
      return { list, index: i }
    } catch {
      /* esa no se pudo: se prueba con la siguiente */
    }
  }
  return undefined
}
