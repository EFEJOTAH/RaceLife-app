// Corrección de la trazada con puntos comprobados en el vídeo a bordo. El encaje automático acierta con la forma, pero en algunas
// zonas deja la línea unos metros hacia un lado, y ninguna foto dice por qué lado de la pista ibas.
import type { Georef } from './georef'

/** [x del juego, z del juego, latitud, longitud]: por dónde pasa de verdad ese punto. */
export type Anchor = [number, number, number, number]

const BRANDS_INDY: Anchor[] = [
  [-85.2, -412.1, 51.360525, 0.2610175],
  [59.8, -447.4, 51.3608889, 0.2630671],
  [150.6, -380.5, 51.3603339, 0.264438],
  [162.7, -271.9, 51.3593591, 0.264688],
  [159.6, -227, 51.3589572, 0.2646741],
  [156.4, -187.1, 51.3586, 0.2646521],
  [152.5, -152.4, 51.3582867, 0.2645922],
  [129.4, -122.2, 51.3580266, 0.2642282],
  [96.9, -129.2, 51.3580758, 0.2637815],
  [77.7, -189.3, 51.3585957, 0.2634755],
  [56.3, -329, 51.3598284, 0.2630751],
  [-52, -337.7, 51.3598945, 0.2615198],
  [-237.8, -253.7, 51.3590621, 0.2589245],
  [-338.3, -62.9, 51.3573181, 0.257601],
  [-421.1, -143.5, 51.3580184, 0.2563192],
  [-288.2, -313.3, 51.359576, 0.2581734],
]

export function anchorsFor(circuit: string): Anchor[] {
  return /brands hatch indy/i.test(circuit) ? BRANDS_INDY : []
}

const SIGMA_M = 28

export function corrected(g: Georef, anchors: Anchor[]): Georef {
  if (!anchors.length) return g
  const rad = Math.PI / 180, R = 6378137, k = Math.cos(g.lat0 * rad)
  const off = anchors.map(([x, z, lat, lon]) => {
    const p = g.place(x, z)
    return { x, z, dx: (lon - g.lon0) * rad * R * k - p[0], dz: -(lat - g.lat0) * rad * R - p[1] }
  })
  return {
    lat0: g.lat0,
    lon0: g.lon0,
    place(x, z) {
      const p = g.place(x, z)
      let dx = 0, dz = 0, ws = 1e-6
      for (const a of off) {
        const w = Math.exp(-((a.x - x) ** 2 + (a.z - z) ** 2) / (2 * SIGMA_M ** 2))
        dx += a.dx * w
        dz += a.dz * w
        ws += w
      }
      return [p[0] + dx / ws, p[1] + dz / ws]
    },
  }
}
