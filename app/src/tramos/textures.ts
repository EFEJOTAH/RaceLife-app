// Texturas e imágenes de la pista, pintadas en el momento.
import type { Stage, StageFile } from './build'
import type { XZ } from './geo'
import type { StageInput } from './geometry'
import type { PropKind } from './props'

export const canvas = (w: number, h: number) => {
  const c = new OffscreenCanvas(w, h)
  return { c, g: c.getContext('2d', { willReadFrequently: true })! }
}
export const encode = async (c: OffscreenCanvas, type = 'image/png') => new Uint8Array(await (await c.convertToBlob({ type, quality: 0.85 })).arrayBuffer())

/** Números al azar entre 0 y 1, siempre los mismos: la textura sale igual cada vez. */
function seeded(seed: number): () => number {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647
}

/** Grano de color para asfalto, tierra y hierba. */
function noise(rgb: [number, number, number], spread: number, extra?: (g: OffscreenCanvasRenderingContext2D) => void) {
  const { c, g } = canvas(256, 256)
  const img = g.createImageData(256, 256)
  const rnd = seeded(7)
  for (let i = 0; i < img.data.length; i += 4) {
    const d = (rnd() - 0.5) * spread
    img.data.set([rgb[0] + d, rgb[1] + d, rgb[2] + d, 255], i)
  }
  g.putImageData(img, 0, 0)
  extra?.(g)
  return encode(c)
}

/** Dibujo sobre fondo transparente (vallas y hojas). */
function paint(draw: (g: OffscreenCanvasRenderingContext2D, rnd: () => number) => void) {
  const { c, g } = canvas(256, 256)
  draw(g, seeded(23))
  return encode(c)
}

function leaves(g: OffscreenCanvasRenderingContext2D, rnd: () => number, count: number, keep: (x: number, y: number) => boolean) {
  for (let i = 0; i < count; i++) {
    const [x, y] = [rnd() * 256, rnd() * 256]
    if (!keep(x, y)) continue
    g.fillStyle = `rgb(${40 + rnd() * 45},${70 + rnd() * 60},${28 + rnd() * 30})`
    g.beginPath()
    g.ellipse(x, y, 4 + rnd() * 5, 2 + rnd() * 3, rnd() * 3.14, 0, 6.29)
    g.fill()
  }
}

/** Mampostería: piedras de tamaños distintos con su junta. */
function stones(g: OffscreenCanvasRenderingContext2D) {
  const rnd = seeded(5)
  g.fillStyle = '#6f675b'
  g.fillRect(0, 0, 256, 256)
  for (let y = 0; y < 256; y += 21) {
    for (let x = -30 * rnd(); x < 256; ) {
      const w = 22 + rnd() * 34
      const tone = 105 + rnd() * 60
      g.fillStyle = `rgb(${tone + 8},${tone},${tone - 14})`
      g.beginPath()
      g.roundRect(x + 2, y + 2, w - 3, 18, 6)
      g.fill()
      x += w
    }
  }
}

/** Una ventana en el centro del paño (una planta de 3 m por cada 4 m de fachada). */
function windowOn(g: OffscreenCanvasRenderingContext2D, frame: string) {
  g.fillStyle = frame
  g.fillRect(94, 74, 68, 96)
  g.fillStyle = '#26343f'
  g.fillRect(101, 81, 54, 82)
  g.fillStyle = frame
  g.fillRect(126, 81, 4, 82)
  g.fillRect(101, 118, 54, 4)
  g.fillStyle = '#b8b0a2'
  g.fillRect(88, 170, 80, 8)
}

async function propTextures(): Promise<Record<PropKind, Uint8Array>> {
  return {
    stone: await noise([120, 112, 98], 20, (g) => { stones(g); windowOn(g, '#5a3d28') }),
    plaster: await noise([222, 216, 202], 16, (g) => windowOn(g, '#6b4a2f')),
    ochre: await noise([196, 158, 108], 20, (g) => windowOn(g, '#e8e2d4')),
    door: await noise([104, 70, 44], 22, (g) => {
      g.fillStyle = '#4a2f1c'
      for (let x = 0; x < 256; x += 42) g.fillRect(x, 0, 4, 256)
      g.fillRect(0, 0, 256, 12)
    }),
    roof: await noise([70, 74, 80], 34, (g) => {
      g.fillStyle = '#35393f'
      for (let y = 0; y < 256; y += 24) g.fillRect(0, y, 256, 3)
    }),
    fence: await paint((g, rnd) => {
      for (const [x, y, w, h] of [[0, 20, 18, 236], [0, 62, 256, 22], [0, 160, 256, 22]]) {
        g.fillStyle = `rgb(${112 + rnd() * 20},${82 + rnd() * 16},${54})`
        g.fillRect(x, y, w, h)
      }
    }),
    stonewall: await noise([120, 112, 98], 20, stones),
    rail: await paint((g) => {
      g.fillStyle = '#8d949b'
      g.fillRect(120, 90, 16, 166)
      g.fillStyle = '#c4cad0'
      g.fillRect(0, 12, 256, 92)
      g.fillStyle = '#7f868e'
      g.fillRect(0, 36, 256, 12)
      g.fillRect(0, 70, 256, 12)
    }),
    hedge: await noise([44, 68, 34], 40, (g) => leaves(g, seeded(9), 1400, () => true)),
    pole: await noise([96, 76, 56], 34),
    trunk: await noise([92, 76, 60], 50, (g) => {
      g.fillStyle = 'rgba(40,30,22,.5)'
      for (let x = 7; x < 256; x += 31) g.fillRect(x, 0, 6, 256)
    }),
    crown: await paint((g, rnd) => leaves(g, rnd, 2600, (x, y) => ((x - 128) / 122) ** 2 + ((y - 124) / 120) ** 2 < 1 - rnd() * 0.35)),
  }
}

export async function stageTextures(unpaved: boolean, scenery = false): Promise<StageInput['textures']> {
  return {
    props: scenery ? await propTextures() : undefined,
    road: await (unpaved
      ? noise([150, 122, 88], 46)
      : noise([72, 72, 74], 30, (g) => {
          g.fillStyle = '#c8c8c4'
          g.fillRect(6, 0, 5, 256)
          g.fillRect(245, 0, 5, 256)
        })),
    verge: await noise([128, 112, 84], 56),
    ground: await noise([92, 108, 62], 40),
    gate: await noise([200, 34, 34], 12, (g) => {
      g.fillStyle = '#f2f2f2'
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) g.fillRect(i * 64, j * 64, 64, 64)
    }),
  }
}

function drawLine(g: OffscreenCanvasRenderingContext2D, pts: XZ[], width: number) {
  g.strokeStyle = '#fff'
  g.lineWidth = width
  g.lineJoin = g.lineCap = 'round'
  g.beginPath()
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
  g.stroke()
}

/** Minimapa del juego y portada/silueta para los menús. */
export async function stageImages(stage: Stage): Promise<StageFile[]> {
  const { map, line } = stage
  const mini = canvas(map.width, map.height)
  drawLine(mini.g, line.map(([x, z]): XZ => [(x + map.xOffset) / map.scale, (z + map.zOffset) / map.scale]), 10)
  const fit = (bg: string | undefined) => {
    const { c, g } = canvas(355, 200)
    if (bg) {
      g.fillStyle = bg
      g.fillRect(0, 0, 355, 200)
    }
    const xs = line.map((p) => p[0])
    const zs = line.map((p) => p[1])
    const k = Math.min(320 / (Math.max(...xs) - Math.min(...xs) || 1), 165 / (Math.max(...zs) - Math.min(...zs) || 1))
    drawLine(g, line.map(([x, z]): XZ => [177 + (x - (Math.max(...xs) + Math.min(...xs)) / 2) * k, 100 + (z - (Math.max(...zs) + Math.min(...zs)) / 2) * k]), 4)
    return c
  }
  return [
    { path: 'map.png', data: await encode(mini.c) },
    { path: 'ui/preview.png', data: await encode(fit('#1c1c1e')) },
    { path: 'ui/outline.png', data: await encode(fit(undefined)) },
  ]
}
