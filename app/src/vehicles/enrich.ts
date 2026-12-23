import { countryForMake, normalizeCountry } from '../domain/countries'
import type { Vehicle } from '../domain/types'
import type { VehicleInfo } from '../ai/cars'

export interface PngImage {
  bytes: ArrayBuffer
  mime: string
}

/** Todo lo externo entra por aquí (IA, descarga, conversión, guardado), así la lógica se prueba sin red. */
export interface EnrichDeps {
  /** IA opcional: consulta de búsqueda y país. Si falla, se sigue sin ella. */
  describe?: (v: Vehicle) => Promise<VehicleInfo>
  findImage: (query: string) => Promise<{ blob: Blob; credit: string } | undefined>
  toPng: (blob: Blob) => Promise<PngImage>
  save: (input: Omit<Vehicle, 'updatedAt'>, photo?: PngImage) => Promise<unknown>
}

/**
 * Completa un vehículo: el país (por la marca, o por la IA si no se conoce) y, si no tiene foto, una foto libre de
 * Wikimedia convertida a PNG con su crédito. Solo guarda si hay algo nuevo. Un vehículo completo no hace ninguna petición.
 */
export async function enrichVehicle(
  v: Vehicle,
  deps: EnrichDeps,
  opts: { redo?: boolean } = {},
): Promise<{ photo: boolean; country: boolean }> {
  // con `redo` también se rehacen las fotos descargadas antes (las que tienen crédito); las que subiste tú no se tocan
  const needPhoto = !v.photoId || (!!opts.redo && !!v.photoCredit)
  let country = normalizeCountry(v.country) ?? countryForMake(v.make)
  if (!needPhoto && v.country) return { photo: false, country: false }

  let info: VehicleInfo | undefined
  if (deps.describe && (needPhoto || !country)) {
    try {
      info = await deps.describe(v)
    } catch {
      info = undefined
    }
  }
  country ??= normalizeCountry(info?.country)

  const plain = `${v.make} ${v.model}`
  let image: { blob: Blob; credit: string } | undefined
  let png: PngImage | undefined
  if (needPhoto) {
    for (const q of [...new Set([info?.query, plain].filter((x): x is string => !!x))]) {
      image = await deps.findImage(q)
      if (image) break
    }
    if (image) {
      try {
        png = await deps.toPng(image.blob)
      } catch {
        png = undefined
      }
    }
  }

  const gotCountry = !!country && country !== v.country
  if (!png && !gotCountry) return { photo: false, country: false }

  const { updatedAt: _updatedAt, ...rest } = v
  await deps.save({ ...rest, ...(country ? { country } : {}), ...(png && image ? { photoCredit: image.credit } : {}) }, png)
  return { photo: !!png, country: gotCountry }
}
