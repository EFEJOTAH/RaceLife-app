// De los datos reales a objetos con volumen: casas (paredes, puerta y tejado), vallas, muros, quitamiedos, setos,
// postes y árboles. Sirve igual para Assetto Corsa (mallas) y para AC Rally (mallas y cajas de colisión).
// Coordenadas: x = este, y = arriba, z = sur.
import type { LatLon } from '../lib/geo'
import type { XZ } from './geo'
import type { Scenery } from './scenery'

export type PropKind = 'stone' | 'plaster' | 'ochre' | 'door' | 'roof' | 'fence' | 'stonewall' | 'rail' | 'hedge' | 'pole' | 'trunk' | 'crown'
type V = [number, number, number]
/** Caja de colisión: `yaw` gira alrededor de y; size = largo, alto, grueso. */
export interface Box {
  center: V
  yaw: number
  size: V
}
export interface Prop {
  kind: PropKind
  pos: number[]
  nor: number[]
  uv: number[]
  idx: number[]
  /** Material propio (la foto aérea en los tejados). */
  material?: number
  /** Solo lo sólido lleva cajas. */
  boxes: Box[]
}
export interface Ground {
  to: (p: LatLon) => XZ
  height: (x: number, z: number) => number
  /** Distancia al eje de la carretera y medio ancho que tiene allí. */
  road: (x: number, z: number) => { dist: number; half: number }
  /** Material y coordenadas de la foto aérea en el trozo de terreno que contiene el punto. */
  photo?: (x: number, z: number) => { material: number; uv: (x: number, z: number) => [number, number] } | undefined
  /** Contraventanas de verdad, para donde las paredes no llevan ventanas pintadas (AC Rally). */
  shutters?: boolean
}

const MAX_TREES = 5000
const empty = (kind: PropKind, material?: number): Prop => ({ kind, pos: [], nor: [], uv: [], idx: [], boxes: [], material })

/** Triángulo visto de frente en sentido antihorario; la normal sale de él. */
function tri(p: Prop, a: V, b: V, c: V, ta: XZ, tb: XZ, tc: XZ) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
  const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
  const len = Math.hypot(...n)
  if (len < 1e-6) return
  const at = p.pos.length / 3
  for (const v of [a, b, c]) p.pos.push(...v)
  for (let i = 0; i < 3; i++) p.nor.push(n[0] / len, n[1] / len, n[2] / len)
  p.uv.push(...ta, ...tb, ...tc)
  p.idx.push(at, at + 1, at + 2)
}
function quad(p: Prop, a: V, b: V, c: V, d: V, u0: number, v0: number, u1: number, v1: number) {
  tri(p, a, b, c, [u0, v1], [u1, v1], [u1, v0])
  tri(p, a, c, d, [u0, v1], [u1, v0], [u0, v0])
}
/** Panel vertical de p a q (la cara mira a la izquierda del avance según `outward`). v: 0 arriba, 1 abajo. */
const panel = (m: Prop, p: XZ, q: XZ, y0: number, y1: number, z0: number, z1: number, u0: number, u1: number, v0 = 0, v1 = 1) =>
  quad(m, [p[0], y0, p[1]], [q[0], z0, q[1]], [q[0], z1, q[1]], [p[0], y1, p[1]], u0, v0, u1, v1)
/** El mismo panel visto por las dos caras. */
function twoSided(m: Prop, p: XZ, q: XZ, y0: number, y1: number, z0: number, z1: number, u0: number, u1: number) {
  panel(m, p, q, y0, y1, z0, z1, u0, u1)
  panel(m, q, p, z0, z1, y0, y1, u1, u0)
}
const boxAlong = (p: XZ, q: XZ, y0: number, y1: number, thick: number): Box => ({
  center: [(p[0] + q[0]) / 2, (y0 + y1) / 2, (p[1] + q[1]) / 2],
  yaw: Math.atan2(-(q[1] - p[1]), q[0] - p[0]),
  size: [Math.hypot(q[0] - p[0], q[1] - p[1]), y1 - y0, thick],
})

const cross = (a: XZ, b: XZ, c: XZ) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
const area = (ring: XZ[]) => ring.reduce((s, [x, z], i) => s + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * z, 0) / 2

export function inside([x, z]: XZ, ring: XZ[]): boolean {
  let hit = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = [ring[i], ring[j]]
    if (a[1] > z !== b[1] > z && x < a[0] + ((z - a[1]) / (b[1] - a[1])) * (b[0] - a[0])) hit = !hit
  }
  return hit
}

/** Contorno sin puntos repetidos y girado de forma que el triángulo (a, b, c) convexo mire hacia arriba. */
export function cleanRing(ring: XZ[]): XZ[] | undefined {
  const out = ring.filter((p, i) => {
    const q = ring[(i + 1) % ring.length]
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.2
  })
  if (out.length < 3 || Math.abs(area(out)) < 4) return undefined
  return area(out) < 0 ? out : out.reverse()
}

/** Triángulos de un polígono cualquiera (recorte de orejas) para un contorno de `cleanRing`. */
export function triangulate(ring: XZ[]): [number, number, number][] {
  const left = ring.map((_, i) => i)
  const out: [number, number, number][] = []
  while (left.length > 3) {
    const ear = left.findIndex((b, i) => {
      const a = left[(i + left.length - 1) % left.length]
      const c = left[(i + 1) % left.length]
      const [A, B, C] = [ring[a], ring[b], ring[c]]
      return cross(A, B, C) < 0 && !left.some((k) => k !== a && k !== b && k !== c && cross(A, B, ring[k]) <= 0 && cross(B, C, ring[k]) <= 0 && cross(C, A, ring[k]) <= 0)
    })
    if (ear < 0) break // contorno que se cruza consigo mismo: se deja a medias
    out.push([left[(ear + left.length - 1) % left.length], left[ear], left[(ear + 1) % left.length]])
    left.splice(ear, 1)
  }
  if (left.length === 3) out.push([left[0], left[1], left[2]])
  return out
}

const hash = (x: number, z: number) => Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1

function house(ring: XZ[], floors: number, g: Ground): Prop[] {
  const n = ring.length
  const centre: XZ = [ring.reduce((s, p) => s + p[0], 0) / n, ring.reduce((s, p) => s + p[1], 0) / n]
  const ys = ring.map((p) => g.height(p[0], p[1]))
  const base = Math.min(...ys) - 0.6
  const floor = Math.max(...ys)
  const top = floor + floors * 3 + 0.2
  // no se ve la fachada desde el aire: el acabado sale de la posición, para que sea siempre el mismo
  const walls = empty((['stone', 'plaster', 'ochre'] as const)[Math.floor(hash(...centre) * 3)])
  const door = empty('door')
  const photo = g.photo?.(...centre)
  const roof = empty('roof', photo?.material)
  const uv = (p: XZ): XZ => (photo ? photo.uv(p[0], p[1]) : [p[0] / 3, p[1] / 3])

  let longest = 0
  const length = (i: number) => Math.hypot(ring[(i + 1) % n][0] - ring[i][0], ring[(i + 1) % n][1] - ring[i][1])
  for (let i = 0; i < n; i++) {
    const p = ring[i]
    const q = ring[(i + 1) % n]
    const len = length(i)
    if (len > length(longest)) longest = i
    // una ventana cada 4 m; en los paños cortos, solo pared (el borde izquierdo de la textura)
    const bays = len < 2.4 ? 0.2 : Math.max(1, Math.round(len / 4))
    panel(walls, p, q, base, top, base, top, 0, bays, (floor - top) / 3, (floor - base) / 3)
    walls.boxes.push(boxAlong(p, q, base, top, 0.25))
    if (!g.shutters || len < 2.4) continue
    const d: XZ = [(q[0] - p[0]) / len, (q[1] - p[1]) / len]
    const at = (t: number): XZ => [p[0] + d[0] * t - d[1] * 0.04, p[1] + d[1] * t + d[0] * 0.04]
    for (let f = 0; f < floors; f++) {
      for (let b = 0; b < bays; b++) {
        const mid = ((b + 0.5) / bays) * len
        const y = floor + f * 3 + 1
        panel(door, at(mid - 0.45), at(mid + 0.45), y, y + 1.2, y, y + 1.2, 0, 1)
      }
    }
  }
  if (length(longest) > 3) {
    const p = ring[longest]
    const q = ring[(longest + 1) % n]
    const d: XZ = [(q[0] - p[0]) / length(longest), (q[1] - p[1]) / length(longest)]
    const off: XZ = [-d[1] * 0.04, d[0] * 0.04]
    const at = (t: number): XZ => [p[0] + d[0] * t + off[0], p[1] + d[1] * t + off[1]]
    const y = g.height(...at(1.2))
    panel(door, at(0.7), at(1.8), y, y + 2.1, y, y + 2.1, 0, 1)
    // con su caja: en AC Rally lo que no choca no se dibuja
    door.boxes.push(boxAlong(at(0.7), at(1.8), y, y + 2.1, 0.06))
  }

  const convex = ring.every((p, i) => cross(p, ring[(i + 1) % n], ring[(i + 2) % n]) <= 0.01)
  const rise = Math.min(1.8, Math.sqrt(Math.abs(area(ring))) * 0.25)
  const eave = (p: XZ): V => [p[0], top, p[1]]
  if (n === 4 && convex) {
    // a dos aguas, con el caballete a lo largo
    const s = length(0) + length(2) < length(1) + length(3) ? 0 : 1
    const [a, b, c, d] = [0, 1, 2, 3].map((k) => ring[(k + s) % 4])
    const m1: XZ = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    const m2: XZ = [(c[0] + d[0]) / 2, (c[1] + d[1]) / 2]
    const r1: V = [m1[0], top + rise, m1[1]]
    const r2: V = [m2[0], top + rise, m2[1]]
    tri(roof, eave(b), eave(c), r2, uv(b), uv(c), uv(m2))
    tri(roof, eave(b), r2, r1, uv(b), uv(m2), uv(m1))
    tri(roof, eave(d), eave(a), r1, uv(d), uv(a), uv(m1))
    tri(roof, eave(d), r1, r2, uv(d), uv(m1), uv(m2))
    tri(walls, eave(a), eave(b), r1, [0, 0], [0.2, 0], [0.1, -rise / 3])
    tri(walls, eave(c), eave(d), r2, [0, 0], [0.2, 0], [0.1, -rise / 3])
  } else if (ring.every((p, i) => cross(centre, p, ring[(i + 1) % n]) < 0)) {
    // a varias aguas: todos los paños suben al centro
    const peak: V = [centre[0], top + rise, centre[1]]
    for (let i = 0; i < n; i++) tri(roof, eave(ring[i]), eave(ring[(i + 1) % n]), peak, uv(ring[i]), uv(ring[(i + 1) % n]), uv(centre))
  } else {
    for (const [a, b, c] of triangulate(ring)) tri(roof, eave(ring[a]), eave(ring[b]), eave(ring[c]), uv(ring[a]), uv(ring[b]), uv(ring[c]))
  }
  roof.boxes.push({ center: [centre[0], top - 0.3, centre[1]], yaw: 0, size: [0.3, 0.3, 0.3] })
  return [walls, door, roof]
}

const BARRIER = {
  fence: { kind: 'fence', height: 1.2, thick: 0.1 },
  wall: { kind: 'stonewall', height: 1.3, thick: 0.4 },
  guard_rail: { kind: 'rail', height: 0.8, thick: 0.15 },
  hedge: { kind: 'hedge', height: 1.4, thick: 0.7 },
} as const

function barrier(line: XZ[], type: keyof typeof BARRIER, g: Ground): Prop[] {
  const { kind, height, thick } = BARRIER[type]
  const out: Prop[] = []
  let prop = empty(kind)
  let u = 0
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1]
    const [bx, bz] = line[i]
    const len = Math.hypot(bx - ax, bz - az)
    if (len < 0.3) continue
    const steps = Math.ceil(len / 4)
    for (let k = 0; k < steps; k++) {
      const p: XZ = [ax + ((bx - ax) * k) / steps, az + ((bz - az) * k) / steps]
      const q: XZ = [ax + ((bx - ax) * (k + 1)) / steps, az + ((bz - az) * (k + 1)) / steps]
      const step = len / steps
      const road = g.road((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
      // lo que cruza la carretera (cancelas, errores del mapa) no se pone
      if (road.dist < road.half + thick / 2 + 0.2) continue
      const [y0, y1] = [g.height(...p), g.height(...q)]
      const u1 = u + step / 2
      if (kind === 'fence' || kind === 'rail') twoSided(prop, p, q, y0 - 0.1, y0 + height, y1 - 0.1, y1 + height, u, u1)
      else {
        const side: XZ = [(-(q[1] - p[1]) / step) * (thick / 2), ((q[0] - p[0]) / step) * (thick / 2)]
        const shift = (v: XZ, s: number): XZ => [v[0] + side[0] * s, v[1] + side[1] * s]
        panel(prop, shift(p, 1), shift(q, 1), y0 - 0.3, y0 + height, y1 - 0.3, y1 + height, u, u1)
        panel(prop, shift(q, -1), shift(p, -1), y1 - 0.3, y1 + height, y0 - 0.3, y0 + height, u1, u)
        const at = (v: XZ, s: number, y: number): V => {
          const w = shift(v, s)
          return [w[0], y, w[1]]
        }
        quad(prop, at(p, 1, y0 + height), at(q, 1, y1 + height), at(q, -1, y1 + height), at(p, -1, y0 + height), u, 0, u1, 0.3)
      }
      prop.boxes.push(boxAlong(p, q, Math.min(y0, y1) - 0.2, Math.max(y0, y1) + height, thick))
      u = u1
      if (prop.boxes.length === 10) {
        out.push(prop)
        prop = empty(kind)
      }
    }
  }
  if (prop.boxes.length) out.push(prop)
  return out
}

function column(kind: PropKind, [x, z]: XZ, y0: number, y1: number, radius: number): Prop {
  const p = empty(kind)
  const at = (i: number): XZ => [x + Math.cos((-i * Math.PI) / 2) * radius, z + Math.sin((-i * Math.PI) / 2) * radius]
  for (let i = 0; i < 4; i++) panel(p, at(i), at(i + 1), y0, y1, y0, y1, i / 4, (i + 1) / 4, 0, (y1 - y0) / 2)
  p.boxes.push({ center: [x, (y0 + y1) / 2, z], yaw: 0, size: [radius * 1.6, y1 - y0, radius * 1.6] })
  return p
}

function tree(at: XZ, g: Ground): Prop[] {
  const [x, z] = at
  const y = g.height(x, z)
  const h = 4.5 + hash(x, z) * 4.5
  const r = h * 0.34
  const crown = empty('crown')
  const turn = hash(z, x) * Math.PI
  for (let i = 0; i < 3; i++) {
    const a = turn + (i * Math.PI) / 3
    const d: XZ = [Math.cos(a) * r, Math.sin(a) * r]
    twoSided(crown, [x - d[0], z - d[1]], [x + d[0], z + d[1]], y + h * 0.2, y + h, y + h * 0.2, y + h, 0, 1)
  }
  crown.boxes.push({ center: [x, y + h * 0.65, z], yaw: 0, size: [0.2, 0.2, 0.2] })
  return [column('trunk', at, y - 0.3, y + h * 0.45, 0.2), crown]
}

/** Árboles de los bosques y huertas: uno cada 6 m, a menos de 70 m de la carretera. */
function woodTrees(ring: XZ[], g: Ground): XZ[] {
  const xs = ring.map((p) => p[0])
  const zs = ring.map((p) => p[1])
  const out: XZ[] = []
  for (let x = Math.min(...xs); x < Math.max(...xs); x += 6) {
    for (let z = Math.min(...zs); z < Math.max(...zs); z += 6) {
      const p: XZ = [x + (hash(x, z) - 0.5) * 4, z + (hash(z, x) - 0.5) * 4]
      if (g.road(...p).dist < 70 && inside(p, ring)) out.push(p)
    }
  }
  return out
}

export function buildProps(scenery: Scenery, g: Ground): Prop[] {
  const out: Prop[] = []
  const rings: XZ[][] = []
  for (const b of scenery.buildings) {
    const ring = cleanRing(b.ring.map(g.to))
    // solo lo que está cerca de la carretera, y nada que la invada
    if (!ring || ring.every((p) => g.road(...p).dist > 140)) continue
    const blocks = ring.some((p, i) => {
      const q = ring[(i + 1) % ring.length]
      const steps = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1])) || 1
      return Array.from({ length: steps }, (_, k) => k / steps).some((t) => {
        const road = g.road(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)
        return road.dist < road.half + 0.1
      })
    })
    if (blocks) continue
    rings.push(ring)
    out.push(...house(ring, b.floors, g))
  }
  for (const b of scenery.barriers) out.push(...barrier(b.line.map(g.to), b.kind, g))
  for (const p of scenery.poles.map(g.to)) {
    const road = g.road(...p)
    if (road.dist > road.half + 0.6 && road.dist < 140) out.push(column('pole', p, g.height(...p) - 0.3, g.height(...p) + 7, 0.14))
  }

  // árboles: los del mapa, los de los bosques y los vistos en la foto, sin repetir y nunca sobre casas ni carretera
  const found: XZ[] = scenery.trees.map(g.to)
  for (const w of scenery.woods) found.push(...woodTrees(w.map(g.to), g))
  const taken = new Set<string>()
  const trees = found.flatMap((p) => {
    const key = `${Math.round(p[0] / 4)},${Math.round(p[1] / 4)}`
    const road = g.road(...p)
    if (taken.has(key) || road.dist < road.half + 1.5 || road.dist > 120 || rings.some((r) => inside(p, r))) return []
    taken.add(key)
    return [{ p, dist: road.dist }]
  })
  // si hay demasiados se quedan los más cercanos, que son los que se ven
  for (const t of trees.sort((a, b) => a.dist - b.dist).slice(0, MAX_TREES)) out.push(...tree(t.p, g))
  return out.filter((p) => p.idx.length > 0)
}
