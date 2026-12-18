// Del recorrido real a una pista de Assetto Corsa: carretera, arcenes, terreno, pórticos, línea de IA y fichas.
import type { LatLon } from '../lib/geo'
import { paceNotes, projector, resample, smooth, type Note, type XZ } from './geo'
import { writeKn5, type Dummy, type Kn5, type Mesh } from './kn5'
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
export interface StageFile {
  path: string
  data: Uint8Array
}
export interface Stage {
  files: StageFile[]
  /** De la línea de salida a la de meta. */
  lengthM: number
  climbM: number
  notes: Note[]
  /** Línea central en metros (x, z) y encaje del minimapa. */
  line: XZ[]
  map: { width: number; height: number; scale: number; xOffset: number; zOffset: number }
}

const STEP = 3
const CELL = 6
const CELLS = 32
const CHUNK = CELL * CELLS
const CORRIDOR = 130
const BLEND = 45
const START = 12
const RUN_OUT = 45
/** Entre casas la carretera se estrecha, hasta aquí como mucho (medio ancho). */
const MIN_HALF = 2.1

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const text = (s: string) => new TextEncoder().encode(s)

const emptyMesh = (name: string, material: number): Mesh => ({ name, pos: [], nor: [], uv: [], idx: [], material })
function vertex(m: Mesh, p: number[], n: number[], u: number, v: number) {
  m.pos.push(...p)
  m.nor.push(...n)
  m.uv.push(u, v)
  return m.pos.length / 3 - 1
}

/** Carretera, arcenes y terreno: lo común a Assetto Corsa y a AC Rally. */
export async function stageGeometry(input: StageInput) {
  const origin = input.points[0]
  const proj = projector(origin)
  const line = resample(input.points.map(proj.to), STEP)
  const total = (line.length - 1) * STEP
  if (total < 200) throw new Error('El tramo es demasiado corto: necesita al menos 200 m.')
  if (total > 30_000) throw new Error('El tramo es demasiado largo: como mucho 30 km.')
  const half = input.width / 2
  const roadY = smooth(smooth(line.map((p) => input.heightAt(proj.from(p))), 8), 8)
  /** Vector hacia delante y hacia la izquierda en el punto i. */
  const frame = (i: number) => {
    const a = line[Math.max(0, i - 1)]
    const b = line[Math.min(line.length - 1, i + 1)]
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    const f: XZ = [(b[0] - a[0]) / d, (b[1] - a[1]) / d]
    return { f, l: [f[1], -f[0]] as XZ }
  }

  // puntos de la carretera por celdas, para saber qué hay cerca de cada trozo de terreno
  const hash = new Map<string, number[]>()
  const bin = (x: number, z: number) => `${Math.floor(x / BLEND)},${Math.floor(z / BLEND)}`
  line.forEach(([x, z], i) => {
    const key = bin(x, z)
    const list = hash.get(key)
    if (list) list.push(i)
    else hash.set(key, [i])
  })
  /** Medio ancho en cada punto: menos donde las casas de verdad están más juntas que la carretera pedida. */
  const tight = line.map(() => half)
  for (const b of input.scenery?.buildings ?? []) {
    const ring = cleanRing(b.ring.map(proj.to))
    ring?.forEach((p, n) => {
      const q = ring[(n + 1) % ring.length]
      const steps = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]))
      for (let s = 0; s < steps; s++) {
        const x = p[0] + ((q[0] - p[0]) * s) / steps
        const z = p[1] + ((q[1] - p[1]) * s) / steps
        for (let dx = -1; dx <= 1; dx++) {
          for (let dz = -1; dz <= 1; dz++) {
            for (const k of hash.get(bin(x + dx * 8, z + dz * 8)) ?? []) {
              const { f, l } = frame(k)
              const along = Math.abs((x - line[k][0]) * f[0] + (z - line[k][1]) * f[1])
              const across = Math.abs((x - line[k][0]) * l[0] + (z - line[k][1]) * l[1])
              if (along < 2.5 && across < tight[k] + 0.4) tight[k] = Math.max(Math.min(half, MIN_HALF), across - 0.4)
            }
          }
        }
      }
    })
  }
  const halfAt = tight.map((w, i) => Math.min(w, tight[i - 1] ?? w, tight[i + 1] ?? w))

  /** Distancia al eje (a los tramos, no solo a los puntos) y medio ancho allí; más allá de 180 m no se mira. */
  const road = (x: number, z: number) => {
    let near = -1
    let dist = Infinity
    for (const reach of [1, 4]) {
      for (let i = -reach; i <= reach; i++) {
        for (let j = -reach; j <= reach; j++) {
          for (const k of hash.get(bin(x + i * BLEND, z + j * BLEND)) ?? []) {
            const d = Math.hypot(line[k][0] - x, line[k][1] - z)
            if (d < dist) [near, dist] = [k, d]
          }
        }
      }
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
  const flat = half + CELL * 1.5
  const groundY = (x: number, z: number) => {
    const dem = input.heightAt(proj.from([x, z]))
    let near = Infinity
    let nearY = 0
    let under = Infinity
    const bx = Math.floor(x / BLEND)
    const bz = Math.floor(z / BLEND)
    for (let i = bx - 1; i <= bx + 1; i++) {
      for (let j = bz - 1; j <= bz + 1; j++) {
        for (const k of hash.get(`${i},${j}`) ?? []) {
          const d = Math.hypot(line[k][0] - x, line[k][1] - z)
          if (d < near) [near, nearY] = [d, roadY[k]]
          if (d <= flat) under = Math.min(under, roadY[k])
        }
      }
    }
    if (under < Infinity) return under - 0.35 // bajo la carretera: nunca asoma por encima
    return near < BLEND ? lerp(nearY - 0.35, dem, (near - flat) / (BLEND - flat)) : dem
  }

  const textures: Kn5['textures'] = [
    { name: 'road.png', data: input.textures.road },
    { name: 'verge.png', data: input.textures.verge },
    { name: 'ground.png', data: input.textures.ground },
    { name: 'gate.png', data: input.textures.gate },
  ]
  const materials: Kn5['materials'] = textures.map((t) => ({ name: t.name.replace('.png', ''), texture: t.name }))
  const [ROAD, VERGE, GROUND, GATE] = [0, 1, 2, 3]
  const meshes: Mesh[] = []

  // carretera y arcenes, en trozos de 300 puntos
  // el nombre no puede llevar dos firmes a la vez: con «1DIRT_road» Assetto Corsa dudaba entre tierra y asfalto
  const roadName = input.unpaved ? '1DIRT_tramo' : '1ROAD_tramo'
  // con foto aérea el arcén es estrecho, para que se vea lo que de verdad hay al lado (aceras, huertas)
  const verge = input.photo ? 2.5 : 7
  for (let from = 0; from < line.length - 1; from += 300) {
    const to = Math.min(line.length - 1, from + 300)
    const surfaceMesh = emptyMesh(`${roadName}_${from}`, ROAD)
    const verges = [emptyMesh(`1GRASS_vergeL_${from}`, VERGE), emptyMesh(`1GRASS_vergeR_${from}`, VERGE)]
    for (let i = from; i <= to; i++) {
      const { l } = frame(i)
      const at = (off: number, dy: number) => [line[i][0] + l[0] * off, roadY[i] + dy, line[i][1] + l[1] * off]
      const v = (i * STEP) / input.width
      const w = halfAt[i]
      vertex(surfaceMesh, at(w, 0), [0, 1, 0], 0, v)
      vertex(surfaceMesh, at(-w, 0), [0, 1, 0], 1, v)
      // arcén izquierdo (de fuera adentro) y derecho (de dentro afuera)
      vertex(verges[0], at(w + verge, -0.45), [0, 1, 0], 0, v)
      vertex(verges[0], at(w, -0.01), [0, 1, 0], 1, v)
      vertex(verges[1], at(-w, -0.01), [0, 1, 0], 0, v)
      vertex(verges[1], at(-w - verge, -0.45), [0, 1, 0], 1, v)
    }
    for (const m of [surfaceMesh, ...verges]) {
      for (let k = 0; k < to - from; k++) {
        const a = k * 2
        m.idx.push(a, a + 1, a + 3, a, a + 3, a + 2)
      }
      meshes.push(m)
    }
  }

  // terreno: solo los cuadrados que caen cerca de la carretera
  const chunks = new Set<string>()
  for (const [x, z] of line) {
    for (let cx = Math.floor((x - CORRIDOR) / CHUNK); cx <= Math.floor((x + CORRIDOR) / CHUNK); cx++) {
      for (let cz = Math.floor((z - CORRIDOR) / CHUNK); cz <= Math.floor((z + CORRIDOR) / CHUNK); cz++) chunks.add(`${cx},${cz}`)
    }
  }
  let done = 0
  const photos = new Map<string, number>()
  for (const key of chunks) {
    input.progress?.(++done, chunks.size)
    const [cx, cz] = key.split(',').map(Number)
    const x0 = cx * CHUNK
    const z0 = cz * CHUNK
    const [north, west] = proj.from([x0, z0])
    const [south, east] = proj.from([x0 + CHUNK, z0 + CHUNK])
    const photo = await input.photo?.([north, west, south, east])
    let material = GROUND
    if (photo) {
      const name = `foto_${meshes.length}.jpg`
      textures.push({ name, data: photo })
      material = materials.push({ name: name.replace('.jpg', ''), texture: name }) - 1
      photos.set(key, material)
    }
    const ys: number[] = []
    for (let j = -1; j <= CELLS + 1; j++) for (let i = -1; i <= CELLS + 1; i++) ys.push(groundY(x0 + i * CELL, z0 + j * CELL))
    const y = (i: number, j: number) => ys[(j + 1) * (CELLS + 3) + i + 1]
    const mesh = emptyMesh(`1GRASS_terrain_${meshes.length}`, material)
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
    meshes.push(mesh)
  }
  const props: Prop[] = input.scenery
    ? buildProps(input.scenery, {
        to: proj.to,
        height: groundY,
        road,
        shutters: input.shutters,
        photo: (x, z) => {
          const [cx, cz] = [Math.floor(x / CHUNK), Math.floor(z / CHUNK)]
          const material = photos.get(`${cx},${cz}`)
          return material === undefined ? undefined : { material, uv: (px, pz) => [(px - cx * CHUNK) / CHUNK, (pz - cz * CHUNK) / CHUNK] }
        },
      })
    : []
  return { origin, proj, line, total, halfAt, roadY, frame, textures, materials, meshes, props, GATE }
}

export async function buildStage(input: StageInput): Promise<Stage> {
  const { origin, line, total, halfAt, roadY, frame, textures, materials, meshes, props, GATE } = await stageGeometry(input)
  addProps(props, input.textures.props, textures, materials, meshes)

  // pórticos y puntos de cronometraje
  const index = (m: number) => Math.round(Math.min(total, Math.max(0, m)) / STEP)
  const startAt = index(START)
  const finishAt = index(total - RUN_OUT)
  const dummies: Dummy[] = []
  const dummy = (name: string, i: number, off: number, dy: number) => {
    const { f, l } = frame(i)
    dummies.push({ name, pos: [line[i][0] + l[0] * off, roadY[i] + dy, line[i][1] + l[1] * off], forward: f })
  }
  const gate = (prefix: string, i: number) => {
    dummy(`${prefix}_L`, i, halfAt[i], 0)
    dummy(`${prefix}_R`, i, -halfAt[i], 0)
  }
  gate('AC_AB_START', startAt)
  gate('AC_AB_FINISH', finishAt)
  gate('AC_TIME_0', index((total - RUN_OUT + START) / 2))
  dummy('AC_START_0', index(START - 6), halfAt[index(START - 6)] / 2, 0.4)
  dummy('AC_START_1', index(START - 6), -halfAt[index(START - 6)] / 2, 0.4)
  dummy('AC_HOTLAP_START_0', index(START - 6), 0, 0.4)
  dummy('AC_PIT_0', index(total - 18), halfAt[index(total - 18)] / 2, 0.4)
  dummy('AC_PIT_1', index(total - 9), halfAt[index(total - 9)] / 2, 0.4)

  for (const [tag, i] of [['salida', startAt], ['meta', finishAt]] as const) {
    const { f, l } = frame(i)
    const box = (name: string, off: number, up: number, size: [number, number, number]) => {
      const m = emptyMesh(name, GATE)
      const c = [line[i][0] + l[0] * off, roadY[i] + up, line[i][1] + l[1] * off]
      const axes = [[l[0], 0, l[1]], [0, 1, 0], [f[0], 0, f[1]]]
      // cada cara: [eje de la normal, signo, los dos ejes que la forman]
      for (const [a, s, b, d] of [[0, 1, 1, 2], [0, -1, 2, 1], [1, 1, 2, 0], [1, -1, 0, 2], [2, 1, 0, 1], [2, -1, 1, 0]]) {
        const n = axes[a].map((x) => x * s)
        const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) =>
          vertex(m, c.map((x, k) => x + (n[k] * size[a] + axes[b][k] * size[b] * u + axes[d][k] * size[d] * v) / 2), n, (u + 1) / 2, (v + 1) / 2),
        )
        m.idx.push(corners[0], corners[1], corners[2], corners[0], corners[2], corners[3])
      }
      meshes.push(m)
    }
    box(`1WALL_post_${tag}_L`, halfAt[i] + 1.6, 2.5, [0.4, 5, 0.4])
    box(`1WALL_post_${tag}_R`, -halfAt[i] - 1.6, 2.5, [0.4, 5, 0.4])
    box(`banner_${tag}`, 0, 4.6, [halfAt[i] * 2 + 3.6, 0.8, 0.25])
  }

  const xs = line.map((p) => p[0])
  const zs = line.map((p) => p[1])
  const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs))
  const scale = Math.max(1, span / 1560)
  const map = {
    scale,
    width: Math.round((Math.max(...xs) - Math.min(...xs)) / scale) + 40,
    height: Math.round((Math.max(...zs) - Math.min(...zs)) / scale) + 40,
    xOffset: 20 * scale - Math.min(...xs),
    zOffset: 20 * scale - Math.min(...zs),
  }

  const carAt = index(START - 6)
  const lengthM = (finishAt - startAt) * STEP
  const notes = paceNotes(line.slice(startAt, finishAt + 1), STEP)
  let climbM = 0
  for (let i = startAt + 1; i <= finishAt; i++) climbM += Math.max(0, roadY[i] - roadY[i - 1])
  const ini = (sections: [string, Record<string, string | number>][]) =>
    text(sections.map(([name, keys]) => `[${name}]\n${Object.entries(keys).map(([k, v]) => `${k}=${v}`).join('\n')}\n`).join('\n'))
  const surface = (KEY: string, FRICTION: number, DIRT_ADDITIVE: number, VIBRATION_GAIN: number) => ({
    KEY, FRICTION, DAMPING: 0, WAV: '', WAV_PITCH: 0, FF_EFFECT: 'NULL', DIRT_ADDITIVE, BLACK_FLAG_TIME: 0, IS_VALID_TRACK: 1, SIN_HEIGHT: 0, SIN_LENGTH: 0, IS_PITLANE: 0, VIBRATION_GAIN, VIBRATION_LENGTH: VIBRATION_GAIN ? 0.6 : 0,
  })

  const files: StageFile[] = [
    { path: `${input.id}.kn5`, data: writeKn5({ name: input.id, textures, materials, meshes, dummies }) },
    { path: 'ai/fast_lane.ai', data: aiLine(line.slice(carAt), roadY.slice(carAt), halfAt.slice(carAt)) },
    { path: 'data/surfaces.ini', data: ini([
      ['SURFACE_0', surface('ROAD', 0.97, 0, 0)],
      ['SURFACE_1', surface('DIRT', 0.8, 0.4, 0.2)],
      ['SURFACE_2', surface('GRASS', 0.6, 0.6, 0.3)],
    ]) },
    { path: 'data/map.ini', data: ini([['PARAMETERS', { WIDTH: map.width, HEIGHT: map.height, MARGIN: 20, SCALE_FACTOR: map.scale, MAX_SIZE: 1600, X_OFFSET: map.xOffset.toFixed(2), Z_OFFSET: map.zOffset.toFixed(2), DRAWING_SIZE: 10 }]]) },
    { path: 'ui/ui_track.json', data: text(JSON.stringify({
      name: input.name,
      description: `Tramo de ${(lengthM / 1000).toFixed(1)} km sobre carreteras reales, creado con RaceLife. Datos: © OpenStreetMap; relieve de Terrain Tiles (AWS Open Data)${input.photo ? '; ortofoto PNOA © IGN España' : ''}${input.scenery ? '; edificios © D.G. del Catastro' : ''}.`,
      tags: ['racelife', 'rally', 'stage', 'A2B', input.unpaved ? 'gravel' : 'tarmac'],
      geotags: origin.map((n) => n.toFixed(5)),
      length: String(lengthM),
      width: String(input.width),
      pitboxes: '2',
      run: 'clockwise',
      author: 'RaceLife',
    }, null, 2)) },
  ]
  return { files, lengthM, climbM: Math.round(climbM), notes, line, map }
}

const SOLID_NAME = (kind: PropKind) => `1WALL_${kind}`
const CUT: PropKind[] = ['fence', 'rail', 'crown']

/** Junta los objetos en mallas por material (como mucho 65 535 vértices cada una). Solo lo sólido choca. */
function addProps(props: Prop[], images: Record<PropKind, Uint8Array> | undefined, textures: Kn5['textures'], materials: Kn5['materials'], meshes: Mesh[]) {
  if (!props.length) return
  if (!images) throw new Error('Faltan las texturas de los objetos.')
  const byKind = new Map<PropKind, number>()
  const materialOf = (kind: PropKind) => {
    let m = byKind.get(kind)
    if (m === undefined) {
      textures.push({ name: `p_${kind}.png`, data: images[kind] })
      m = materials.push({ name: `p_${kind}`, texture: `p_${kind}.png`, cut: CUT.includes(kind) }) - 1
      byKind.set(kind, m)
    }
    return m
  }
  const open = new Map<string, Mesh>()
  let count = 0
  for (const p of props) {
    const material = p.material ?? materialOf(p.kind)
    const solid = p.boxes.length > 0 && p.kind !== 'roof' && p.kind !== 'crown'
    const key = `${material} ${solid}`
    let mesh = open.get(key)
    if (!mesh || mesh.pos.length / 3 + p.pos.length / 3 > 65000) {
      mesh = emptyMesh(`${solid ? SOLID_NAME(p.kind) : `obj_${p.kind}`}_${count++}`, material)
      open.set(key, mesh)
      meshes.push(mesh)
    }
    const at = mesh.pos.length / 3
    for (const x of p.pos) mesh.pos.push(x)
    for (const x of p.nor) mesh.nor.push(x)
    for (const x of p.uv) mesh.uv.push(x)
    for (const i of p.idx) mesh.idx.push(at + i)
  }
}

/** fast_lane.ai versión 7: puntos (x, y, z, distancia, id) y 18 datos extra por punto. */
function aiLine(line: XZ[], y: number[], half: number[]): Uint8Array {
  const n = line.length
  const out = new Uint8Array(16 + n * 20 + 4 + n * 72 + 4)
  const v = new DataView(out.buffer)
  v.setInt32(0, 7, true)
  v.setInt32(4, n, true)
  let dist = 0
  for (let i = 0; i < n; i++) {
    const at = 16 + i * 20
    ;[line[i][0], y[i] + 0.05, line[i][1], dist].forEach((x, k) => v.setFloat32(at + k * 4, x, true))
    v.setInt32(at + 16, i, true)
    if (i + 1 < n) dist += Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1])
  }
  v.setInt32(16 + n * 20, n, true)
  for (let i = 0; i < n; i++) {
    const a = line[Math.max(0, i - 3)]
    const b = line[Math.min(n - 1, i + 3)]
    const c = line[Math.min(n - 1, i + 8)]
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    // cuanto más cambia el rumbo más adelante, más despacio
    const turn = Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) / (d * (Math.hypot(c[0] - b[0], c[1] - b[1]) || 1))
    const speed = Math.max(12, 45 * (1 - Math.min(1, turn * 1.6)))
    const extra = [speed, 1, 0, 0, 100, half[i], half[i], 0, 1, 0, 1, 0, STEP, (b[0] - a[0]) / d, 0, (b[1] - a[1]) / d, 0, 0]
    extra.forEach((x, k) => v.setFloat32(16 + n * 20 + 4 + i * 72 + k * 4, x, true))
  }
  return out
}
