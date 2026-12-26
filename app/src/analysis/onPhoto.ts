// La trazada, llevada a su sitio sobre la foto de satélite: junta las fotos de la zona y el ajuste (satFit.ts) se calcula en otro hilo.
import { readLocal, writeLocal } from '../lib/store'
import { away } from './away'
import { tilesFor, type Georef } from './georef'
import type { LapProfile } from './profile'
import { nudged, type Nudge, type Photo } from './satFit'

type Pt = [number, number]

async function photoAround(g: Georef, points: Pt[]): Promise<Photo | undefined> {
  const xs = points.map((p) => p[0]), zs = points.map((p) => p[1]), pad = 40
  const x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, z0 = Math.min(...zs) - pad, z1 = Math.max(...zs) + pad
  const res = Math.max(0.5, Math.max(x1 - x0, z1 - z0) / 2400)
  const w = Math.ceil((x1 - x0) / res), h = Math.ceil((z1 - z0) / res)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return undefined
  const loaded = await Promise.all(tilesFor(g, x0, x1, z0, z1, 140, 18).map((t) => new Promise<boolean>((done) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => { ctx.drawImage(img, (t.x - x0) / res, (t.z - z0) / res, t.w / res, t.h / res); done(true) }
    img.onerror = () => done(false)
    img.src = t.url
  })))
  if (!loaded.length || loaded.includes(false)) return undefined // con fotos a medias el ajuste saldría torcido
  return { w, h, x0, z0, res, px: ctx.getImageData(0, 0, w, h).data }
}

/**
 * La trazada colocada sobre la foto, partiendo de su encaje con el mapa sin corregir por zonas. Sin deformarla: solo se mueve, gira y escala entera, así que la línea es la que condujiste.
 * El ajuste se guarda por circuito, para que todas sus vueltas caigan igual.
 */
export async function georefOnPhoto(lap: Pick<LapProfile, 'x' | 'z'>, g: Georef, circuitId: string): Promise<Georef | undefined> {
  const points = lap.x.map((x, i) => g.place(x, lap.z[i]))
  const centre: Pt = [points.reduce((s, p) => s + p[0], 0) / points.length, points.reduce((s, p) => s + p[1], 0) / points.length]
  const key = `racelife.replay.nudge.${circuitId}`
  const s = readLocal(key) as (Nudge & { c: Pt }) | null | undefined
  let n: Nudge | undefined
  if (s && Array.isArray(s.c) && [s.dx, s.dz, s.rot, s.scale, ...s.c].every(Number.isFinite) && Math.hypot(s.c[0] - centre[0], s.c[1] - centre[1]) < 8) n = s
  if (!n) {
    const photo = await photoAround(g, points)
    n = photo && (await away('nudge', [points, centre, photo], [photo.px.buffer]))
    if (!n) return undefined
    writeLocal(key, { ...n, c: centre })
  }
  const fit = n
  return { lat0: g.lat0, lon0: g.lon0, place: (x, z) => nudged(g.place(x, z), centre, fit) }
}
