// Coloca una vuelta (en coordenadas del juego) sobre el mundo real, encajándola con el trazado del circuito en OpenStreetMap.
import type { LapProfile } from './profile'
import { getMapboxKey } from '../lib/mapbox'

type Pt = [number, number]
const R = 6378137
const N = 180
const MAX_ERROR_M = 30
/** más lejos que esto del asfalto ya no es un desajuste: es una salida de pista o un hueco del mapa */
const MAX_PULL_M = 45
/** la corrección por zonas se promedia sobre tantos metros a cada lado: más corta se comería la trazada y la dejaría por el centro de la pista */
const PULL_SPAN_M = 130

export interface Georef {
  lat0: number
  lon0: number
  /** cuánto se separa la forma de la vuelta del trazado, en metros (para elegir entre variantes) */
  err?: number
  /** de coordenadas del juego a metros sobre el mapa: [este, sur] desde (lat0, lon0) */
  place(x: number, z: number): Pt
}

/** El encaje en números, para poder calcularlo en otro hilo (away.ts) y montarlo aquí con `placer`. */
export interface Fit {
  lat0: number
  lon0: number
  err: number
  mirror: number
  /** giro y escala juntos, y el desplazamiento */
  turn: Pt
  move: Pt
  /** la corrección por zonas: por dónde pasa la vuelta y cuánto se tira de ella en cada punto */
  zones?: { at: Pt[]; pull: Pt[] }
}

function resample(p: Pt[], count = N): Pt[] {
  const d = [0]
  for (let i = 1; i < p.length; i++) d.push(d[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]))
  const out: Pt[] = []
  let j = 1
  for (let k = 0; k < count; k++) {
    const at = (d[d.length - 1] * k) / count
    while (j < p.length - 1 && d[j] < at) j++
    const f = (at - d[j - 1]) / (d[j] - d[j - 1] || 1)
    out.push([p[j - 1][0] + (p[j][0] - p[j - 1][0]) * f, p[j - 1][1] + (p[j][1] - p[j - 1][1]) * f])
  }
  return out
}

const centre = (p: Pt[]): Pt => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length]

export function georeference(lap: Pick<LapProfile, 'x' | 'z'>, trace: Pt[], warp = true): Georef | undefined {
  const fit = fitTo(lap, trace, warp)
  return fit && placer(fit)
}

export function placer({ lat0, lon0, err, mirror, turn: [c, d], move: [tx, ty], zones }: Fit): Georef {
  return {
    lat0, lon0, err,
    place(x, z) {
      const y = z * mirror, p: Pt = [tx + c * x - d * y, ty + d * x + c * y]
      if (!zones) return p
      const { at, pull } = zones
      let wx = 0, wy = 0, ws = 1e-9
      for (let i = 0; i < at.length; i++) {
        const d2 = (at[i][0] - p[0]) ** 2 + (at[i][1] - p[1]) ** 2
        if (d2 > 14400) continue
        const w = Math.exp(-d2 / 800)
        wx += pull[i][0] * w
        wy += pull[i][1] * w
        ws += w
      }
      return [p[0] + wx / ws, p[1] + wy / ws]
    },
  }
}

/** De varios trazados, el primero de `lines` que mejor casa; si ninguno, el primero de `others` que sirva. */
export function bestLine(lap: Pick<LapProfile, 'x' | 'z'>, lines: Pt[][], others: Pt[][]): { line: Pt[]; fit: Fit } | undefined {
  const best = lines.map((line) => ({ line, err: fitTo(lap, line, false)?.err ?? Infinity })).filter((c) => c.err < Infinity).sort((a, b) => a.err - b.err)[0]
  for (const line of best ? [best.line, ...others] : others) {
    const fit = fitTo(lap, line)
    if (fit) return { line, fit }
  }
  return undefined
}

/** Busca el giro, la escala, el sentido y el punto de salida con los que la vuelta cae sobre el trazado. undefined si no se parecen. */
export function fitTo(lap: Pick<LapProfile, 'x' | 'z'>, trace: Pt[], warp = true): Fit | undefined {
  if (lap.x.length < 20 || trace.length < 10) return undefined
  const lat0 = trace[0][0], lon0 = trace[0][1]
  const k = Math.cos((lat0 * Math.PI) / 180)
  const rad = Math.PI / 180
  const b = resample(trace.map(([la, lo]): Pt => [(lo - lon0) * rad * R * k, -(la - lat0) * rad * R]))
  const bc = centre(b)
  let best: { err: number; mirror: number; a: number; s: number; ac: Pt } | undefined
  for (const mirror of [1, -1]) {
    const a0 = resample(lap.x.map((x, i): Pt => [x, lap.z[i] * mirror]))
    const ac = centre(a0)
    let saa = 0, sbb = 0
    for (let i = 0; i < N; i++) {
      saa += (a0[i][0] - ac[0]) ** 2 + (a0[i][1] - ac[1]) ** 2
      sbb += (b[i][0] - bc[0]) ** 2 + (b[i][1] - bc[1]) ** 2
    }
    for (const dir of [1, -1]) {
      for (let shift = 0; shift < N; shift++) {
        let re = 0, im = 0
        for (let i = 0; i < N; i++) {
          const q = b[(((shift + dir * i) % N) + N) % N]
          const ax = a0[i][0] - ac[0], ay = a0[i][1] - ac[1], bx = q[0] - bc[0], by = q[1] - bc[1]
          re += ax * bx + ay * by
          im += ax * by - ay * bx
        }
        const s = Math.hypot(re, im) / saa
        if (s < 0.85 || s > 1.18) continue // los juegos van en metros: otra escala es otro circuito
        const err = Math.sqrt(Math.max(0, sbb - (re * re + im * im) / saa) / N)
        if (!best || err < best.err) best = { err, mirror, a: Math.atan2(im, re), s, ac }
      }
    }
  }
  if (!best || best.err > MAX_ERROR_M) return undefined
  const { mirror, a, s, ac } = best
  const road = dense(trace.map(([la, lo]): Pt => [(lo - lon0) * rad * R * k, -(la - lat0) * rad * R]))
  const near = ([x, y]: Pt): Pt => {
    let at = road[0], min = Infinity
    for (const q of road) {
      const d2 = (q[0] - x) ** 2 + (q[1] - y) ** 2
      if (d2 < min) { min = d2; at = q }
    }
    return at
  }
  const src = resample(lap.x.map((x, i): Pt => [x, lap.z[i] * mirror]), 400)
  let c = Math.cos(a) * s, d = Math.sin(a) * s
  let tx = bc[0] - c * ac[0] + d * ac[1], ty = bc[1] - d * ac[0] - c * ac[1]
  const move = ([x, y]: Pt): Pt => [tx + c * x - d * y, ty + d * x + c * y]
  // el primer encaje empareja por distancia recorrida; se afina emparejando cada punto con el asfalto que tiene más cerca
  for (let it = 0; it < 12; it++) {
    const dst = src.map((p) => near(move(p)))
    const sc = centre(src), dc = centre(dst)
    let re = 0, im = 0, ss = 0
    src.forEach((p, i) => {
      const ax = p[0] - sc[0], ay = p[1] - sc[1], bx = dst[i][0] - dc[0], by = dst[i][1] - dc[1]
      re += ax * bx + ay * by
      im += ax * by - ay * bx
      ss += ax * ax + ay * ay
    })
    c = re / ss
    d = im / ss
    tx = dc[0] - c * sc[0] + d * sc[1]
    ty = dc[1] - d * sc[0] - c * sc[1]
  }
  const fit: Fit = { lat0, lon0, err: best.err, mirror, turn: [c, d], move: [tx, ty] }
  if (!warp) return fit
  // y lo que queda (el juego nunca es idéntico al mundo real) se corrige por zonas, suavizado para no borrar la trazada
  const moved = src.map(move)
  const off = moved.map((p): Pt => {
    const q = near(p)
    return Math.hypot(q[0] - p[0], q[1] - p[1]) > MAX_PULL_M ? [0, 0] : [q[0] - p[0], q[1] - p[1]]
  })
  const n = moved.length
  let lapM = 0
  for (let i = 1; i < n; i++) lapM += Math.hypot(moved[i][0] - moved[i - 1][0], moved[i][1] - moved[i - 1][1])
  const half = Math.min(Math.floor(n / 4), Math.round((PULL_SPAN_M * n) / Math.max(1, lapM)))
  const pull = off.map((_, i): Pt => {
    let x = 0, y = 0, ws = 0
    for (let j = -half; j <= half; j++) {
      const o = off[(i + j + n) % n], w = half + 1 - Math.abs(j)
      x += o[0] * w
      y += o[1] * w
      ws += w
    }
    return [x / ws, y / ws]
  })
  return { ...fit, zones: { at: moved, pull } }
}

function dense(p: Pt[]): Pt[] {
  const out: Pt[] = [p[0]]
  for (let i = 1; i < p.length; i++) {
    const parts = Math.max(1, Math.ceil(Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]) / 3))
    for (let j = 1; j <= parts; j++) out.push([p[i - 1][0] + ((p[i][0] - p[i - 1][0]) * j) / parts, p[i - 1][1] + ((p[i][1] - p[i - 1][1]) * j) / parts])
  }
  return out
}

/** Fotos con todo el detalle solo alrededor de la trazada, que es lo que se mira de cerca en 3D. */
export function tilesAlong(g: Pick<Georef, 'lat0' | 'lon0'>, x: number[], z: number[], pad = 70, max = 9, maxZoom = 18): Tile[] {
  const out = new Map<string, Tile>()
  for (let i = 0; i < x.length; i += 8) for (const t of tilesFor(g, x[i] - pad, x[i] + pad, z[i] - pad, z[i] + pad, max, maxZoom)) out.set(t.url, t)
  return [...out.values()]
}

export interface Tile { url: string; x: number; z: number; w: number; h: number }

/** Las fotos de satélite que cubren un rectángulo en metros [este, sur], con el detalle mayor que quepa en `max` fotos. */
export function tilesFor(g: Pick<Georef, 'lat0' | 'lon0'>, minX: number, maxX: number, minZ: number, maxZ: number, max: number, maxZoom = 18): Tile[] {
  if (![minX, maxX, minZ, maxZ].every(Number.isFinite)) return [] // un mapa que aún no tiene tamaño pediría fotos sin fin
  const rad = Math.PI / 180, k = Math.cos(g.lat0 * rad)
  const lon = (x: number) => g.lon0 + x / (rad * R * k)
  const lat = (z: number) => g.lat0 - z / (rad * R)
  const toX = (lo: number, n: number) => Math.floor(((lo + 180) / 360) * n)
  const toY = (la: number, n: number) => Math.floor(((1 - Math.asinh(Math.tan(la * rad)) / Math.PI) / 2) * n)
  const mapbox = getMapboxKey()
  for (let zoom = maxZoom; zoom >= 3; zoom--) {
    const n = 2 ** zoom
    const x0 = toX(lon(minX), n), x1 = toX(lon(maxX), n), y0 = toY(lat(minZ), n), y1 = toY(lat(maxZ), n)
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > max) continue
    const out: Tile[] = []
    const west = (tx: number) => ((tx / n) * 360 - 180 - g.lon0) * rad * R * k
    const south = (ty: number) => -(Math.atan(Math.sinh(Math.PI * (1 - (2 * ty) / n))) / rad - g.lat0) * rad * R
    for (let tx = x0; tx <= x1; tx++) {
      for (let ty = y0; ty <= y1; ty++) {
        const url = mapbox
          ? `https://api.mapbox.com/v4/mapbox.satellite/${zoom}/${tx}/${ty}@2x.jpg90?access_token=${encodeURIComponent(mapbox)}`
          : `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zoom}/${ty}/${tx}${zoom > 18 ? '?blankTile=false' : ''}`
        out.push({ url, x: west(tx), z: south(ty), w: west(tx + 1) - west(tx), h: south(ty + 1) - south(ty) })
      }
    }
    return out
  }
  return []
}
