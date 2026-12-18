export const MAX_ZOOM = 3
export type Adjust = { zoom: number; dx: number; dy: number }
export const NO_ADJUST: Adjust = { zoom: 1, dx: 0, dy: 0 }

/**
 * Qué parte de la imagen se ve en un marco cuadrado de `frame` px: la imagen cubre el marco (como `object-fit: cover`),
 * se amplía por `zoom` y se desplaza (`dx`, `dy` en px del marco) sin dejar nunca bordes vacíos.
 * Devuelve el desplazamiento ya limitado, la escala con que se dibuja y el cuadrado de la imagen original que se ve.
 */
export function cropGeometry(iw: number, ih: number, frame: number, adjust: Adjust) {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, Number.isFinite(adjust.zoom) ? adjust.zoom : 1))
  const scale = Math.max(frame / iw, frame / ih) * zoom
  const maxX = Math.max(0, (iw * scale - frame) / 2)
  const maxY = Math.max(0, (ih * scale - frame) / 2)
  const dx = Math.min(maxX, Math.max(-maxX, Number.isFinite(adjust.dx) ? adjust.dx : 0))
  const dy = Math.min(maxY, Math.max(-maxY, Number.isFinite(adjust.dy) ? adjust.dy : 0))
  const size = frame / scale
  return { zoom, dx, dy, scale, size, sx: iw / 2 - size / 2 - dx / scale, sy: ih / 2 - size / 2 - dy / scale }
}

/** Recorta lo que se ve en el marco y lo guarda como JPEG cuadrado de `out` px (la foto de perfil se ve pequeña: 512 de sobra). */
export async function cropSquare(source: Blob, frame: number, adjust: Adjust, out = 512): Promise<{ bytes: ArrayBuffer; mime: 'image/jpeg' }> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(source)
  } catch {
    throw new Error('No se pudo leer la imagen. Prueba con una foto JPG o PNG.')
  }
  const g = cropGeometry(bitmap.width, bitmap.height, frame, adjust)
  const canvas = document.createElement('canvas')
  canvas.width = out
  canvas.height = out
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No se pudo procesar la imagen.')
  ctx.fillStyle = '#fff' // las transparencias de un PNG no se vuelven negras en JPEG
  ctx.fillRect(0, 0, out, out)
  ctx.drawImage(bitmap, g.sx, g.sy, g.size, g.size, 0, 0, out, out)
  bitmap.close()
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.88))
  if (!blob) throw new Error('No se pudo procesar la imagen.')
  return { bytes: await blob.arrayBuffer(), mime: 'image/jpeg' }
}
