// Del recorrido real a una pista de Assetto Corsa: pórticos, cronometraje, línea de IA, minimapa y fichas.
import { emptyMesh, GATE, STEP, stageGeometry, vertex, type StageInput } from './geometry'
import { paceNotes, type Note, type XZ } from './geo'
import { writeKn5, type Dummy, type Kn5, type Mesh } from './kn5'
import type { Prop, PropKind } from './props'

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

const START = 12
const RUN_OUT = 45

const text = (s: string) => new TextEncoder().encode(s)
type Geometry = Awaited<ReturnType<typeof stageGeometry>>
type At = (m: number) => number

/** Puntos invisibles que el juego busca por nombre: salida, meta, sector, parrilla y boxes. */
function timingPoints({ line, roadY, halfAt, frame, total }: Geometry, at: At): Dummy[] {
  const dummies: Dummy[] = []
  const put = (name: string, i: number, off: number, dy: number) => {
    const { f, l } = frame(i)
    dummies.push({ name, pos: [line[i][0] + l[0] * off, roadY[i] + dy, line[i][1] + l[1] * off], forward: f })
  }
  const gate = (prefix: string, i: number) => {
    put(`${prefix}_L`, i, halfAt[i], 0)
    put(`${prefix}_R`, i, -halfAt[i], 0)
  }
  /** Un coche a `side` cuartos del ancho. */
  const car = (name: string, i: number, side: number) => put(name, i, (side * halfAt[i]) / 2, 0.4)
  gate('AC_AB_START', at(START))
  gate('AC_AB_FINISH', at(total - RUN_OUT))
  gate('AC_TIME_0', at((total - RUN_OUT + START) / 2))
  car('AC_START_0', at(START - 6), 1)
  car('AC_START_1', at(START - 6), -1)
  car('AC_HOTLAP_START_0', at(START - 6), 0)
  car('AC_PIT_0', at(total - 18), 1)
  car('AC_PIT_1', at(total - 9), 1)
  return dummies
}

/** Un pórtico sobre la carretera: dos postes que chocan y una pancarta. */
function gantry({ line, roadY, halfAt, frame }: Geometry, tag: string, i: number): Mesh[] {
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
    return m
  }
  return [
    box(`1WALL_post_${tag}_L`, halfAt[i] + 1.6, 2.5, [0.4, 5, 0.4]),
    box(`1WALL_post_${tag}_R`, -halfAt[i] - 1.6, 2.5, [0.4, 5, 0.4]),
    box(`banner_${tag}`, 0, 4.6, [halfAt[i] * 2 + 3.6, 0.8, 0.25]),
  ]
}

/** Encaje del minimapa: el tramo entero en 1600 píxeles como mucho, con 20 de margen. */
function mapOf(line: XZ[]): Stage['map'] {
  const side = (k: 0 | 1) => {
    const v = line.map((p) => p[k])
    return { min: Math.min(...v), size: Math.max(...v) - Math.min(...v) }
  }
  const [x, z] = [side(0), side(1)]
  const scale = Math.max(1, Math.max(x.size, z.size) / 1560)
  return { scale, width: Math.round(x.size / scale) + 40, height: Math.round(z.size / scale) + 40, xOffset: 20 * scale - x.min, zOffset: 20 * scale - z.min }
}

const ini = (sections: [string, Record<string, string | number>][]) =>
  text(sections.map(([name, keys]) => `[${name}]\n${Object.entries(keys).map(([k, v]) => `${k}=${v}`).join('\n')}\n`).join('\n'))
const surface = (KEY: string, FRICTION: number, DIRT_ADDITIVE: number, VIBRATION_GAIN: number) => ({
  KEY, FRICTION, DAMPING: 0, WAV: '', WAV_PITCH: 0, FF_EFFECT: 'NULL', DIRT_ADDITIVE, BLACK_FLAG_TIME: 0, IS_VALID_TRACK: 1, SIN_HEIGHT: 0, SIN_LENGTH: 0, IS_PITLANE: 0, VIBRATION_GAIN, VIBRATION_LENGTH: VIBRATION_GAIN ? 0.6 : 0,
})

export async function buildStage(input: StageInput): Promise<Stage> {
  const g = await stageGeometry(input)
  const { origin, line, total, halfAt, roadY, textures, materials, meshes } = g
  addProps(g.props, input.textures.props, textures, materials, meshes)
  const at: At = (m) => Math.round(Math.min(total, Math.max(0, m)) / STEP)
  const startAt = at(START)
  const finishAt = at(total - RUN_OUT)
  const dummies = timingPoints(g, at)
  meshes.push(...gantry(g, 'salida', startAt), ...gantry(g, 'meta', finishAt))

  const map = mapOf(line)
  const carAt = at(START - 6)
  const lengthM = (finishAt - startAt) * STEP
  let climbM = 0
  for (let i = startAt + 1; i <= finishAt; i++) climbM += Math.max(0, roadY[i] - roadY[i - 1])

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
  return { files, lengthM, climbM: Math.round(climbM), notes: paceNotes(line.slice(startAt, finishAt + 1), STEP), line, map }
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
