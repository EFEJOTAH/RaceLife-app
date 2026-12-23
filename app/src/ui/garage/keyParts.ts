// Lo que comparten todas las piezas de un llavero: escala, metales, lienzos y la anilla partida.
import { CanvasTexture, CatmullRomCurve3, Mesh, MeshPhysicalMaterial, SRGBColorSpace, TubeGeometry, Vector3, type Object3D } from 'three'

/** unidades por milímetro */
export const MM = 1.3

export const steel = new MeshPhysicalMaterial({ color: 0xd4d7dc, metalness: 1, roughness: 0.2 })
export const nickel = new MeshPhysicalMaterial({ color: 0xc9ccd1, metalness: 1, roughness: 0.28 })
export const thread = new MeshPhysicalMaterial({ color: 0xe9dcbc, roughness: 0.85, sheen: 0.4 })

const images = new Map<string, Promise<HTMLImageElement>>()
export function image(src: string): Promise<HTMLImageElement> {
  let img = images.get(src)
  if (!img) {
    img = new Promise((ok, fail) => {
      const el = new Image()
      el.onload = () => ok(el)
      el.onerror = () => { images.delete(src); fail(new Error(`No se pudo cargar ${src}`)) }
      el.src = src
    })
    images.set(src, img)
  }
  return img
}

export function canvas(w: number, h: number): CanvasRenderingContext2D {
  const el = document.createElement('canvas')
  el.width = Math.max(1, Math.round(w))
  el.height = Math.max(1, Math.round(h))
  return el.getContext('2d', { willReadFrequently: true })!
}

export function texture(g: CanvasRenderingContext2D, color = true): CanvasTexture {
  const t = new CanvasTexture(g.canvas)
  if (color) t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  return t
}

export const shadowed = <T extends Object3D>(o: T): T => {
  o.traverse((m) => { m.castShadow = m.receiveShadow = true })
  return o
}

/** Anilla partida: dos vueltas de alambre, una junto a la otra. El origen es su centro. */
export function splitRing(r: number, wire: number, material = steel): Mesh {
  const pts = Array.from({ length: 97 }, (_, i) => {
    const t = i / 96
    const a = t * Math.PI * 4 + 0.9
    return new Vector3(Math.cos(a) * r, Math.sin(a) * r, (t - 0.5) * wire * 2.1)
  })
  return shadowed(new Mesh(new TubeGeometry(new CatmullRomCurve3(pts), 220, wire, 12), material))
}

/** Escribe el escudo (o las iniciales) centrado en el lienzo, de un solo color. */
export function stamp(size: number, box: number, color: string, logo: HTMLImageElement | undefined, initials: string): HTMLCanvasElement {
  const g = canvas(size, size)
  if (logo) {
    const k = box / Math.max(logo.naturalWidth || 1, logo.naturalHeight || 1)
    const w = (logo.naturalWidth || 1) * k
    const h = (logo.naturalHeight || 1) * k
    g.drawImage(logo, (size - w) / 2, (size - h) / 2, w, h)
    // un logo a todo color es una mancha maciza: a fuego se graba solo lo oscuro de su dibujo
    const px = g.getImageData(0, 0, size, size)
    const light = (i: number) => (px.data[i] * 0.3 + px.data[i + 1] * 0.59 + px.data[i + 2] * 0.11)
    let [lo, hi] = [255, 0]
    for (let i = 0; i < px.data.length; i += 4) if (px.data[i + 3] > 200) { lo = Math.min(lo, light(i)); hi = Math.max(hi, light(i)) }
    if (hi - lo > 60) {
      for (let i = 0; i < px.data.length; i += 4) px.data[i + 3] *= Math.min(1, Math.max(0, ((hi - light(i)) / (hi - lo)) * 1.6 - 0.3))
      g.putImageData(px, 0, 0)
    }
  } else {
    g.font = `400 ${box * 0.62}px "Saira Stencil One", sans-serif`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(initials, size / 2, size / 2)
  }
  g.globalCompositeOperation = 'source-in'
  g.fillStyle = color
  g.fillRect(0, 0, size, size)
  return g.canvas
}
