// De la foto recortada de una llave a su modelo: grosor (la hoja fina, la empuñadura gruesa), juntas hundidas, botones levantados
// y qué es metal y qué es plástico. Lo usa scripts/keys/cut.mjs para las llaves de serie y la app para la foto que ponga el usuario.

export interface KeyShape {
  /** color sin las luces de la foto, y normales, al tamaño de la foto (RGBA) */
  map: Uint8ClampedArray<ArrayBuffer>
  normal: Uint8ClampedArray<ArrayBuffer>
  /** rejilla de CELL mm con dos mitades, una sobre otra: [altura, rugosidad, metal] y [distancia al canto] (RGBA) */
  grid: Uint8ClampedArray<ArrayBuffer>
  gw: number
  gh: number
}
export interface ShapeOptions {
  /** mitad del grosor de la empuñadura, en mm */
  half?: number
  /** 0: nada es metal (plástico blanco o gris); 1: todo; más de 1: luz (0-255) desde la que lo claro es metal */
  metal?: number
  /** altura ya esculpida (mm) en cada punto (mm), en vez de deducirla de la foto */
  sculpt?: (x: number, y: number) => number
}

export const CELL = 0.7
/** mm que caben en un byte de altura, y de distancia al canto (con signo) */
export const TALL = 12
export const NEAR = 4

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }

/** Pasa `f` por una ventana de ±r en horizontal y luego en vertical. */
function slide(src: Float32Array, w: number, h: number, r: number, f: (a: number, b: number) => number): Float32Array {
  const pass = (s: Float32Array, step: number, n: number, line: number, lines: number) => {
    const out = new Float32Array(s.length)
    for (let l = 0; l < lines; l++) for (let i = 0; i < n; i++) {
      let v = s[l * line + i * step]
      for (let k = Math.max(0, i - r); k <= Math.min(n - 1, i + r); k++) v = f(v, s[l * line + k * step])
      out[l * line + i * step] = v
    }
    return out
  }
  return pass(pass(src, 1, w, w, h), w, h, 1, w)
}
/** Media móvil dos veces (casi gaussiana), contando solo lo que pesa. */
function blur(src: Float32Array, w: number, h: number, r: number, weight?: Float32Array): Float32Array {
  const once = (s: Float32Array, step: number, n: number, line: number, lines: number) => {
    const out = new Float32Array(s.length)
    for (let l = 0; l < lines; l++) {
      let sum = 0
      const at = (i: number) => s[l * line + clamp(i, 0, n - 1) * step]
      for (let i = -r; i <= r; i++) sum += at(i)
      for (let i = 0; i < n; i++) { out[l * line + i * step] = sum / (2 * r + 1); sum += at(i + r + 1) - at(i - r) }
    }
    return out
  }
  const all = (s: Float32Array) => { let o = s; for (let i = 0; i < 2; i++) o = once(once(o, 1, w, w, h), w, h, 1, w); return o }
  if (!weight) return all(src)
  const [top, low] = [all(src.map((v, i) => v * weight[i])), all(weight)]
  return top.map((v, i) => v / Math.max(low[i], 1e-3))
}
/** Distancia (px) de cada punto encendido al apagado más cercano; `beyond`, lo que vale lo que queda fuera de la foto. */
function distance(on: ArrayLike<number>, w: number, h: number, beyond = 0): Float32Array {
  const d = new Float32Array(w * h)
  for (let i = 0; i < d.length; i++) d[i] = on[i] ? 1e6 : 0
  const get = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? beyond : d[y * w + x])
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[y * w + x]) d[y * w + x] = Math.min(d[y * w + x], get(x - 1, y) + 1, get(x, y - 1) + 1, get(x - 1, y - 1) + 1.414, get(x + 1, y - 1) + 1.414)
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) if (d[y * w + x]) d[y * w + x] = Math.min(d[y * w + x], get(x + 1, y) + 1, get(x, y + 1) + 1, get(x + 1, y + 1) + 1.414, get(x - 1, y + 1) + 1.414)
  return d
}

/** `px`: píxeles por mm. */
export function keyShape(d: ArrayLike<number>, w: number, h: number, px: number, { half = 6.2, metal = 150, sculpt }: ShapeOptions = {}): KeyShape {
  const N = w * h
  const solid = new Float32Array(N)
  for (let i = 0; i < N; i++) solid[i] = d[i * 4 + 3] > 127 ? 1 : 0
  const inside = distance(solid, w, h).map((v) => v / px)
  const outside = distance(solid.map((v) => 1 - v), w, h, 1e6).map((v) => v / px)
  const at = (x: number, y: number) => clamp(Math.round(y), 0, h - 1) * w + clamp(Math.round(x), 0, w - 1)

  // el filo de la foto trae restos del fondo: su color se toma de un poco más adentro
  const RIM = 0.9
  const field = blur(inside.map((v, i) => v - outside[i]), w, h, 2)
  const near = (x: number, y: number) => field[at(x, y)]
  const from = new Int32Array(N)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let [u, v] = [x, y]
    for (let k = 0; k < RIM * px * 2 && near(u, v) < RIM && near(u, v) > -RIM; k++) {
      const [gx, gy] = [near(u + 2, v) - near(u - 2, v), near(u, v + 2) - near(u, v - 2)]
      const l = Math.hypot(gx, gy)
      if (l < 1e-3) break
      u += gx / l; v += gy / l
    }
    from[y * w + x] = at(u, v)
  }
  const core = inside.map((v) => (v > 0.5 ? 1 : 0))
  // y junto al canto se difumina: el costado sale de ese color y, si no, saldría a rayas
  const rgb = [0, 1, 2].map((c) => {
    const raw = Float32Array.from(from, (i) => d[i * 4 + c])
    const soft = blur(raw, w, h, Math.max(1, Math.round(0.9 * px)), core)
    return raw.map((v, i) => { const t = smooth(1.5, 0.5, inside[i]); return v * (1 - t) + soft[i] * t })
  })
  const lum = rgb[0].map((r, i) => r * 0.3 + rgb[1][i] * 0.59 + rgb[2][i] * 0.11)
  const near1 = solid.map((v, i) => (v || outside[i] < RIM ? 1 : 0))

  // metal: lo claro y sin color que no es un dibujo fino (los iconos son trazos de medio milímetro)
  const r1 = Math.max(1, Math.round(0.55 * px))
  const pale = lum.map((l, i) => {
    const sat = Math.max(rgb[0][i], rgb[1][i], rgb[2][i]) - Math.min(rgb[0][i], rgb[1][i], rgb[2][i])
    return near1[i] && l > metal && sat < 14 + l * 0.16 ? 1 : 0
  })
  const chrome = metal > 1
    ? blur(slide(slide(slide(pale, w, h, r1, Math.max), w, h, r1 * 2, Math.min), w, h, r1, Math.max), w, h, Math.max(1, Math.round(0.2 * px)))
    : new Float32Array(N).fill(metal)

  // grosor: el radio del círculo más grande que cabe en cada zona dice si es hoja, argolla o empuñadura
  const gw = Math.ceil(w / px / CELL) + 1
  const gh = Math.ceil(h / px / CELL) + 1
  const cell = (f: ArrayLike<number>) => Float32Array.from({ length: gw * gh }, (_, i) => f[at((i % gw) * CELL * px, Math.floor(i / gw) * CELL * px)])
  const gd = cell(inside)
  const wide = gd.slice()
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    const r = gd[j * gw + i]
    if (r <= 0) continue
    const k = Math.ceil(r / CELL)
    for (let v = -k; v <= k; v++) for (let u = -k; u <= k; u++) {
      const [a, b] = [i + u, j + v]
      if (a >= 0 && b >= 0 && a < gw && b < gh && Math.hypot(u, v) * CELL < r) wide[b * gw + a] = Math.max(wide[b * gw + a], r)
    }
  }
  const on = Float32Array.from(gd, (v) => (v > 0 ? 1 : 0))
  const thick = blur(wide.map((r) => 1.15 + (half - 1.15) * smooth(5.4, 9.5, r)), gw, gh, 1, on)
  const full = (g: Float32Array, x: number, y: number) => {
    const [a, b] = [clamp(x / px / CELL, 0, gw - 1.001), clamp(y / px / CELL, 0, gh - 1.001)]
    const [i, j] = [Math.floor(a), Math.floor(b)]
    const [s, t] = [a - i, b - j]
    return (g[j * gw + i] * (1 - s) + g[j * gw + i + 1] * s) * (1 - t) + (g[(j + 1) * gw + i] * (1 - s) + g[(j + 1) * gw + i + 1] * s) * t
  }

  // el espadín es de acero entero, aunque en la foto le dé la luz solo a trozos
  if (metal > 1) {
    const bright = cell(blur(lum, w, h, Math.max(1, Math.round(px)), near1))
    const steel = new Float32Array(gw * gh)
    const done = new Uint8Array(gw * gh)
    const thin = (i: number) => gd[i] > 0 && wide[i] < 5.4 && bright[i] > 72
    for (let s = 0; s < done.length; s++) {
      if (done[s] || !thin(s)) continue
      const zone = [s]
      done[s] = 1
      for (let k = 0; k < zone.length; k++) for (const n of [zone[k] - 1, zone[k] + 1, zone[k] - gw, zone[k] + gw]) if (n >= 0 && n < done.length && !done[n] && thin(n)) { done[n] = 1; zone.push(n) }
      if (zone.length * CELL * CELL > 90) for (const i of zone) steel[i] = 1
    }
    for (let j = 1; j < gh - 1; j++) for (let i = 1; i < gw - 1; i++) { const k = j * gw + i; if (!gd[k] && (steel[k - 1] === 1 || steel[k + 1] === 1 || steel[k - gw] === 1 || steel[k + gw] === 1)) steel[k] = 0.99 }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) chrome[y * w + x] = Math.max(chrome[y * w + x], smooth(0.3, 0.7, full(steel, x, y)))
  }

  // juntas: líneas más oscuras que lo que tienen a los dos lados
  const soft = blur(lum, w, h, 1)
  const r2 = Math.max(2, Math.round(0.75 * px))
  const closed = slide(slide(soft, w, h, r2, Math.max), w, h, r2, Math.min)
  const gap = blur(closed.map((v, i) => (inside[i] > 1.3 ? clamp(((v - soft[i]) / (v + 22) - 0.1) * 2.4, 0, 1) : 0)), w, h, 1)

  // botones: zonas cerradas por esas juntas (o por un cambio brusco de color) que no llegan al canto
  const wall = new Uint8Array(N)
  const e = Math.max(1, Math.round(0.25 * px))
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x
    const [a, b, c, f] = [soft[at(x - e, y)], soft[at(x + e, y)], soft[at(x, y - e)], soft[at(x, y + e)]]
    wall[i] = !solid[i] || gap[i] > 0.2 || Math.hypot(a - b, c - f) / (a + b + c + f + 60) > 0.13 ? 1 : 0
  }
  const seen = new Uint8Array(N)
  const button = new Float32Array(N)
  for (let s = 0; s < N; s++) {
    if (seen[s] || wall[s]) continue
    const zone = [s]
    seen[s] = 1
    let rim = 9
    for (let k = 0; k < zone.length; k++) {
      const i = zone[k]
      rim = Math.min(rim, inside[i])
      for (const n of [i - 1, i + 1, i - w, i + w]) if (n >= 0 && n < N && !seen[n] && !wall[n]) { seen[n] = 1; zone.push(n) }
    }
    const area = zone.length / px / px
    if (area > 14 && area < 700 && rim > 1.4) for (const i of zone) button[i] = 1
  }
  // el dibujo del icono parte el botón: se cierran sus huecos
  const r3 = Math.max(1, Math.round(0.9 * px))
  const plate = slide(slide(button, w, h, r3, Math.max), w, h, r3, Math.min)
  const lift = blur(distance(plate, w, h).map((v) => smooth(0, 1.1, v / px)), w, h, 1)

  const height = new Float32Array(N)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x
    const z = full(thick, x, y)
    if (sculpt) {
      const t = 1 - clamp(inside[i] / 3, 0, 1)
      height[i] = sculpt(x / px, y / px) * (0.3 + 0.7 * Math.sqrt(1 - t * t))
      continue
    }
    const edge = Math.max(0.3, Math.min(3.4, z * 0.75))
    const t = 1 - clamp(inside[i] / edge, 0, 1)
    const dome = 0.1 * smooth(0, 9, inside[i])
    height[i] = z * (0.35 + (0.55 + dome) * Math.sqrt(1 - t * t)) + (z > 2.5 ? 0.75 * lift[i] : 0) - 0.42 * gap[i] * Math.min(1, z / 2.5)
  }

  const map = new Uint8ClampedArray(N * 4)
  const normal = new Uint8ClampedArray(N * 4)
  const low = blur(lum, w, h, Math.max(2, Math.round(5 * px)), near1)
  let mean = 0
  let count = 0
  for (let i = 0; i < N; i++) if (solid[i]) { mean += lum[i]; count++ }
  mean /= count || 1
  const relief = blur(height, w, h, 1)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x
    // quita la luz de la foto: en el plástico iguala las sombras grandes; el metal se queda casi liso y refleja el taller
    const flat = ((mean + 12) / (low[i] + 12)) ** 0.45
    const shiny = (150 + (lum[i] - 150) * 0.55 + 38) / Math.max(lum[i], 20)
    const k = flat * (1 - chrome[i]) + shiny * chrome[i]
    for (let c = 0; c < 3; c++) map[i * 4 + c] = rgb[c][i] * k
    map[i * 4 + 3] = 255
    const dx = (relief[at(x + 1, y)] - relief[at(x - 1, y)]) * px / 2
    const dy = (relief[at(x, y + 1)] - relief[at(x, y - 1)]) * px / 2
    const l = Math.hypot(dx, dy, 1)
    normal.set([128 - (dx / l) * 127, 128 + (dy / l) * 127, 128 + 127 / l, 255], i * 4)
  }

  const grid = new Uint8ClampedArray(gw * gh * 8)
  const parts = [cell(relief), cell(chrome), cell(lift), cell(inside), cell(outside)]
  for (let i = 0; i < gw * gh; i++) {
    const [z, m, b, near, far] = parts.map((p) => p[i])
    grid.set([(z / TALL) * 255, (0.44 + 0.16 * b) * (1 - m) * 255 + 0.24 * m * 255, m * 255, 255], i * 4)
    grid.set([128 + ((near > 0 ? near : -far) / NEAR) * 127, 0, 0, 255], (gw * gh + i) * 4)
  }
  return { map, normal, grid, gw, gh }
}
