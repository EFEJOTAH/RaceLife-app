const MAX_SIDE = 1280

/** Escala para que el lado largo no pase de `max`. Nunca amplía. */
export function fitWithin(w: number, h: number, max = MAX_SIDE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(w, h))
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
  }
}

/** Dibuja la imagen reducida y la codifica; `background` rellena las transparencias, que en JPEG saldrían negras. */
async function encode<M extends 'image/jpeg' | 'image/png'>(bitmap: ImageBitmap, maxSide: number, mime: M, background?: string): Promise<{ bytes: ArrayBuffer; mime: M }> {
  const canvas = document.createElement('canvas')
  Object.assign(canvas, fitWithin(bitmap.width, bitmap.height, maxSide))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No se pudo procesar la imagen.')
  if (background) {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, mime, 0.85))
  if (!blob) throw new Error('No se pudo procesar la imagen.')
  return { bytes: await blob.arrayBuffer(), mime }
}

/** Reduce la foto a ≤1280 px y la guarda como JPEG (calidad 0.85). */
export async function resizePhoto(file: File, maxSide = MAX_SIDE): Promise<{ bytes: ArrayBuffer; mime: 'image/jpeg' }> {
  if (!file.type.startsWith('image/')) throw new Error('El archivo no es una imagen')
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('No se pudo leer la imagen. Prueba con una foto JPG o PNG.')
  })
  return encode(bitmap, maxSide, 'image/jpeg', '#fff')
}

/** Convierte una imagen descargada a PNG (lado largo como mucho `maxSide`), para guardarla como foto del vehículo. */
export const blobToPng = async (blob: Blob, maxSide = 480): Promise<{ bytes: ArrayBuffer; mime: 'image/png' }> => encode(await createImageBitmap(blob), maxSide, 'image/png')
