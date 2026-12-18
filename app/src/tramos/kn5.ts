// Escritor de modelos .kn5 (versión 5) de Assetto Corsa. Formato contrastado con una pista real instalada en este PC.

export interface Mesh {
  /** El prefijo decide la física: 1ROAD, 1DIRT, 1GRASS, 1WALL; sin número, solo se ve. */
  name: string
  /** x, y, z por vértice. */
  pos: number[]
  nor: number[]
  uv: number[]
  idx: number[]
  material: number
}
export interface Dummy {
  name: string
  pos: [number, number, number]
  /** Hacia dónde mira (x, z). */
  forward: [number, number]
}
export interface Kn5 {
  name: string
  textures: { name: string; data: Uint8Array }[]
  /** cut = se recorta por el canal alfa de la textura (vallas, hojas). */
  materials: { name: string; texture: string; cut?: boolean }[]
  meshes: Mesh[]
  dummies: Dummy[]
}

const PROPS: [string, number][] = [['ksAmbient', 0.45], ['ksDiffuse', 0.4], ['ksSpecular', 0.02], ['ksSpecularEXP', 12], ['ksEmissive', 0]]

export function writeKn5(model: Kn5): Uint8Array {
  const chunks: Uint8Array[] = []
  const bytes = (b: Uint8Array) => void chunks.push(b)
  const make = (size: number, fill: (v: DataView) => void) => {
    const b = new Uint8Array(size)
    fill(new DataView(b.buffer))
    bytes(b)
  }
  const i32 = (n: number) => make(4, (v) => v.setInt32(0, n, true))
  const f32 = (...n: number[]) => make(n.length * 4, (v) => n.forEach((x, i) => v.setFloat32(i * 4, x, true)))
  const u8 = (...n: number[]) => bytes(Uint8Array.from(n))
  const str = (s: string) => {
    const b = new TextEncoder().encode(s)
    i32(b.length)
    bytes(b)
  }

  bytes(new TextEncoder().encode('sc6969'))
  i32(5)
  i32(model.textures.length)
  for (const t of model.textures) {
    i32(1)
    str(t.name)
    i32(t.data.length)
    bytes(t.data)
  }
  i32(model.materials.length)
  for (const m of model.materials) {
    str(m.name)
    str(m.cut ? 'ksPerPixelAT' : 'ksPerPixel')
    u8(0, m.cut ? 1 : 0) // sin mezcla; el segundo es el recorte alfa
    i32(0)
    const props: [string, number][] = m.cut ? [...PROPS, ['ksAlphaRef', 0.5]] : PROPS
    i32(props.length)
    for (const [name, value] of props) {
      str(name)
      f32(value, 0, 0, 0, 0, 0, 0, 0, 0, 0)
    }
    i32(1)
    str('txDiffuse')
    i32(0)
    str(m.texture)
  }

  const node = (cls: number, name: string, children: number) => {
    i32(cls)
    str(name)
    i32(children)
    u8(1)
  }
  node(1, model.name, model.meshes.length + model.dummies.length)
  f32(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)
  for (const m of model.meshes) {
    const count = m.pos.length / 3
    if (count > 65535) throw new Error(`Malla demasiado grande: ${m.name}`)
    node(2, m.name, 0)
    u8(1, 1, 0) // sombra, visible, no transparente
    i32(count)
    make(count * 44, (v) => {
      for (let i = 0; i < count; i++) {
        const row = [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2], m.nor[i * 3], m.nor[i * 3 + 1], m.nor[i * 3 + 2], m.uv[i * 2], m.uv[i * 2 + 1], 1, 0, 0]
        row.forEach((x, k) => v.setFloat32(i * 44 + k * 4, x, true))
      }
    })
    i32(m.idx.length)
    make(m.idx.length * 2, (v) => m.idx.forEach((x, i) => v.setUint16(i * 2, x, true)))
    i32(m.material)
    i32(0) // capa
    f32(0, 0) // LOD: siempre visible
    const lo = [Infinity, Infinity, Infinity]
    const hi = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < m.pos.length; i++) {
      lo[i % 3] = Math.min(lo[i % 3], m.pos[i])
      hi[i % 3] = Math.max(hi[i % 3], m.pos[i])
    }
    f32((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2)
    u8(1)
  }
  for (const d of model.dummies) {
    const len = Math.hypot(...d.forward) || 1
    const [fx, fz] = [d.forward[0] / len, d.forward[1] / len]
    node(1, d.name, 0)
    f32(fz, 0, -fx, 0, 0, 1, 0, 0, fx, 0, fz, 0, ...d.pos, 1) // filas: izquierda, arriba, delante, posición
  }

  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0))
  let at = 0
  for (const c of chunks) {
    out.set(c, at)
    at += c.length
  }
  return out
}
