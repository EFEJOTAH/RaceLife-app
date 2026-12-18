import { fitWithin } from './image'

const MODEL = 'briaai/RMBG-1.4' // 44 MB cuantizado; licencia de Bria: uso no comercial
const WORK_SIDE = 800 // lado largo con el que se trabaja: más rápido y de sobra para una miniatura
const FRAME_W = 640 // lienzo final 2:1, como las fichas de coches de Gran Turismo
const FRAME_H = 320

/** La máscara pasa a ser el canal alfa de los píxeles RGBA (4 bytes por píxel). No toca el color. */
export function applyAlpha(rgba: Uint8ClampedArray, mask: ArrayLike<number>): void {
  const n = Math.min(mask.length, Math.floor(rgba.length / 4))
  for (let i = 0; i < n; i++) rgba[i * 4 + 3] = mask[i]
}

/** Valores 0–1 de un modelo a bytes 0–255; lo que se sale se recorta y lo que no es número queda transparente. */
export function maskToUint8(values: ArrayLike<number>): Uint8ClampedArray {
  const out = new Uint8ClampedArray(values.length)
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    out[i] = Number.isFinite(v) ? Math.round(Math.min(1, Math.max(0, v)) * 255) : 0
  }
  return out
}

type Loaded = {
  model: (input: unknown) => Promise<{ output: Array<{ mul: (n: number) => { to: (t: string) => unknown } }> }>
  processor: (image: unknown) => Promise<{ pixel_values: unknown }>
  RawImage: { fromBlob: (b: Blob) => Promise<{ width: number; height: number }>; fromTensor: (t: unknown) => { resize: (w: number, h: number) => Promise<{ data: Uint8Array }> } }
}
let loaded: Promise<Loaded> | undefined

/** El modelo se descarga la primera vez (44 MB) y el navegador lo guarda; las siguientes veces funciona sin conexión. */
function load(): Promise<Loaded> {
  loaded ??= (async () => {
    const t = await import('@huggingface/transformers')
    t.env.allowLocalModels = false
    const model = await t.AutoModel.from_pretrained(MODEL, { config: { model_type: 'custom' } as never, dtype: 'q8' })
    const processor = await t.AutoProcessor.from_pretrained(MODEL, {
      config: {
        do_normalize: true, do_pad: false, do_rescale: true, do_resize: true,
        image_mean: [0.5, 0.5, 0.5], feature_extractor_type: 'ImageFeatureExtractor', image_std: [1, 1, 1],
        resample: 2, rescale_factor: 0.00392156862745098, size: { width: 1024, height: 1024 },
      } as never,
    })
    return { model, processor, RawImage: t.RawImage } as unknown as Loaded
  })().catch((e) => {
    loaded = undefined // si falla la descarga, la próxima vez se reintenta
    throw e
  })
  return loaded
}

/**
 * Dónde cae el coche en el lienzo: centrado, con margen, apoyado en una línea de suelo (86 % de la altura), sin deformarlo,
 * y la elipse de la sombra que lleva debajo.
 */
export function frameLayout(w: number, h: number, cw: number, ch: number) {
  const scale = w > 0 && h > 0 ? Math.min((cw * 0.92) / w, (ch * 0.74) / h) : 0
  const dw = w * scale
  const dh = h * scale
  const ground = ch * 0.86
  return {
    x: (cw - dw) / 2,
    y: ground - dh,
    w: dw,
    h: dh,
    shadow: { cx: cw / 2, cy: ground, rx: dw * 0.45, ry: ch * 0.05 },
  }
}

/** Caja que contiene los píxeles no transparentes (alfa > umbral), o undefined si no hay ninguno. */
export function alphaBounds(rgba: Uint8ClampedArray, w: number, h: number, threshold = 16): { x: number; y: number; w: number; h: number } | undefined {
  let minX = w, minY = h, maxX = -1, maxY = -1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (rgba[(y * w + x) * 4 + 3] > threshold) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  return maxX < 0 ? undefined : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 }
}

/** Cuánto girar (radianes) para que el eje largo de lo opaco quede vertical; 0 si es casi redondo. */
export function uprightAngle(rgba: Uint8ClampedArray, w: number, h: number): number {
  let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (rgba[(y * w + x) * 4 + 3] <= 128) continue
      n++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y
    }
  }
  if (!n) return 0
  const mx = sx / n, my = sy / n
  const a = sxx / n - mx * mx, b = syy / n - my * my, c = sxy / n - mx * my
  const spread = Math.hypot(a - b, 2 * c)
  if (a + b + spread < (a + b - spread) * 1.3) return 0
  const turn = Math.PI / 2 - Math.atan2(2 * c, a - b) / 2
  return turn > Math.PI / 2 ? turn - Math.PI : turn
}

/**
 * Quita el fondo de una foto con un modelo que se ejecuta en el propio navegador y devuelve un PNG con transparencia,
 * recortado al coche. Lanza un Error en español si no se puede (sin conexión la primera vez, imagen ilegible…).
 */
export async function cutoutToPng(blob: Blob, opts: { upright?: boolean } = {}): Promise<{ bytes: ArrayBuffer; mime: 'image/png' }> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(blob)
  } catch {
    throw new Error('No se pudo leer la imagen.')
  }
  const { width, height } = fitWithin(bitmap.width, bitmap.height, WORK_SIDE)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('No se pudo procesar la imagen.')
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()

  let engine: Loaded
  try {
    engine = await load()
  } catch {
    throw new Error('No se pudo descargar el modelo para quitar el fondo (necesita conexión la primera vez, unos 44 MB).')
  }
  const small = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'))
  if (!small) throw new Error('No se pudo procesar la imagen.')
  const image = await engine.RawImage.fromBlob(small)
  const { pixel_values } = await engine.processor(image)
  const { output } = await engine.model({ input: pixel_values })
  const mask = await engine.RawImage.fromTensor(output[0].mul(255).to('uint8')).resize(width, height)

  const pixels = ctx.getImageData(0, 0, width, height)
  applyAlpha(pixels.data, mask.data)
  const box = alphaBounds(pixels.data, width, height)
  if (!box) throw new Error('No se encontró ningún coche en la imagen.')
  ctx.putImageData(pixels, 0, 0)
  if (opts.upright) return toUpright(canvas, uprightAngle(pixels.data, width, height))

  // recorte al coche y encuadre en un lienzo 2:1 con una sombra suave bajo las ruedas
  const sx = box.x
  const sy = box.y
  const f = frameLayout(box.w, box.h, FRAME_W, FRAME_H)
  const result = document.createElement('canvas')
  result.width = FRAME_W
  result.height = FRAME_H
  const rc = result.getContext('2d')!
  const sh = rc.createRadialGradient(f.shadow.cx, f.shadow.cy, 0, f.shadow.cx, f.shadow.cy, f.shadow.rx)
  sh.addColorStop(0, 'rgba(0,0,0,0.45)')
  sh.addColorStop(1, 'rgba(0,0,0,0)')
  rc.save()
  rc.translate(f.shadow.cx, f.shadow.cy)
  rc.scale(1, f.shadow.ry / f.shadow.rx)
  rc.translate(-f.shadow.cx, -f.shadow.cy)
  rc.fillStyle = sh
  rc.beginPath()
  rc.arc(f.shadow.cx, f.shadow.cy, f.shadow.rx, 0, Math.PI * 2)
  rc.fill()
  rc.restore()
  rc.drawImage(canvas, sx, sy, box.w, box.h, f.x, f.y, f.w, f.h)
  const png = await new Promise<Blob | null>((ok) => result.toBlob(ok, 'image/png'))
  if (!png) throw new Error('No se pudo convertir la imagen a PNG.')
  return { bytes: await png.arrayBuffer(), mime: 'image/png' }
}

/** Para la llave: girada a vertical y recortada a ras, sin lienzo ni sombra. */
async function toUpright(source: HTMLCanvasElement, angle: number): Promise<{ bytes: ArrayBuffer; mime: 'image/png' }> {
  const side = Math.ceil(Math.hypot(source.width, source.height))
  const turned = document.createElement('canvas')
  turned.width = turned.height = side
  const tc = turned.getContext('2d', { willReadFrequently: true })!
  tc.translate(side / 2, side / 2)
  tc.rotate(angle)
  tc.drawImage(source, -source.width / 2, -source.height / 2)
  const box = alphaBounds(tc.getImageData(0, 0, side, side).data, side, side)
  if (!box) throw new Error('No se encontró ninguna llave en la imagen.')
  const out = document.createElement('canvas')
  const size = fitWithin(box.w, box.h, 480)
  out.width = size.width
  out.height = size.height
  out.getContext('2d')!.drawImage(turned, box.x, box.y, box.w, box.h, 0, 0, size.width, size.height)
  const png = await new Promise<Blob | null>((ok) => out.toBlob(ok, 'image/png'))
  if (!png) throw new Error('No se pudo convertir la imagen a PNG.')
  return { bytes: await png.arrayBuffer(), mime: 'image/png' }
}
