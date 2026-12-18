const MAX_SIDE = 1280

/** Escala para que el lado largo no pase de `max`. Nunca amplía. */
export function fitWithin(w: number, h: number, max = MAX_SIDE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(w, h))
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
  }
}

/** Reduce la foto a ≤1280 px y la guarda como JPEG (calidad 0.85). */
export async function resizePhoto(file: File, maxSide = MAX_SIDE): Promise<{ bytes: ArrayBuffer; mime: 'image/jpeg' }> {
  if (!file.type.startsWith('image/')) throw new Error('El archivo no es una imagen')
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('No se pudo leer la imagen. Prueba con una foto JPG o PNG.')
  }
  const { width, height } = fitWithin(bitmap.width, bitmap.height, maxSide)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No se pudo procesar la imagen.')
  ctx.fillStyle = '#fff' // las transparencias de un PNG no se vuelven negras en JPEG
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.85))
  if (!blob) throw new Error('No se pudo procesar la imagen.')
  return { bytes: await blob.arrayBuffer(), mime: 'image/jpeg' }
}

/** Convierte una imagen descargada a PNG (lado largo como mucho `maxSide`), para guardarla como foto del vehículo. */
export async function blobToPng(blob: Blob, maxSide = 480): Promise<{ bytes: ArrayBuffer; mime: 'image/png' }> {
  const bitmap = await createImageBitmap(blob)
  const { width, height } = fitWithin(bitmap.width, bitmap.height, maxSide)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No se pudo procesar la imagen.')
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const out = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'))
  if (!out) throw new Error('No se pudo convertir la imagen a PNG.')
  return { bytes: await out.arrayBuffer(), mime: 'image/png' }
}
