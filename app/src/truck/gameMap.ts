// De coordenadas del juego (x, z) a latitud/longitud, para situar el camión en el mapa de truckermudgeon.github.io.
// Constantes y ajuste del Reino Unido: los mismos que usa ese mapa. LCC sobre esfera (Snyder, ec. 15-1 a 15-5).
import type { TruckGame } from './logbook'

const R = 6370997
const DEG = Math.PI / 180
const MAPS = {
  ATS: { p1: 33, p2: 45, lat0: 39, lon0: -96, fx: 0.000176689948, fz: -0.00017706234 },
  ETS2: { p1: 37, p2: 65, lat0: 50, lon0: 15, fx: 0.0001729241463, fz: -0.000171570875 },
}

export function toLatLon(game: TruckGame, x: number, z: number): [lat: number, lon: number] {
  if (game === 'ETS2') {
    const tx = Math.floor(x / 4000), tz = Math.floor(z / 4000)
    x -= 16660
    z -= 4150
    if (tx <= -8 && tz <= -2 && !(tx === -8 && tz === -2) && tz >= -14) {
      x = (x - 31100 / 2) * 0.75
      z = (z - 5500 / 2) * 0.75
    }
  }
  const m = MAPS[game]
  const t = (lat: number) => Math.tan(Math.PI / 4 + (lat * DEG) / 2)
  const n = Math.log(Math.cos(m.p1 * DEG) / Math.cos(m.p2 * DEG)) / Math.log(t(m.p2) / t(m.p1))
  const F = (Math.cos(m.p1 * DEG) * t(m.p1) ** n) / n
  const rho0 = (R * F) / t(m.lat0) ** n
  const px = x * m.fx * R * DEG
  const py = z * m.fz * R * DEG
  const rho = Math.hypot(px, rho0 - py)
  const lat = (2 * Math.atan(((R * F) / rho) ** (1 / n)) - Math.PI / 2) / DEG
  const lon = m.lon0 + Math.atan2(px, rho0 - py) / n / DEG
  return [lat, lon]
}

/** Píxeles (x, y) de `from` a `to` en un mapa web Mercator con teselas de 512 px, como el de truckermudgeon. */
export function mapOffset(from: [number, number], to: [number, number], zoom: number): [x: number, y: number] {
  const size = 512 * 2 ** zoom
  const y = (lat: number) => (-Math.log(Math.tan(Math.PI / 4 + (lat * DEG) / 2)) / (2 * Math.PI)) * size
  return [((to[1] - from[1]) / 360) * size, y(to[0]) - y(from[0])]
}

export const gameMapUrl = (lat: number, lon: number, zoom = 11) => `https://truckermudgeon.github.io/#${zoom}/${lat.toFixed(4)}/${lon.toFixed(4)}`
