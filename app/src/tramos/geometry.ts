// La geometría común a Assetto Corsa y a AC Rally: carretera, arcenes, terreno y lo que hay alrededor.
import type { LatLon } from '../lib/geo'
import { projector, resample, smooth, type XZ } from './geo'
import type { Kn5, Mesh } from './kn5'
import { buildProps, cleanRing, type Prop, type PropKind } from './props'
import type { Scenery } from './scenery'

export interface StageInput {
  id: string
  name: string
  points: LatLon[]
  /** Ancho de la carretera en metros. */
  width: number
  unpaved: boolean
  /** Altitud del terreno en metros. */
  heightAt: (p: LatLon) => number
  /** Foto aérea de un cuadrado [norte, oeste, sur, este]; sin foto se usa textura genérica. */
  photo?: (bounds: [number, number, number, number]) => Promise<Uint8Array | undefined>
  textures: { road: Uint8Array; verge: Uint8Array; ground: Uint8Array; gate: Uint8Array; props?: Record<PropKind, Uint8Array> }
  /** Casas, vallas, árboles… de verdad; sin ellos el tramo sale pelado. */
  scenery?: Scenery
  /** Contraventanas con volumen (AC Rally: sus materiales de pared no traen ventanas). */
  shutters?: boolean
  progress?: (done: number, total: number) => void
}

/** Metros entre puntos de la carretera. */
export const STEP = 3
const CELL = 6
const CELLS = 32
const CHUNK = CELL * CELLS
const CORRIDOR = 130
const BLEND = 45
/** Entre casas la carretera se estrecha, hasta aquí como mucho (medio ancho). */
const MIN_HALF = 2.1
export const [ROAD, VERGE, GROUND, GATE] = [0, 1, 2, 3]

const lerp = (a: number, b: number, t: number) => a + (b - a) * t

export const emptyMesh = (name: string, material: number): Mesh => ({ name, pos: [], nor: [], uv: [], idx: [], material })
export function vertex(m: Mesh, p: number[], n: number[], u: number, v: number) {
  m.pos.push(...p)
  m.nor.push(...n)
  m.uv.push(u, v)
  return m.pos.length / 3 - 1
}

type Frame = (i: number) => { f: XZ; l: XZ }
type Each = (x: number, z: number, reach: number, fn: (k: number) => void) => void
type Proj = ReturnType<typeof projector>

/** Vector hacia delante y hacia la izquierda en cada punto de la línea. */
const framesOf = (line: XZ[]): Frame => (i) => {
  const a = line[Math.max(0, i - 1)]
  const b = line[Math.min(line.length - 1, i + 1)]
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
  const f: XZ = [(b[0] - a[0]) / d, (b[1] - a[1]) / d]
  return { f, l: [f[1], -f[0]] }
}

/** Los puntos de la línea por celdas: recorre los que caen a `reach` celdas o menos de un sitio. */
function gridOf(line: XZ[]): Each {
  const cells = new Map<number, number[]>()
  // un tramo mide 30 km como mucho: menos de 700 celdas a cada lado
  const key = (i: number, j: number) => i * 4096 + j
  line.forEach(([x, z], k) => {
    const at = key(Math.floor(x / BLEND), Math.floor(z / BLEND))
    const list = cells.get(at)
    if (list) list.push(k)
    else cells.set(at, [k])
  })
  return (x, z, reach, fn) => {
    const bx = Math.floor(x / BLEND)
    const bz = Math.floor(z / BLEND)
    for (let i = bx - reach; i <= bx + reach; i++) for (let j = bz - reach; j <= bz + reach; j++) cells.get(key(i, j))?.forEach(fn)
  }
}

/** Medio ancho en cada punto: menos donde las casas de verdad están más juntas que la carretera pedida. */
function halfWidths(line: XZ[], half: number, houses: XZ[][], frame: Frame, each: Each): number[] {
  const tight = line.map(() => half)
  const floor = Math.min(half, MIN_HALF)
  const squeeze = (x: number, z: number) => each(x, z, 1, (k) => {
    const { f, l } = frame(k)
    const [dx, dz] = [x - line[k][0], z - line[k][1]]
    const across = Math.abs(dx * l[0] + dz * l[1])
    if (Math.abs(dx * f[0] + dz * f[1]) < 2.5 && across < tight[k] + 0.4) tight[k] = Math.max(floor, across - 0.4)
  })
  for (const ring of houses) {
    ring.forEach((p, n) => {
      const q = ring[(n + 1) % ring.length]
      const steps = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]))
      for (let s = 0; s < steps; s++) squeeze(p[0] + ((q[0] - p[0]) * s) / steps, p[1] + ((q[1] - p[1]) * s) / steps)
    })
  }
  return tight.map((w, i) => Math.min(w, tight[i - 1] ?? w, tight[i + 1] ?? w))
}

/** Distancia al eje (a los trozos, no solo a los puntos) y medio ancho allí; más allá de 180 m no se mira. */
const roadFinder = (line: XZ[], halfAt: number[], half: number, each: Each) => (x: number, z: number) => {
  let near = -1
  let dist = Infinity
  for (const reach of [1, 4]) {
    each(x, z, reach, (k) => {
      const d = Math.hypot(line[k][0] - x, line[k][1] - z)
      if (d < dist) [near, dist] = [k, d]
    })
    if (dist < BLEND) break
  }
  if (near < 0) return { dist: Infinity, half }
  for (const k of [near - 1, near]) {
    const a = line[k]
    const b = line[k + 1]
    if (!a || !b) continue
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]]
    const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)))
    dist = Math.min(dist, Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z))
  }
  return { dist, half: halfAt[near] }
}

/** La altura del suelo: la del terreno, rebajada junto a la carretera para que nunca asome por encima. */
function groundHeight(line: XZ[], roadY: number[], half: number, each: Each, terrain: (x: number, z: number) => number) {
  const flat = half + CELL * 1.5
  return (x: number, z: number) => {
    let near = Infinity
    let nearY = 0
    let under = Infinity
    each(x, z, 1, (k) => {
      const d = Math.hypot(line[k][0] - x, line[k][1] - z)
      if (d < near) [near, nearY] = [d, roadY[k]]
      if (d <= flat) under = Math.min(under, roadY[k])
    })
    if (under < Infinity) return under - 0.35
    return near < BLEND ? lerp(nearY - 0.35, terrain(x, z), (near - flat) / (BLEND - flat)) : terrain(x, z)
  }
}

/** Carretera y arcenes, en trozos de 300 puntos. */
function roadMeshes(input: StageInput, line: XZ[], roadY: number[], halfAt: number[], frame: Frame): Mesh[] {
  // el nombre no puede llevar dos firmes a la vez: con «1DIRT_road» Assetto Corsa dudaba entre tierra y asfalto
  const roadName = input.unpaved ? '1DIRT_tramo' : '1ROAD_tramo'
  // con foto aérea el arcén es estrecho, para que se vea lo que de verdad hay al lado (aceras, huertas)
  const verge = input.photo ? 2.5 : 7
  const meshes: Mesh[] = []
  for (let from = 0; from < line.length - 1; from += 300) {
    const to = Math.min(line.length - 1, from + 300)
    const road = emptyMesh(`${roadName}_${from}`, ROAD)
    const left = emptyMesh(`1GRASS_vergeL_${from}`, VERGE)
    const right = emptyMesh(`1GRASS_vergeR_${from}`, VERGE)
    for (let i = from; i <= to; i++) {
      const { l } = frame(i)
      const v = (i * STEP) / input.width
      const w = halfAt[i]
      const put = (m: Mesh, off: number, dy: number, u: number) => vertex(m, [line[i][0] + l[0] * off, roadY[i] + dy, line[i][1] + l[1] * off], [0, 1, 0], u, v)
      put(road, w, 0, 0)
      put(road, -w, 0, 1)
      // arcén izquierdo (de fuera adentro) y derecho (de dentro afuera)
      put(left, w + verge, -0.45, 0)
      put(left, w, -0.01, 1)
      put(right, -w, -0.01, 0)
      put(right, -w - verge, -0.45, 1)
    }
    for (const m of [road, left, right]) {
      for (let k = 0; k < to - from; k++) {
        const a = k * 2
        m.idx.push(a, a + 1, a + 3, a, a + 3, a + 2)
      }
      meshes.push(m)
    }
  }
  return meshes
}

/** Los cuadrados de terreno que caen cerca de la carretera. */
function chunksNear(line: XZ[]): [number, number][] {
  const chunks = new Map<string, [number, number]>()
  for (const [x, z] of line) {
    for (let cx = Math.floor((x - CORRIDOR) / CHUNK); cx <= Math.floor((x + CORRIDOR) / CHUNK); cx++) {
      for (let cz = Math.floor((z - CORRIDOR) / CHUNK); cz <= Math.floor((z + CORRIDOR) / CHUNK); cz++) chunks.set(`${cx},${cz}`, [cx, cz])
    }
  }
  return [...chunks.values()]
}

/** Un cuadrado de terreno; con foto, la foto lo cubre entero, y sin ella la textura se repite cada 8 m. */
function terrainMesh(name: string, x0: number, z0: number, material: number, photo: boolean, groundY: (x: number, z: number) => number): Mesh {
  // una fila de más por cada lado, para la inclinación de los bordes
  const ys: number[] = []
  for (let j = -1; j <= CELLS + 1; j++) for (let i = -1; i <= CELLS + 1; i++) ys.push(groundY(x0 + i * CELL, z0 + j * CELL))
  const y = (i: number, j: number) => ys[(j + 1) * (CELLS + 3) + i + 1]
  const mesh = emptyMesh(name, material)
  for (let j = 0; j <= CELLS; j++) {
    for (let i = 0; i <= CELLS; i++) {
      const n = [-(y(i + 1, j) - y(i - 1, j)) / (2 * CELL), 1, -(y(i, j + 1) - y(i, j - 1)) / (2 * CELL)]
      const len = Math.hypot(...n)
      const x = x0 + i * CELL
      const z = z0 + j * CELL
      vertex(mesh, [x, y(i, j), z], n.map((c) => c / len), photo ? i / CELLS : x / 8, photo ? j / CELLS : z / 8)
    }
  }
  for (let j = 0; j < CELLS; j++) {
    for (let i = 0; i < CELLS; i++) {
      const a = j * (CELLS + 1) + i
      const c = a + CELLS + 1
      mesh.idx.push(a, c, c + 1, a, c + 1, a + 1)
    }
  }
  return mesh
}

function lineOf(points: LatLon[], proj: Proj): XZ[] {
  const line = resample(points.map(proj.to), STEP)
  const total = (line.length - 1) * STEP
  if (total < 200) throw new Error('El tramo es demasiado corto: necesita al menos 200 m.')
  if (total > 30_000) throw new Error('El tramo es demasiado largo: como mucho 30 km.')
  return line
}

export async function stageGeometry(input: StageInput) {
  const origin = input.points[0]
  const proj = projector(origin)
  const line = lineOf(input.points, proj)
  const half = input.width / 2
  const roadY = smooth(smooth(line.map((p) => input.heightAt(proj.from(p))), 8), 8)
  const frame = framesOf(line)
  const each = gridOf(line)
  const houses = (input.scenery?.buildings ?? []).flatMap((b) => {
    const ring = cleanRing(b.ring.map(proj.to))
    return ring ? [ring] : []
  })
  const halfAt = halfWidths(line, half, houses, frame, each)
  const groundY = groundHeight(line, roadY, half, each, (x, z) => input.heightAt(proj.from([x, z])))

  const textures: Kn5['textures'] = (['road', 'verge', 'ground', 'gate'] as const).map((name) => ({ name: `${name}.png`, data: input.textures[name] }))
  const materials: Kn5['materials'] = textures.map((t) => ({ name: t.name.replace('.png', ''), texture: t.name }))
  const meshes = roadMeshes(input, line, roadY, halfAt, frame)

  const chunks = chunksNear(line)
  const photos = new Map<string, number>()
  for (const [n, [cx, cz]] of chunks.entries()) {
    input.progress?.(n + 1, chunks.length)
    const [x0, z0] = [cx * CHUNK, cz * CHUNK]
    const [north, west] = proj.from([x0, z0])
    const [south, east] = proj.from([x0 + CHUNK, z0 + CHUNK])
    const photo = await input.photo?.([north, west, south, east])
    let material = GROUND
    if (photo) {
      const name = `foto_${meshes.length}`
      textures.push({ name: `${name}.jpg`, data: photo })
      material = materials.push({ name, texture: `${name}.jpg` }) - 1
      photos.set(`${cx},${cz}`, material)
    }
    meshes.push(terrainMesh(`1GRASS_terrain_${meshes.length}`, x0, z0, material, !!photo, groundY))
  }

  const props: Prop[] = input.scenery
    ? buildProps(input.scenery, {
        to: proj.to,
        height: groundY,
        road: roadFinder(line, halfAt, half, each),
        shutters: input.shutters,
        photo: (x, z) => {
          const [cx, cz] = [Math.floor(x / CHUNK), Math.floor(z / CHUNK)]
          const material = photos.get(`${cx},${cz}`)
          return material === undefined ? undefined : { material, uv: (px, pz) => [(px - cx * CHUNK) / CHUNK, (pz - cz * CHUNK) / CHUNK] }
        },
      })
    : []
  return { origin, line, total: (line.length - 1) * STEP, halfAt, roadY, frame, textures, materials, meshes, props }
}
