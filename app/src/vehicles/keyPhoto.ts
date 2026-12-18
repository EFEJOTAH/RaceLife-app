import { downloadCandidate, findCandidates, type PhotoCandidate } from '../circuits/photoSearch'
import { setVehicleKey } from '../db/repo'
import type { Vehicle } from '../domain/types'
import { cutoutToPng } from '../lib/cutout'

type Car = Pick<Vehicle, 'make' | 'model' | 'year'>

const FOLD = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
// lo que distingue a un coche de carreras: no tiene llave propia, vale la del modelo de calle
const RACE = /^(rally\d?|r[1-5]|gt[1-4]|gte|gtd|gt3\.?r|cup|wrc|tcr|evo\d?|lm\w*|gr\.?[ab4n]?|group|grupo|r)$/i
const KEY = /\b(key|keys|fob|keyfob|llave|llaves|mando|remote|schlussel|cle|clef|chiave|chave)\b/
const NOT_A_KEY = /(cover|case|funda|silicon|battery|pila|bateria|keychain|key ?ring|key ?chain|llavero|porte.?cle|toy|diecast|1[:/]\d\d|lego|cobi|programm|programaci|how to|como |sticker|pouch|holder|cabinet)/
const COPY = /(shell|blank|aftermarket|replacement|carcasa|compatible|uncut|blade)/

export function baseModel(model: string): string {
  const words = model.trim().split(/\s+/)
  const kept = words.filter((w, i) => i === 0 || !RACE.test(w))
  return kept.join(' ')
}

export function keyQueries(car: Car): string[] {
  const name = `${car.make} ${baseModel(car.model)}`
  return [`${name} ${car.year ?? ''} llave original`.replace(/\s+/g, ' '), `${name} car key fob`]
}

/** Solo fotos cuyo título habla de una llave de esa marca (ni fundas, ni maquetas, ni fotos del coche), las mejores primero. */
export function rankKeys(list: PhotoCandidate[], car: Car): PhotoCandidate[] {
  const make = FOLD(car.make).split(/[^a-z0-9]+/)[0]
  const model = FOLD(baseModel(car.model)).split(/\s+/)[0]
  return list
    .map((c, i) => {
      const title = FOLD(c.title ?? '')
      if (!KEY.test(title) || NOT_A_KEY.test(title) || !title.includes(make)) return { c, i, score: 0 }
      let score = 3
      if (model && title.includes(model)) score += 2
      if (car.year && title.includes(String(car.year))) score += 1
      if (/\b(original|oem|genuine|originale)\b/.test(title)) score += 1
      if (COPY.test(title)) score -= 1
      return { c, i, score }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((x) => x.c)
}

export async function findKeys(car: Car): Promise<PhotoCandidate[]> {
  return rankKeys(await findCandidates(keyQueries(car)), car)
}

/** Descarga la foto, le quita el fondo, la pone derecha y la cuelga del llavero de ese coche. */
export async function hangKey(vehicleId: string, source: PhotoCandidate | Blob): Promise<void> {
  const blob = source instanceof Blob ? source : await downloadCandidate(source)
  await setVehicleKey(vehicleId, await cutoutToPng(blob, { upright: true }))
}
