// Saca de todo el asfalto de un circuito (OpenStreetMap) la variante que se ha conducido: coloca la vuelta donde mejor
// le cae y devuelve el trazado real por el que pasa. Sirve cuando el trazado guardado es de otra variante (Indy frente a GP).
import type { LapProfile } from './profile'

type Pt = [number, number]
const R = 6378137
const RAD = Math.PI / 180
const CELL = 4
/** lo más lejos del asfalto que puede quedar la vuelta, de media, para darla por encajada */
const MAX_MEAN_M = 12
const FAR_M = 60

export function traceFromRoads(lap: Pick<LapProfile, 'x' | 'z'>, roads: Pt[][], maxCells = 4e6): Pt[] | undefined {
  const first = roads[0]?.[0]
  if (!first || lap.x.length < 20) return undefined
  const [lat0, lon0] = first
  const kx = RAD * R * Math.cos(lat0 * RAD), ky = -RAD * R
  const road: Pt[] = []
  for (const way of roads) {
    for (let i = 1; i < way.length; i++) {
      const a: Pt = [(way[i - 1][1] - lon0) * kx, (way[i - 1][0] - lat0) * ky], b: Pt = [(way[i][1] - lon0) * kx, (way[i][0] - lat0) * ky]
      const parts = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2))
      for (let j = 0; j <= parts; j++) road.push([a[0] + ((b[0] - a[0]) * j) / parts, a[1] + ((b[1] - a[1]) * j) / parts])
    }
  }
  if (!road.length) return undefined
  const minX = road.reduce((m, p) => Math.min(m, p[0]), Infinity) - FAR_M, minY = road.reduce((m, p) => Math.min(m, p[1]), Infinity) - FAR_M
  const W = Math.ceil((road.reduce((m, p) => Math.max(m, p[0]), -Infinity) + FAR_M - minX) / CELL)
  const H = Math.ceil((road.reduce((m, p) => Math.max(m, p[1]), -Infinity) + FAR_M - minY) / CELL)
  if (W * H > maxCells) return undefined
  // en cada casilla, a cuántos metros está el asfalto y qué punto es
  const dist = new Float32Array(W * H).fill(FAR_M), who = new Int32Array(W * H).fill(-1)
  const reach = Math.ceil(FAR_M / CELL)
  road.forEach(([x, y], n) => {
    const cx = Math.floor((x - minX) / CELL), cy = Math.floor((y - minY) / CELL)
    for (let j = Math.max(0, cy - reach); j <= Math.min(H - 1, cy + reach); j++) {
      for (let i = Math.max(0, cx - reach); i <= Math.min(W - 1, cx + reach); i++) {
        const d = Math.hypot(minX + (i + 0.5) * CELL - x, minY + (j + 0.5) * CELL - y)
        if (d < dist[j * W + i]) { dist[j * W + i] = d; who[j * W + i] = n }
      }
    }
  })
  const cell = (x: number, y: number) => {
    const i = Math.floor((x - minX) / CELL), j = Math.floor((y - minY) / CELL)
    return i < 0 || j < 0 || i >= W || j >= H ? -1 : j * W + i
  }
  const step = Math.max(1, Math.floor(lap.x.length / 90))
  const idx = Array.from({ length: Math.ceil(lap.x.length / step) }, (_, k) => k * step)
  const poses: { cost: number; m: number; a: number; tx: number; ty: number }[] = []
  // la vuelta pasa por el asfalto, así que solo se prueba a clavar un punto suyo (el más céntrico) sobre él, cada 10 m
  const anchors = [...new Map(road.map((p) => [`${Math.round(p[0] / 10)},${Math.round(p[1] / 10)}`, p] as const)).values()]
  const midX = idx.reduce((v, k) => v + lap.x[k], 0) / idx.length, midZ = idx.reduce((v, k) => v + lap.z[k], 0) / idx.length
  let pin = 0
  idx.forEach((k, n) => { if (Math.hypot(lap.x[k] - midX, lap.z[k] - midZ) < Math.hypot(lap.x[idx[pin]] - midX, lap.z[idx[pin]] - midZ)) pin = n })
  for (const m of [1, -1]) {
    for (let deg = 0; deg < 360; deg++) {
      const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD)
      const p = idx.map((k): Pt => [c * lap.x[k] - s * lap.z[k] * m, s * lap.x[k] + c * lap.z[k] * m])
      let best = { cost: Infinity, m, a: deg * RAD, tx: 0, ty: 0 }
      for (const [ax, ay] of anchors) {
        const tx = ax - p[pin][0], ty = ay - p[pin][1]
        let sum = 0
        const stop = Math.min(best.cost, 2.5 * MAX_MEAN_M) * p.length // más lejos que esto no sirve: se descarta antes
        for (let k = 0; k < p.length && sum < stop; k++) {
          const q = cell(p[k][0] + tx, p[k][1] + ty)
          sum += q < 0 ? FAR_M : dist[q]
        }
        if (sum < stop) best = { cost: sum / p.length, m, a: deg * RAD, tx, ty }
      }
      if (best.cost < Infinity) poses.push(best)
    }
  }
  poses.sort((a, b) => a.cost - b.cost)
  let found: { err: number; pts: Pt[] } | undefined
  for (const pose of poses.slice(0, 8)) {
    let c = Math.cos(pose.a), d = Math.sin(pose.a), { tx, ty } = pose
    const src = idx.map((k): Pt => [lap.x[k], lap.z[k] * pose.m])
    for (let it = 0; it < 15; it++) {
      let sx = 0, sy = 0, dx = 0, dy = 0, n = 0
      const pairs: [Pt, Pt][] = []
      for (const q of src) {
        const at = cell(tx + c * q[0] - d * q[1], ty + d * q[0] + c * q[1])
        if (at < 0 || who[at] < 0) continue
        const r = road[who[at]]
        pairs.push([q, r])
        sx += q[0]; sy += q[1]; dx += r[0]; dy += r[1]; n++
      }
      if (n < 10) break
      sx /= n; sy /= n; dx /= n; dy /= n
      let re = 0, im = 0
      for (const [q, r] of pairs) {
        re += (q[0] - sx) * (r[0] - dx) + (q[1] - sy) * (r[1] - dy)
        im += (q[0] - sx) * (r[1] - dy) - (q[1] - sy) * (r[0] - dx)
      }
      // los juegos van en metros: solo se gira y se mueve
      const h = Math.hypot(re, im) || 1
      c = re / h; d = im / h
      tx = dx - c * sx + d * sy; ty = dy - d * sx - c * sy
    }
    let err = 0
    const pts = lap.x.map((x, k): Pt => {
      const z = lap.z[k] * pose.m, p: Pt = [tx + c * x - d * z, ty + d * x + c * z]
      const at = cell(p[0], p[1])
      err += at < 0 ? FAR_M : dist[at]
      return at < 0 || who[at] < 0 ? p : road[who[at]]
    })
    err /= lap.x.length
    if (!found || err < found.err) found = { err, pts }
  }
  if (!found || found.err > MAX_MEAN_M) return undefined
  return found.pts.map(([x, y]): Pt => [lat0 + y / ky, lon0 + x / kx])
}
