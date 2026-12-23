import { useState } from 'preact/hooks'
import { describeRealCar, describeVehicle } from '../../ai/cars'
import { getGroqKey } from '../../ai/key'
import { saveVehicle, type VehicleInput } from '../../db/repo'
import type { Vehicle } from '../../domain/types'
import { vehicleName } from '../../domain/vehicleName'
import { findCarImage } from '../../lib/commons'
import { cutoutToPng } from '../../lib/cutout'
import { blobToPng } from '../../lib/image'
import { findCarText } from '../../lib/wiki'
import { enrichVehicle, type EnrichDeps } from '../../vehicles/enrich'
import { adjustVehicleData, type SpecsDeps } from '../../vehicles/specs'

export interface Note { ok: boolean; text: string }
export const failed = (e: unknown, fallback: string): Note => ({ ok: false, text: e instanceof Error ? e.message : fallback })

/** Entre coche y coche, sin prisas con Wikimedia. */
const pause = () => new Promise((done) => setTimeout(done, 1100))

/** Completar los coches con fotos, banderas y datos de internet: una tarea cada vez, con su progreso y su aviso final. */
export function useCarFiller() {
  const [progress, setProgress] = useState<string>()
  const [note, setNote] = useState<Note>()
  const [needKey, setNeedKey] = useState(false)

  /** Pasa por los coches de uno en uno; `each` dice si ha preguntado a internet, para no ir seguido. */
  async function run(verb: string, todo: Vehicle[], each: (v: Vehicle) => Promise<boolean>, summary: () => string, fallback: string) {
    try {
      for (const [i, v] of todo.entries()) {
        setProgress(`${verb} ${i + 1} de ${todo.length}: ${vehicleName(v)}…`)
        if ((await each(v)) && i < todo.length - 1) await pause()
      }
      setNote({ ok: true, text: summary() })
    } catch (e) {
      setNote(failed(e, fallback))
    } finally {
      setProgress(undefined)
    }
  }

  /** Banderas y fotos libres de Wikimedia (con la IA de Groq para afinar la búsqueda, si hay clave). */
  async function addPhotos(vehicles: Vehicle[], { cut, redo }: { cut: boolean; redo: boolean }) {
    if (progress) return
    setNote(undefined)
    const key = await getGroqKey()
    const deps: EnrichDeps = {
      describe: key && ((v) => describeVehicle({ make: v.make, model: v.model, year: v.year, version: v.version }, key.key, key.model)),
      findImage: findCarImage,
      // sin fondo si se pide; si el modelo no se puede usar (p. ej. sin conexión la primera vez), PNG normal
      toPng: (b) => (cut ? cutoutToPng(b).catch(() => blobToPng(b)) : blobToPng(b)),
      save: (input, photo) => saveVehicle(input as unknown as VehicleInput, photo),
    }
    const again = (v: Vehicle) => redo && !!v.photoCredit
    const todo = vehicles.filter((v) => !v.photoId || !v.country || again(v))
    let photos = 0, countries = 0
    await run('Completando', todo, async (v) => {
      const r = await enrichVehicle(v, deps, { redo })
      if (r.photo) photos++
      if (r.country) countries++
      return !v.photoId || again(v)
    }, () => (todo.length ? `Listo: ${photos} fotos y ${countries} países añadidos.` : 'Todos tus vehículos ya tienen foto y país.'), 'No se pudo completar.')
  }

  /** Potencia, categoría y país de los coches reales, con el texto de Wikipedia de su modelo y año interpretado por la IA. */
  async function fillData(vehicles: Vehicle[], overwrite: boolean) {
    if (progress) return
    setNote(undefined)
    const key = await getGroqKey()
    if (!key) return setNeedKey(true) // sin clave no hay IA: se pide aquí mismo
    const deps: SpecsDeps = {
      findText: findCarText,
      describe: (v, text) => describeRealCar({ make: v.make, model: v.model, year: v.year, version: v.version, simulators: v.simulators }, text, key.key, key.model),
      save: (input) => saveVehicle(input as unknown as VehicleInput),
    }
    let changed = 0, noText = 0, noAnswer = 0
    await run('Ajustando', vehicles, async (v) => {
      const r = await adjustVehicleData(v, deps, { overwrite })
      if (r.fields.length) changed++
      if (r.reason === 'no-text') noText++
      if (r.reason === 'ai') noAnswer++
      return r.reason !== 'complete'
    }, () => [`Listo: ${changed} coches ajustados`, noText && `${noText} sin información en Wikipedia`, noAnswer && `${noAnswer} con la IA sin respuesta (revisa tu clave o el límite)`].filter(Boolean).join(', ') + '.', 'No se pudo ajustar.')
  }

  return { progress, note, setNote, needKey, setNeedKey, addPhotos, fillData }
}
