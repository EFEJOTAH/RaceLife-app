// Geometría de los tramos: de coordenadas reales a metros, recorrido por las carreteras y notas de copiloto.
// Ejes de Assetto Corsa: x = este, y = arriba, z = sur.
import type { LatLon } from '../lib/geo'
import type { Way } from '../osm/types'

export type XZ = [number, number]

export function projector(origin: LatLon) {
  const kx = 111320 * Math.cos((origin[0] * Math.PI) / 180)
  const kz = 110540
  return {
    to: (p: LatLon): XZ => [(p[1] - origin[1]) * kx, (origin[0] - p[0]) * kz],
    from: ([x, z]: XZ): LatLon => [origin[0] - z / kz, origin[1] + x / kx],
  }
}

/** Cuadrados [sur, oeste, norte, este] de dlat×dlon grados que cubren el recorrido con un margen en metros. */
export function cellsAlong(points: LatLon[], dlat: number, dlon: number, margin: number): [number, number, number, number][] {
  const proj = projector(points[0])
  const cells = new Set<string>()
  for (const p of resample(points.map(proj.to), 40)) {
    for (const dx of [-margin, 0, margin]) {
      for (const dz of [-margin, 0, margin]) {
        const [lat, lon] = proj.from([p[0] + dx, p[1] + dz])
        cells.add(`${Math.floor(lat / dlat)},${Math.floor(lon / dlon)}`)
      }
    }
  }
  return [...cells].map((key) => {
    const [i, j] = key.split(',').map(Number)
    return [i * dlat, j * dlon, (i + 1) * dlat, (j + 1) * dlon]
  })
}

const meters = (a: LatLon, b: LatLon) => Math.hypot((b[0] - a[0]) * 110540, (b[1] - a[1]) * 111320 * Math.cos((a[0] * Math.PI) / 180))

const UNPAVED = /^(unpaved|gravel|fine_gravel|compacted|dirt|ground|earth|mud|sand)$/
const isUnpaved = (tags: Record<string, string>) => UNPAVED.test(tags.surface ?? '') || (tags.highway === 'track' && !tags.surface)

export interface Route {
  points: LatLon[]
  /** ¿La mayor parte del recorrido es de tierra, según OpenStreetMap? */
  unpaved: boolean
}

/** Recorrido más corto por las carreteras pasando por los puntos marcados, en orden. */
export function routeThrough(ways: Way[], waypoints: LatLon[]): Route | undefined {
  const nodes: LatLon[] = []
  const ids = new Map<string, number>()
  const links: { to: number; m: number; dirt: boolean }[][] = []
  const node = (p: LatLon) => {
    const key = `${p[0].toFixed(7)},${p[1].toFixed(7)}`
    let id = ids.get(key)
    if (id === undefined) {
      id = nodes.push(p) - 1
      ids.set(key, id)
      links.push([])
    }
    return id
  }
  for (const w of ways) {
    for (let i = 1; i < w.points.length; i++) {
      const a = node(w.points[i - 1])
      const b = node(w.points[i])
      const m = meters(nodes[a], nodes[b])
      const dirt = isUnpaved(w.tags)
      links[a].push({ to: b, m, dirt })
      links[b].push({ to: a, m, dirt })
    }
  }
  if (nodes.length === 0 || waypoints.length < 2) return undefined

  const nearest = (p: LatLon) => nodes.reduce((best, n, i) => (meters(p, n) < meters(p, nodes[best]) ? i : best), 0)
  const stops = waypoints.map(nearest)
  const points: LatLon[] = [nodes[stops[0]]]
  let dirtM = 0
  let totalM = 0
  for (let s = 1; s < stops.length; s++) {
    const from = stops[s - 1]
    const to = stops[s]
    if (from === to) continue
    const dist = new Map<number, number>([[from, 0]])
    const prev = new Map<number, { node: number; m: number; dirt: boolean }>()
    const heap: [number, number][] = [[0, from]]
    while (heap.length) {
      const [d, n] = pop(heap)
      if (n === to) break
      if (d > (dist.get(n) ?? Infinity)) continue
      for (const l of links[n]) {
        const nd = d + l.m
        if (nd < (dist.get(l.to) ?? Infinity)) {
          dist.set(l.to, nd)
          prev.set(l.to, { node: n, m: l.m, dirt: l.dirt })
          push(heap, [nd, l.to])
        }
      }
    }
    if (!prev.has(to)) return undefined // no hay carretera que una los dos puntos
    const leg: LatLon[] = []
    for (let n = to; n !== from; ) {
      const step = prev.get(n)!
      leg.push(nodes[n])
      totalM += step.m
      if (step.dirt) dirtM += step.m
      n = step.node
    }
    points.push(...leg.reverse())
  }
  return points.length > 1 ? { points, unpaved: dirtM > totalM / 2 } : undefined
}

/** Montículo mínimo por distancia. */
function push(h: [number, number][], item: [number, number]) {
  let i = h.push(item) - 1
  while (i > 0) {
    const up = (i - 1) >> 1
    if (h[up][0] <= item[0]) break
    h[i] = h[up]
    i = up
  }
  h[i] = item
}
function pop(h: [number, number][]): [number, number] {
  const top = h[0]
  const last = h.pop()!
  if (h.length) {
    let i = 0
    for (;;) {
      let c = i * 2 + 1
      if (c >= h.length) break
      if (c + 1 < h.length && h[c + 1][0] < h[c][0]) c++
      if (h[c][0] >= last[0]) break
      h[i] = h[c]
      i = c
    }
    h[i] = last
  }
  return top
}

export function parseGpx(text: string): LatLon[] {
  const out: LatLon[] = []
  for (const m of text.matchAll(/<(?:trkpt|rtept)\b([^>]*)>/g)) {
    const lat = Number(/\blat="([^"]+)"/.exec(m[1])?.[1])
    const lon = Number(/\blon="([^"]+)"/.exec(m[1])?.[1])
    if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) out.push([lat, lon])
  }
  return out
}

/** Puntos cada `step` metros a lo largo de la línea (incluye el último). */
export function resample(line: XZ[], step: number): XZ[] {
  const out: XZ[] = [line[0]]
  let left = step
  for (let i = 1; i < line.length; i++) {
    let [ax, az] = line[i - 1]
    const [bx, bz] = line[i]
    let len = Math.hypot(bx - ax, bz - az)
    while (len >= left) {
      const t = left / len
      ax += (bx - ax) * t
      az += (bz - az) * t
      out.push([ax, az])
      len -= left
      left = step
    }
    left -= len
  }
  const end = line[line.length - 1]
  const last = out[out.length - 1]
  if (Math.hypot(end[0] - last[0], end[1] - last[1]) > 0.5) out.push(end)
  return out
}

/** Media móvil sobre ±`r` vecinos; los extremos usan lo que haya. */
export function smooth(values: number[], r: number): number[] {
  return values.map((_, i) => {
    const k = Math.min(r, i, values.length - 1 - i)
    let sum = 0
    for (let j = i - k; j <= i + k; j++) sum += values[j]
    return sum / (2 * k + 1)
  })
}

/** Radio de la curva en cada punto, con signo (+ izquierda, − derecha); Infinity en recta. */
export function radii(line: XZ[], reach = 4): number[] {
  return line.map((b, i) => {
    const a = line[Math.max(0, i - reach)]
    const c = line[Math.min(line.length - 1, i + reach)]
    const ab: XZ = [b[0] - a[0], b[1] - a[1]]
    const bc: XZ = [c[0] - b[0], c[1] - b[1]]
    const cross = ab[1] * bc[0] - ab[0] * bc[1]
    const area = Math.abs(cross)
    if (area < 1e-6) return Infinity
    const r = (Math.hypot(...ab) * Math.hypot(...bc) * Math.hypot(c[0] - a[0], c[1] - a[1])) / (2 * area)
    return cross > 0 ? r : -r
  })
}

export interface Note {
  /** Metros desde la salida hasta la entrada de la curva. */
  at: number
  text: string
  /** 1 izquierda, -1 derecha. */
  side: number
  /** 'horquilla' o de '1' (lenta) a '6' (rápida). */
  grade: string
}

const GRADES: [number, string][] = [[14, 'horquilla'], [22, '1'], [32, '2'], [48, '3'], [70, '4'], [100, '5'], [160, '6']]

/** Notas al estilo rally: «120, derecha 3». El número es más alto cuanto más rápida es la curva. */
export function paceNotes(line: XZ[], step: number): Note[] {
  const r = radii(line)
  const notes: Note[] = []
  let end = 0
  for (let i = 0; i < line.length; i++) {
    if (Math.abs(r[i]) >= 160) continue
    const side = Math.sign(r[i])
    let j = i
    let tight = Math.abs(r[i])
    while (j + 1 < line.length && Math.sign(r[j + 1]) === side && Math.abs(r[j + 1]) < 160) tight = Math.min(tight, Math.abs(r[++j]))
    const grade = GRADES.find(([max]) => tight < max)![1]
    if ((j - i) * step >= 6) {
      const straight = Math.round(((i - end) * step) / 10) * 10
      const dir = side > 0 ? 'izquierda' : 'derecha'
      const long = (j - i) * step > 60 ? ' larga' : ''
      notes.push({ at: Math.round(i * step), side, grade, text: `${straight >= 40 ? `${straight}, ` : ''}${dir} ${grade}${long}` })
      end = j
    }
    i = j
  }
  return notes
}
