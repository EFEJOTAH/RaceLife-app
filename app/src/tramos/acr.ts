// El mismo recorrido para Assetto Corsa Rally: la «representación intermedia» que entiende acr-extrastages
// (docs/stage-ir.md): stage.json + collision.glb (+ render/objects.glb si hay casas y demás). Ejes: metros, mano derecha, +Y arriba (los mismos que en AC).
import { stageGeometry, type StageInput } from './build'
import { paceNotes } from './geo'
import type { Mesh } from './kn5'
import type { Prop, PropKind } from './props'

export type AcrInput = Omit<StageInput, 'textures' | 'photo'>
export interface AcrStage {
  id: string
  stageJson: string
  collision: Uint8Array
  /** Modelos de las casas, vallas, árboles… (render/objects.glb). */
  objects?: Uint8Array
  lengthM: number
}

const STEP = 3
/** Metros antes de la salida y después de la meta: AC Rally coloca el coche detrás y la zona de parada delante. */
const RUN_UP = 50
const RUN_OUT = 150
const ANGLES: Record<string, number> = { horquilla: 170, '1': 90, '2': 70, '3': 50, '4': 35, '5': 25, '6': 15 }
const PHYS = '/Game/Data/Gameplay/PhysicalMaterials/'
/** Firme de choque de cada cosa; el juego pinta cada uno con un material distinto (ver desktop/acr.cjs). */
const WALL: Record<PropKind, string> = {
  stone: 'PM_WallRock', stonewall: 'PM_WallRock', plaster: 'PM_WallConcrete', ochre: 'PM_WallConcrete', door: 'PM_WallWood',
  // solo valen firmes que el juego tiene dados de alta: uno inventado acaba pintado como hierba
  roof: 'PM_WallPlasticBarrier', fence: 'PM_WallWoodFence', rail: 'PM_WallMetalGuardrail', pole: 'PM_WallMetalPole', trunk: 'PM_WallWoodTreeTrunks',
  hedge: 'PM_WallBasic', crown: 'PM_WallBasic',
}

/** «RlSierraNorte»: el nombre de los paquetes y de las filas dentro del juego. */
export const acrId = (name: string) =>
  `Rl${name.normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-zA-Z0-9]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join('').slice(0, 30) || 'Tramo'}`

export async function buildAcrStage(input: AcrInput): Promise<AcrStage> {
  const empty = new Uint8Array()
  const g = await stageGeometry({ ...input, shutters: true, textures: { road: empty, verge: empty, ground: empty, gate: empty } })
  const { line, roadY, halfAt, total, frame } = g
  if (total < 500) throw new Error('Para AC Rally el tramo necesita al menos 500 m.')

  const last = line.length - 1
  const picks: number[] = []
  for (let i = 0; i < last; i += 4) picks.push(i)
  picks.push(last)
  const round = (n: number) => Math.round(n * 1000) / 1000
  const at = (i: number, off: number) => {
    const { l } = frame(i)
    return [round(line[i][0] + l[0] * off), round(roadY[i]), round(line[i][1] + l[1] * off)]
  }
  const gates = picks.map((i, id) => ({ id, distance: i * STEP, crossing: at(i, 0), left: at(i, halfAt[i]), right: at(i, -halfAt[i]), width: halfAt[i] * 2 }))
  const gateAt = (m: number) => gates.reduce((best, x) => (Math.abs(x.distance - m) < Math.abs(gates[best].distance - m) ? x.id : best), 0)
  const startGate = gateAt(RUN_UP)
  const finishGate = gateAt(total - RUN_OUT)
  const startD = gates[startGate].distance
  const finishD = gates[finishGate].distance
  const timing = ([['start', startGate], ['finish', finishGate]] as const).map(([type, gate], split_id) => {
    const { f } = frame(picks[gate])
    const x = gates[gate]
    return { type, split_id, gate, distance: x.distance, distance_from_start: x.distance - startD, position: x.crossing, forward: [f[0], 0, f[1]], left: x.left, right: x.right }
  })

  const notes = paceNotes(line.slice(Math.round(startD / STEP), Math.round(finishD / STEP) + 1), STEP)
  const token = { subcall: 0, delay_ms: 0, distance_m: 0, modifiers: [] as string[], distance_call_m: null }
  const tokens = [
    // ACR coloca cada curva con su geometría; la nota se «lee» unos 90 m antes, como en los juegos de origen
    ...notes.map((n, call) => ({
      ...token, call, kind: 'corner', direction: n.side > 0 ? 'left' : 'right', severity: n.grade === 'horquilla' ? 'hairpin' : n.grade,
      angle: ANGLES[n.grade], gate_distance: Math.max(0, startD + n.at - 90),
    })),
    { ...token, call: notes.length, kind: 'finish', direction: null, severity: null, angle: 0, gate_distance: finishD },
  ]

  const surfaces = [
    { code: input.unpaved ? 'GD0+' : 'TSD+', asset: input.unpaved ? 'PM_SurfaceGravelHard' : 'PM_SurfaceTarmacSmooth', meshes: g.meshes.filter((m) => /^1(ROAD|DIRT)/.test(m.name)) },
    { code: 'GRS+', asset: 'PM_SurfaceGrass', meshes: g.meshes.filter((m) => m.name.startsWith('1GRASS')) },
  ]
  const glb = writeGlb([{ name: 'collision', prims: surfaces.map((s, material) => ({ material, ...join(s.meshes) })) }], surfaces.map((s) => s.code))
  const scenery = sceneryObjects(g.props)

  const id = acrId(input.name)
  const stageJson = JSON.stringify({
    schema: 'acrxs/stage-ir', schema_version: 2, id, name: input.name,
    length_m: finishD - startD, total_distance_m: total, track_type: 'sprint', direction: 'forward',
    centreline: gates.map((x) => x.crossing), gates, timing,
    pacenotes: { source: 'racelife', distance_origin: 'start_line', start_gate_distance: startD, finish_call_distance_m: finishD, tokens },
    objects: scenery?.json ?? null,
    collision: {
      file: 'collision.glb', corridor_m: 130, triangles: glb.triangles, bounds: glb.bounds,
      meshes: surfaces.map((s) => ({ mesh: 'collision', gltf_material: s.code, dr2_surface: s.code, acr_physical_material: s.asset, acr_asset_path: PHYS + s.asset })),
    },
  })
  return { id, stageJson, collision: glb.data, objects: scenery?.glb, lengthM: finishD - startD }
}

/**
 * Los objetos en el formato de stage.json: cada cosa es una plantilla (sus cajas de choque y su modelo, con el mismo
 * nombre en render/objects.glb) colocada una vez en su sitio.
 */
function sceneryObjects(props: Prop[]) {
  // la puerta no choca, y sin choque el juego no la dibujaría
  const solid = props.filter((p) => p.boxes.length)
  if (!solid.length) return undefined
  const templates: Record<string, object> = {}
  const instances: object[] = []
  const meshes = solid.map((prop, n) => {
    // AC Rally no recorta hojas por transparencia: la copa es un volumen en vez de paneles
    const p = prop.kind === 'crown' ? blob(prop) : prop
    const name = `o${n}`
    const origin = [0, 1, 2].map((k) => {
      let [lo, hi] = [Infinity, -Infinity]
      for (let i = k; i < p.pos.length; i += 3) {
        lo = Math.min(lo, p.pos[i])
        hi = Math.max(hi, p.pos[i])
      }
      return k === 1 ? lo : (lo + hi) / 2
    })
    const shapes = p.boxes.map((b) => ({
      ...(p.kind === 'trunk'
        ? { kind: 'cylinder', dimensions: { radius: b.size[0] / 1.6, height: b.size[1] } }
        : { kind: 'box', dimensions: { width: b.size[0], height: b.size[1], length: b.size[2] } }),
      transform: { position: b.center.map((c, k) => c - origin[k]), rotation: [0, Math.sin(b.yaw / 2), 0, Math.cos(b.yaw / 2)] },
      shape_class: 'sSolid', acr_wall: WALL[p.kind], breaks_on_impulse: null,
    }))
    templates[name] = { bodies: [{ static: true, shapes }] }
    instances.push({ id: name, template: name, transform: { position: origin } })
    const pos = new Float32Array(p.pos.length)
    for (let i = 0; i < pos.length; i++) pos[i] = p.pos[i] - origin[i % 3]
    return { name, prims: [{ material: 0, pos, idx: Uint32Array.from(p.idx) }] }
  })
  return { json: { templates, instances }, glb: writeGlb(meshes, ['objeto']).data }
}

const T = (1 + Math.sqrt(5)) / 2
const BALL = [[-1, T, 0], [1, T, 0], [-1, -T, 0], [1, -T, 0], [0, -1, T], [0, 1, T], [0, -1, -T], [0, 1, -T], [T, 0, -1], [T, 0, 1], [-T, 0, -1], [-T, 0, 1]]
const FACES = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1]

/** Copa irregular (un icosaedro abollado) del tamaño de los paneles de hojas. */
function blob(p: Prop): Prop {
  const lo = [0, 1, 2].map((k) => Math.min(...p.pos.filter((_, i) => i % 3 === k)))
  const hi = [0, 1, 2].map((k) => Math.max(...p.pos.filter((_, i) => i % 3 === k)))
  const c = lo.map((x, k) => (x + hi[k]) / 2)
  const half = hi.map((x, k) => (x - lo[k]) / 2)
  const wide = Math.max(half[0], half[2])
  const radius = [wide, half[1], wide]
  const pos = BALL.flatMap((v, i) => {
    const bump = 0.8 + 0.2 * Math.abs(Math.sin(i * 7.3 + c[0] + c[2]))
    return v.map((x, k) => c[k] + (x / Math.hypot(1, T)) * radius[k] * bump)
  })
  return { ...p, pos, idx: FACES }
}

function join(meshes: Mesh[]) {
  const pos = new Float32Array(meshes.reduce((n, m) => n + m.pos.length, 0))
  const idx = new Uint32Array(meshes.reduce((n, m) => n + m.idx.length, 0))
  let v = 0
  let t = 0
  for (const m of meshes) {
    pos.set(m.pos, v)
    for (const i of m.idx) idx[t++] = i + v / 3
    v += m.pos.length
  }
  return { pos, idx }
}

/** GLB mínimo: mallas con nombre, cada una con sus primitivos (solo posiciones). */
function writeGlb(meshes: { name: string; prims: { material: number; pos: Float32Array; idx: Uint32Array }[] }[], materials: string[]) {
  const views: { buffer: 0; byteOffset: number; byteLength: number }[] = []
  const accessors: object[] = []
  const parts: Uint8Array[] = []
  let size = 0
  let triangles = 0
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  const add = (data: Float32Array | Uint32Array, accessor: object) => {
    views.push({ buffer: 0, byteOffset: size, byteLength: data.byteLength })
    parts.push(new Uint8Array(data.buffer, data.byteOffset, data.byteLength))
    size += data.byteLength
    return accessors.push({ bufferView: views.length - 1, ...accessor }) - 1
  }
  const out = meshes.map((mesh) => ({
    name: mesh.name,
    primitives: mesh.prims.map(({ material, pos, idx }) => {
      const lo = [Infinity, Infinity, Infinity]
      const hi = [-Infinity, -Infinity, -Infinity]
      for (let i = 0; i < pos.length; i++) {
        lo[i % 3] = Math.min(lo[i % 3], pos[i])
        hi[i % 3] = Math.max(hi[i % 3], pos[i])
      }
      for (let k = 0; k < 3; k++) [min[k], max[k]] = [Math.min(min[k], lo[k]), Math.max(max[k], hi[k])]
      triangles += idx.length / 3
      return {
        mode: 4, material,
        attributes: { POSITION: add(pos, { componentType: 5126, count: pos.length / 3, type: 'VEC3', min: lo, max: hi }) },
        indices: add(idx, { componentType: 5125, count: idx.length, type: 'SCALAR' }),
      }
    }),
  }))
  const json = JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: out.map((_, i) => i) }], nodes: out.map((m, i) => ({ mesh: i, name: m.name })),
    meshes: out, materials: materials.map((name) => ({ name })),
    buffers: [{ byteLength: size }], bufferViews: views, accessors,
  })
  const head = new TextEncoder().encode(json.padEnd(Math.ceil(json.length / 4) * 4, ' '))
  const data = new Uint8Array(12 + 8 + head.length + 8 + size)
  const view = new DataView(data.buffer)
  ;[0x46546c67, 2, data.length, head.length, 0x4e4f534a].forEach((x, i) => view.setUint32(i * 4, x, true))
  data.set(head, 20)
  view.setUint32(20 + head.length, size, true)
  view.setUint32(24 + head.length, 0x004e4942, true)
  let offset = 28 + head.length
  for (const p of parts) {
    data.set(p, offset)
    offset += p.byteLength
  }
  return { data, triangles, bounds: { min, max } }
}
