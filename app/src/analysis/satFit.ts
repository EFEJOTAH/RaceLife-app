// Ajuste fino de la trazada sobre la foto de satélite: la mueve, gira y escala un poco hasta que todo lo que condujiste cae sobre el asfalto.
// El trazado de OpenStreetMap es la línea central dibujada a mano: sirve para acercarse, pero deja la trazada unos metros corrida.

type Pt = [number, number]
export type Nudge = { dx: number; dz: number; rot: number; scale: number }
/** Imagen de la zona: 1 donde hay asfalto. (x0, z0) es la esquina superior izquierda en metros y `res` los metros por píxel. */
export type Mask = { w: number; h: number; x0: number; z0: number; res: number; on: Uint8Array }

const CAP_M = 6 // más lejos que esto es una salida de pista: no debe arrastrar el ajuste
const INSET_M = 0.7 // el centro del coche no llega al borde del asfalto
const MIN_ON = 0.85

export function isAsphalt(r: number, g: number, b: number): boolean {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), mean = (r + g + b) / 3
  return max - min < 38 && g - r < 18 && mean > 45 && mean < 185
}

/** Metros desde cada píxel hasta el asfalto (dejando `INSET_M` de borde), con tope. */
function distances(m: Mask): Float32Array {
  const { w, h } = m, far = 1e6
  const chamfer = (zeroAt: (i: number) => boolean) => {
    const d = new Float32Array(w * h)
    for (let i = 0; i < d.length; i++) d[i] = zeroAt(i) ? 0 : far
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x
      if (x) d[i] = Math.min(d[i], d[i - 1] + 1)
      if (y) d[i] = Math.min(d[i], d[i - w] + 1, x ? d[i - w - 1] + 1.414 : far, x < w - 1 ? d[i - w + 1] + 1.414 : far)
    }
    for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x
      if (x < w - 1) d[i] = Math.min(d[i], d[i + 1] + 1)
      if (y < h - 1) d[i] = Math.min(d[i], d[i + w] + 1, x < w - 1 ? d[i + w + 1] + 1.414 : far, x ? d[i + w - 1] + 1.414 : far)
    }
    return d
  }
  const inside = chamfer((i) => !m.on[i])
  return chamfer((i) => inside[i] * m.res >= INSET_M).map((v) => Math.min(CAP_M, v * m.res))
}

export function nudged(p: Pt, c: Pt, n: Nudge): Pt {
  const cos = Math.cos(n.rot) * n.scale, sin = Math.sin(n.rot) * n.scale, x = p[0] - c[0], z = p[1] - c[1]
  return [c[0] + n.dx + cos * x - sin * z, c[1] + n.dz + sin * x + cos * z]
}

/** El empujón con el que más trazada queda sobre el asfalto. undefined si ni así encaja (foto con sombras, obras, otro circuito). */
export function bestNudge(points: Pt[], centre: Pt, m: Mask): Nudge | undefined {
  const d = distances(m)
  const cost = (n: Nudge) => {
    let sum = 0
    for (const p of points) {
      const [x, z] = nudged(p, centre, n)
      const px = Math.round((x - m.x0) / m.res), pz = Math.round((z - m.z0) / m.res)
      sum += px >= 0 && pz >= 0 && px < m.w && pz < m.h ? d[pz * m.w + px] : CAP_M
    }
    // a igualdad de asfalto, lo que menos se mueva
    return sum / points.length + 0.004 * Math.hypot(n.dx, n.dz) + 2 * Math.abs(n.scale - 1)
  }
  const rad = Math.PI / 180
  let best: Nudge = { dx: 0, dz: 0, rot: 0, scale: 1 }, min = cost(best)
  for (let dx = -16; dx <= 16; dx += 2) for (let dz = -16; dz <= 16; dz += 2) for (let r = -1.5; r <= 1.5; r += 0.5) {
    const n = { dx, dz, rot: r * rad, scale: 1 }, c = cost(n)
    if (c < min) { min = c; best = n }
  }
  const step: Nudge = { dx: 1, dz: 1, rot: 0.25 * rad, scale: 0.004 }
  for (let pass = 0; pass < 6; pass++) {
    for (let moved = true; moved; ) {
      moved = false
      for (const k of ['dx', 'dz', 'rot', 'scale'] as const) for (const s of [-1, 1]) {
        const n = { ...best, [k]: best[k] + s * step[k] }
        if (Math.abs(n.scale - 1) > 0.025 || Math.abs(n.rot) > 3 * rad) continue
        const c = cost(n)
        if (c < min - 1e-6) { min = c; best = n; moved = true }
      }
    }
    for (const k of ['dx', 'dz', 'rot', 'scale'] as const) step[k] /= 2
  }
  const on = points.filter((p) => {
    const [x, z] = nudged(p, centre, best)
    return m.on[Math.round((z - m.z0) / m.res) * m.w + Math.round((x - m.x0) / m.res)]
  }).length
  return on / points.length >= MIN_ON ? best : undefined
}

/** Los píxeles de una foto de la zona, para saber cuáles son asfalto. */
export type Photo = Omit<Mask, 'on'> & { px: Uint8ClampedArray }
export function maskOf({ px, ...at }: Photo): Mask {
  const on = new Uint8Array(at.w * at.h)
  for (let i = 0; i < on.length; i++) on[i] = isAsphalt(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]) ? 1 : 0
  return { ...at, on }
}
