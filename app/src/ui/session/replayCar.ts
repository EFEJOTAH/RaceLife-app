import type * as Three from 'three'

const LONG = 2.35 // media longitud (m)
const SILL = 0.09
const WHEELS = [[0.84, 1.42], [-0.84, 1.42], [0.84, -1.42], [-0.84, -1.42]]

const bell = (v: number, at: number, wide: number) => Math.exp(-(((v - at) / wide) ** 2))
const ease = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }

/** Alto de la carrocería: morro bajo, aletas por encima de las ruedas, pontones y cola. x a lo ancho, z hacia el morro. */
const deck = (x: number, z: number) => {
  const spine = 0.2 + 0.44 * ease(2.55, 0.9, z) + 0.12 * ease(0.2, -1.2, z) - 0.1 * ease(-1.7, -2.35, z)
  const fender = bell(Math.abs(x), 0.8, 0.24) * (0.3 * bell(z, 1.38, 0.62) + 0.14 * bell(z, -1.35, 0.8))
  const channel = 0.12 * bell(Math.abs(x), 0.52, 0.12) * bell(z, 1.2, 0.8) // el hueco entre la aleta y el morro
  return spine + fender - channel
}
const halfWidth = (z: number) => 0.99 * (1 - 0.2 * ease(1.75, 2.35, z) - 0.05 * ease(-1.9, -2.35, z)) - 0.05 * bell(z, 0.1, 0.55)
const roof = (z: number) => 0.55 + 0.53 * ease(1.25, 0.25, z) * ease(-1.7, -0.25, z)

/** Prototipo de resistencia, a escala real y con el morro hacia +z. `opacity` por debajo de 1 = fantasma. */
export function replayCar(T: typeof Three, color: string, opacity = 1): Three.Group {
  const g = new T.Group()
  const mat = (c: string, roughness: number, metalness: number, extra: Three.MeshStandardMaterialParameters = {}) =>
    new T.MeshStandardMaterial({ color: c, roughness, metalness, opacity, transparent: opacity < 1, ...extra })
  const carbon = mat('#111216', 0.5, 0.3), glass = mat('#0b0e14', 0.08, 0.6), rubber = mat('#0d0d0e', 0.92, 0), rim = mat('#b9bec8', 0.28, 0.9)
  const add = (geo: Three.BufferGeometry, m: Three.Material) => { const mesh = new T.Mesh(geo, m); g.add(mesh); return mesh }

  /** Piel entre secciones a lo largo del coche; cada una va de un bajo al otro pasando por arriba. */
  const skin = (from: number, to: number, rows: number, cols: number, at: (z: number, a: number) => [x: number, y: number], tint?: (x: number, y: number, z: number) => Three.Color) => {
    const pos: number[] = [], col: number[] = [], idx: number[] = []
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
      const z = from + ((to - from) * r) / rows
      const [x, y] = at(z, (Math.PI * c) / cols)
      pos.push(x, y, z)
      if (tint) { const k = tint(x, y, z); col.push(k.r, k.g, k.b) }
      if (r < rows && c < cols) { const i = r * (cols + 1) + c, j = i + cols + 1; idx.push(i, i + 1, j, i + 1, j + 1, j) }
    }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    if (tint) geo.setAttribute('color', new T.Float32BufferAttribute(col, 3))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    return geo
  }
  const round = (v: number, p: number) => Math.sign(v) * Math.abs(v) ** p

  const paint = new T.Color(color), black = new T.Color('#0e0f12')
  add(skin(-LONG, LONG, 96, 64, (z, a) => {
    const x = halfWidth(z) * round(Math.cos(a), 0.42)
    return [x, SILL + (deck(x, z) - SILL) * round(Math.sin(a), 0.36)]
  }, (_x, y) => (y < 0.2 ? black : paint)), mat('#ffffff', 0.28, 0.15, { vertexColors: true, side: T.DoubleSide }))
  // tapas de morro y cola
  for (const z of [LONG, -LONG]) add(new T.BoxGeometry(halfWidth(z) * 1.98, deck(0, z) - SILL - 0.03, 0.03).translate(0, (deck(0, z) + SILL) / 2, z), carbon)

  add(skin(-1.6, 1.2, 40, 32, (z, a) => [0.52 * round(Math.cos(a), 0.7) * (1 - 0.35 * ease(-0.3, -1.6, z)), 0.5 + (roof(z) - 0.5) * round(Math.sin(a), 0.62)]), glass)
  add(skin(-1.6, 0.12, 24, 32, (z, a) => [0.4 * Math.cos(a) * (1 - 0.35 * ease(-0.3, -1.6, z)), 0.515 + (roof(z) - 0.5) * round(Math.sin(a), 0.62)]), mat(color, 0.28, 0.15))

  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: Three.Material) => add(new T.BoxGeometry(w, h, d).translate(x, y, z), m)
  box(1.86, 0.03, 0.5, 0, 0.1, 2.2, carbon) // divisor delantero
  box(1.8, 0.05, 0.3, 0, 0.16, -2.3, carbon) // difusor
  box(0.025, 0.42, 1.5, 0, 0.86, -1.5, carbon) // aleta de tiburón
  const wing = add(new T.BoxGeometry(1.84, 0.035, 0.34), mat(color, 0.3, 0.15))
  wing.position.set(0, 1.08, -2.2)
  wing.rotation.x = 0.16
  const flap = add(new T.BoxGeometry(1.84, 0.025, 0.14), carbon)
  flap.position.set(0, 1.15, -2.41)
  flap.rotation.x = 0.55
  for (const s of [-1, 1]) {
    box(0.03, 0.36, 0.52, s * 0.93, 0.98, -2.24, carbon)
    box(0.03, 0.4, 0.16, s * 0.3, 0.88, -2.18, carbon)
    const lamp = add(new T.BoxGeometry(0.2, 0.05, 0.3), new T.MeshBasicMaterial({ color: '#f4f8ff', opacity, transparent: opacity < 1 }))
    lamp.position.set(s * 0.7, 0.47, 2.0)
    lamp.rotation.set(0.5, s * 0.2, 0)
    box(0.34, 0.05, 0.03, s * 0.68, 0.55, -2.37, new T.MeshBasicMaterial({ color: '#ff2418', opacity, transparent: opacity < 1 }))
    box(0.14, 0.09, 0.05, s * 0.86, 0.86, 0.72, carbon) // retrovisor
  }

  for (const [x, z] of WHEELS) {
    const out = Math.sign(x)
    add(new T.CylinderGeometry(0.4, 0.4, 0.02, 40).rotateZ(Math.PI / 2).translate(x + out * 0.15, 0.402, z), mat('#050506', 1, 0))
    add(new T.CylinderGeometry(0.35, 0.35, 0.32, 40).rotateZ(Math.PI / 2).translate(x, 0.35, z), rubber)
    add(new T.TorusGeometry(0.235, 0.018, 8, 36).rotateY(Math.PI / 2).translate(x + out * 0.162, 0.35, z), rim)
    for (let k = 0; k < 10; k++) add(new T.BoxGeometry(0.02, 0.23, 0.03).translate(0, 0.115, 0).rotateX((k * Math.PI) / 5).translate(x + out * 0.163, 0.35, z), rim)
  }
  return g
}
