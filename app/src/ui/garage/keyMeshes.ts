// Las piezas del llavero en 3D: anilla de acero, cuero cosido con la marca a fuego, etiqueta de boxes bordada y la llave.
// Todo va a escala: 1 mm de verdad son MM unidades (anilla de 30 mm, cuero de 44, cada llave con su largo). Todo cuelga de su punto de apoyo, que es el origen (0, 0).
import {
  BufferGeometry, CanvasTexture, CapsuleGeometry, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, MeshPhysicalMaterial,
  type Object3D, ObjectSpaceNormalMap, Shape, SRGBColorSpace, TorusGeometry, TubeGeometry,
} from 'three'
import HANG from './hang.json'
import type { KeyFamily, WheelKind } from './keyFamily'
import { MM, canvas, image, nickel, shadowed, splitRing, stamp, texture, thread } from './keyParts'
import { wheelCharm } from './wheels'
import { CELL, NEAR, TALL, keyShape, type KeyShape } from './keyShape'

export interface KeySpec {
  family: KeyFamily
  /** la foto que ha puesto el usuario, si la hay */
  own?: string
  /** número de cuero (0-5), escudo de la marca y, si no tiene, sus iniciales */
  leather: number
  logo?: string
  initials: string
  /** un coche de carreras: el volante de su categoría, su color y lo que lleva bordado la etiqueta (dorsal o modelo) */
  wheel?: WheelKind
  color?: string
  label?: string
  /** hacia qué lado se abre el cuero */
  side: 1 | -1
}

const art = (name: string) => `${import.meta.env.BASE_URL}art/garage/${name}.webp`
const WIRE = 1.35
const DISC = 22 * MM
/** Lengüeta de cuero de dos capas: la correa abraza la anilla y baja cosida sobre el disco, con la marca hundida a fuego. */
async function leatherFob(k: KeySpec): Promise<Group> {
  const [skin, logo] = await Promise.all([image(art(`leather-${k.leather}`)), k.logo ? image(k.logo).catch(() => undefined) : undefined])
  const N = 512
  const map = canvas(N, N)
  // un trozo limpio del cuero (sin las puntadas pintadas), en espejo para llenar el disco sin juntas
  for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    map.setTransform(sx, 0, 0, sy, N / 2, N / 2)
    map.drawImage(skin, 122, 240, 210, 210, 0, 0, N / 2 + 1, N / 2 + 1)
  }
  map.setTransform(1, 0, 0, 1, 0, 0)
  const bump = canvas(N, N)
  bump.filter = 'grayscale(1) contrast(1.4)'
  bump.drawImage(map.canvas, 0, 0)
  bump.filter = 'blur(2.5px)'
  bump.drawImage(stamp(N, 300, '#000', logo, k.initials), 0, 0)
  bump.filter = 'none'
  // en cuero negro lo quemado no se ve: ahí el escudo va estampado en plata
  const black = map.getImageData(200, 200, 60, 60).data.filter((_, i) => i % 4 < 3).reduce((t, v) => t + v, 0) / 10800 < 48
  map.globalAlpha = black ? 0.62 : 0.8
  map.drawImage(stamp(N, 300, black ? '#c9c6bf' : '#120a05', logo, k.initials), 0, 0)
  map.globalAlpha = 1

  const hide = new MeshPhysicalMaterial({ map: texture(map), bumpMap: texture(bump, false), bumpScale: 2.2, roughness: 0.62, clearcoat: 0.18, clearcoatRoughness: 0.5 })
  const plain = new MeshPhysicalMaterial({ map: hide.map, bumpMap: null, roughness: 0.6, clearcoat: 0.18, clearcoatRoughness: 0.5 })
  const round = new Shape().absarc(0, 0, DISC - 1, 0, Math.PI * 2)
  const discGeo = new ExtrudeGeometry(round, { depth: 2.2, bevelSize: 1, bevelThickness: 1.1, bevelSegments: 4, curveSegments: 72 }).translate(0, 0, -1.1)
  const p = discGeo.getAttribute('position')
  discGeo.setAttribute('uv', new Float32BufferAttribute(Array.from({ length: p.count }, (_, i) => [p.getX(i) / (DISC * 2) + 0.5, p.getY(i) / (DISC * 2) + 0.5]).flat(), 2))
  const disc = new Mesh(discGeo, hide)
  const cy = -(DISC + 5)
  disc.position.y = cy

  // la correa, de perfil: sube por detrás, pasa por encima del alambre y baja por delante
  const strap = new Shape()
  strap.moveTo(-3.9, -20).lineTo(-3.9, 0).absarc(0, 0, 3.9, Math.PI, 0, true).lineTo(3.9, -20).lineTo(2.3, -20).lineTo(2.3, 0).absarc(0, 0, 2.3, 0, Math.PI, false).lineTo(-2.3, -20)
  const strapGeo = new ExtrudeGeometry(strap, { depth: 16, bevelSize: 0.35, bevelThickness: 0.35, bevelSegments: 2, curveSegments: 16 }).translate(0, 0, -8).rotateY(Math.PI / 2)
  const sp = strapGeo.getAttribute('position')
  strapGeo.setAttribute('uv', new Float32BufferAttribute(Array.from({ length: sp.count }, (_, i) => [sp.getX(i) / 58 + 0.2, sp.getY(i) / 58 + 0.9]).flat(), 2))
  const band = new Mesh(strapGeo, plain)

  // puntadas de verdad: hilo encerado alrededor del disco y sujetando la correa
  const at: Array<[number, number, number, number]> = []
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2
    const x = Math.sin(a) * (DISC - 4.2)
    const y = Math.cos(a) * (DISC - 4.2)
    if (y < 0 || Math.abs(x) > 9) at.push([x, cy + y, 2.3, -a + Math.PI / 2])
  }
  for (let i = 0; i < 4; i++) at.push([-6.3, -5.5 - i * 3.6, 4.2, 0], [6.3, -5.5 - i * 3.6, 4.2, 0], [-4.5 + i * 3, -18.4, 4.2, Math.PI / 2])
  const stitches = new InstancedMesh(new CapsuleGeometry(0.42, 1.7, 3, 6), thread, at.length)
  const m = new Matrix4()
  at.forEach(([x, y, z, a], i) => stitches.setMatrixAt(i, m.makeRotationZ(a).setPosition(x, y, z)))

  const g = new Group()
  g.add(disc, band, stitches)
  return shadowed(g)
}

/**
 * Da volumen a un recorte: abomba la silueta (redonda en los cantos, plana en el centro) por delante y por detrás.
 * El origen es el punto (ox, oy) del dibujo, en px; `s` es el tamaño de un px y `half` la mitad del grosor.
 */
function relief(g: CanvasRenderingContext2D, s: number, ox: number, oy: number, half: number, edge: number): BufferGeometry {
  const { width: W, height: H } = g.canvas
  const { data } = g.getImageData(0, 0, W, H)
  const step = Math.max(1, Math.round(0.9 / s))
  const nx = Math.ceil(W / step) + 1
  const ny = Math.ceil(H / step) + 1
  const at = (i: number, j: number) => j * nx + i
  const far = new Float32Array(nx * ny)
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const x = i * step
      const y = j * step
      far[at(i, j)] = x < W && y < H && data[(y * W + x) * 4 + 3] > 127 ? 1e6 : 0
    }
  }
  // distancia de cada punto al borde, en dos pasadas
  const relax = (i: number, j: number, di: number, dj: number, d: number) => {
    const inside = i + di >= 0 && i + di < nx && j + dj >= 0 && j + dj < ny
    far[at(i, j)] = Math.min(far[at(i, j)], (inside ? far[at(i + di, j + dj)] : 0) + d)
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { relax(i, j, -1, 0, 1); relax(i, j, 0, -1, 1); relax(i, j, -1, -1, 1.41); relax(i, j, 1, -1, 1.41) }
  for (let j = ny - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) { relax(i, j, 1, 0, 1); relax(i, j, 0, 1, 1); relax(i, j, 1, 1, 1.41); relax(i, j, -1, 1, 1.41) }

  const pos: number[] = []
  const uv: number[] = []
  const index: number[] = []
  for (const face of [1, -1]) {
    const base = pos.length / 3
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const t = 1 - Math.min(1, (far[at(i, j)] * step * s) / edge)
        pos.push((i * step - ox) * s, -(j * step - oy) * s, face * half * Math.sqrt(1 - t * t))
        uv.push((i * step) / W, 1 - (j * step) / H)
      }
    }
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)]
        if (!far[a] && !far[b] && !far[c] && !far[d]) continue
        const q = face > 0 ? [a, c, b, b, c, d] : [a, b, c, b, d, c]
        index.push(...q.map((n) => n + base))
      }
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geo.setIndex(index)
  geo.computeVertexNormals()
  return geo
}

/** El recorte de la foto, sin el margen vacío. */
function trim(img: HTMLImageElement): CanvasRenderingContext2D {
  // las fotos del usuario pueden ser enormes: con 700 px de alto sobra
  const k = Math.min(1, 700 / Math.max(img.naturalWidth, img.naturalHeight))
  const full = canvas(img.naturalWidth * k, img.naturalHeight * k)
  const { width: W, height: H } = full.canvas
  full.drawImage(img, 0, 0, W, H)
  const { data } = full.getImageData(0, 0, W, H)
  let [x0, y0, x1, y1] = [W, H, -1, -1]
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (data[(y * W + x) * 4 + 3] <= 127) continue
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
  }
  if (x1 < 0) [x0, y0, x1, y1] = [0, 0, W - 1, H - 1]
  const g = canvas(x1 - x0 + 5, y1 - y0 + 5)
  g.drawImage(full.canvas, 2 - x0, 2 - y0)
  return g
}

const cutout = (g: CanvasRenderingContext2D, o: ConstructorParameters<typeof MeshPhysicalMaterial>[0]) => new MeshPhysicalMaterial({ map: texture(g), alphaTest: 0.5, alphaToCoverage: true, ...o })

/** Cuerpo cerrado de la llave a partir de su rejilla: cara delantera en relieve, canto recto y trasera. Origen en (ox, oy) mm; unidades MM. */
export function keyBody({ grid, gw, gh }: Pick<KeyShape, 'grid' | 'gw' | 'gh'>, w: number, h: number, ox: number, oy: number): BufferGeometry {
  // la foto va recortada al ras: más allá de su borde se está fuera, tanto como se haya pasado
  const over = (v: number, max: number) => Math.max(0, -v, v - max)
  const near = (i: number, j: number) =>
    ((grid[(gw * gh + clamp(j, gh) * gw + clamp(i, gw)) * 4] - 128) / 127) * NEAR - Math.hypot(over(i * CELL, w), over(j * CELL, h))
  const tall = (i: number, j: number) => (grid[(clamp(j, gh) * gw + clamp(i, gw)) * 4] / 255) * TALL
  // con una celda de margen a cada lado, para cerrar el canto ahí también
  const wide = gw + 2
  const id = new Int32Array(wide * (gh + 2)).fill(-1)
  const idAt = (i: number, j: number) => id[(j + 1) * wide + i + 1]
  const spots: Array<[number, number, number]> = []
  for (let j = -1; j <= gh; j++) for (let i = -1; i <= gw; i++) {
    const d = near(i, j)
    let [x, y, z] = [i * CELL, j * CELL, tall(i, j)]
    if (d <= 0) {
      // justo por fuera: el punto se lleva hasta el canto de verdad, para que la silueta no salga escalonada
      const around = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].filter(([u, v]) => near(i + u, j + v) > 0)
      if (!around.length) continue
      const [gx, gy] = [near(i + 1, j) - near(i - 1, j), near(i, j + 1) - near(i, j - 1)]
      const l = Math.hypot(gx, gy) || 1
      const go = Math.min(-d, CELL)
      x += (gx / l) * go; y += (gy / l) * go
      z = Math.max(...around.map(([u, v]) => tall(i + u, j + v))) * 0.5
    }
    id[(j + 1) * wide + i + 1] = spots.push([x, y, z]) - 1
  }
  const n = spots.length
  const pos: number[] = []
  const uv: number[] = []
  for (const face of [1, -1]) for (const [x, y, z] of spots) { pos.push((x - ox) * MM, (oy - y) * MM, face * z * MM); uv.push(x / w, 1 - y / h) }
  const front: number[] = []
  for (let j = -1; j < gh; j++) for (let i = -1; i < gw; i++) {
    const [a, b, c, d] = [idAt(i, j), idAt(i + 1, j), idAt(i, j + 1), idAt(i + 1, j + 1)]
    const inside = [near(i, j), near(i + 1, j), near(i, j + 1), near(i + 1, j + 1)].map((v) => v > 0)
    // la diagonal va por donde queda más llave, y un triángulo sin ningún vértice dentro sobra
    const cut = inside[0] === inside[3] || inside[1] !== inside[2]
    const tris = cut ? [[a, c, d, 0, 2, 3], [a, d, b, 0, 3, 1]] : [[a, c, b, 0, 2, 1], [b, c, d, 1, 2, 3]]
    for (const [p, q, r, ip, iq, ir] of tris) if (p >= 0 && q >= 0 && r >= 0 && (inside[ip] || inside[iq] || inside[ir])) front.push(p, q, r)
  }
  // canto: cada arista del borde se une con la de atrás. Los vértices se repiten para que el canto tenga su propia luz
  const edges = new Set<number>()
  for (let t = 0; t < front.length; t += 3) for (let k = 0; k < 3; k++) edges.add(front[t + k] * n + front[t + ((k + 1) % 3)])
  const shell: number[] = []
  for (let t = 0; t < front.length; t += 3) shell.push(front[t] + n, front[t + 2] + n, front[t + 1] + n)
  const rim = new Map<number, number>()
  const wall = (v: number) => {
    let r = rim.get(v)
    if (r === undefined) {
      rim.set(v, r = pos.length / 3)
      for (const s of [1, -1]) { pos.push(pos[v * 3], pos[v * 3 + 1], s * pos[v * 3 + 2]); uv.push(uv[v * 2], uv[v * 2 + 1]) }
    }
    return r
  }
  for (const e of edges) {
    const [a, b] = [Math.floor(e / n), e % n]
    if (edges.has(b * n + a)) continue
    const [p, q] = [wall(a), wall(b)]
    shell.push(p, p + 1, q, q, p + 1, q + 1)
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geo.setIndex([...front, ...shell])
  geo.addGroup(0, front.length, 0)
  geo.addGroup(front.length, shell.length, 1)
  geo.computeVertexNormals()
  return geo
}
const clamp = (v: number, n: number) => Math.max(0, Math.min(n - 1, v))

const pixels = (img: HTMLImageElement): CanvasRenderingContext2D => {
  const g = canvas(img.naturalWidth, img.naturalHeight)
  g.drawImage(img, 0, 0)
  return g
}
const paint = (data: Uint8ClampedArray<ArrayBuffer>, w: number, h: number): HTMLCanvasElement => {
  const g = canvas(w, h)
  g.putImageData(new ImageData(data, w, h), 0, 0)
  return g.canvas
}

/** La llave como malla: la de serie sale de sus dos imágenes ya preparadas; la foto del usuario se modela aquí mismo. */
async function keyModel(k: KeySpec): Promise<Mesh<BufferGeometry, MeshPhysicalMaterial[]>> {
  let [colors, normals]: Array<TexImageSource> = []
  let [w, h, hx, hy, angle] = [0, 0, 0, 0, 0]
  let shape: Pick<KeyShape, 'grid' | 'gw' | 'gh'>
  let shapeImage: HTMLCanvasElement
  if (k.own || k.family === 'pit-tag') {
    const g = trim(await image(k.own!))
    const [pw, ph] = [g.canvas.width, g.canvas.height]
    const px = Math.max(ph / 80, pw / 54)
    const made = keyShape(g.getImageData(0, 0, pw, ph).data, pw, ph, px)
    shape = made
    ;[colors, normals] = [paint(made.map, pw, ph), paint(made.normal, pw, ph)]
    ;[w, h, hx] = [pw / px, ph / px, pw / px / 2]
    shapeImage = paint(made.grid, made.gw, made.gh * 2)
  } else {
    const [img, low] = await Promise.all([image(art(`key-${k.family}`)), image(art(`shape-${k.family}`))])
    const g = pixels(low)
    const [gw, gh] = [low.naturalWidth, low.naturalHeight / 2]
    shape = { grid: g.getImageData(0, 0, gw, gh * 2).data, gw, gh }
    shapeImage = g.canvas
    const tall = HANG[k.family][4]
    const [iw, ih] = [img.naturalWidth, img.naturalHeight / 2]
    ;[w, h] = [(iw / ih) * tall, tall]
    ;[hx, hy, angle] = [(HANG[k.family][0] / ih) * tall, (HANG[k.family][1] / ih) * tall, HANG[k.family][2]]
    const half = (y: number) => { const c = canvas(iw, ih); c.drawImage(img, 0, y, iw, ih, 0, 0, iw, ih); return c.canvas }
    ;[colors, normals] = [half(0), half(ih)]
  }
  const tex = (src: TexImageSource, color: boolean) => {
    const t = new CanvasTexture(src as HTMLCanvasElement)
    if (color) t.colorSpace = SRGBColorSpace
    t.anisotropy = 8
    return t
  }
  // la rejilla lleva rugosidad (verde) y metal (azul) en su mitad de arriba, a CELL mm por punto
  const matter = tex(shapeImage, false)
  matter.repeat.set(w / CELL / shape.gw, h / CELL / shape.gh / 2)
  matter.offset.set(0.5 / shape.gw, 1 - matter.repeat.y - 0.25 / shape.gh)
  const base = { map: tex(colors, true), roughnessMap: matter, metalnessMap: matter, roughness: 1, metalness: 1, clearcoat: 0.22, clearcoatRoughness: 0.3 }
  const mesh = new Mesh(keyBody(shape, w, h, hx, hy), [new MeshPhysicalMaterial({ ...base, normalMap: tex(normals, false), normalMapType: ObjectSpaceNormalMap }), new MeshPhysicalMaterial(base)])
  // casi a plomo: cuelga de una esquina, pero ladeada se lee torcida
  mesh.rotation.z = (-Math.max(-2.5, Math.min(2.5, angle)) * Math.PI) / 180
  return mesh
}

/** Una llave colgada de su propio agujero o, si la de verdad no tiene, de una argolla cromada en el canto. HANG: [x, y, ángulo, unión, mm]. */
async function carKey(k: KeySpec): Promise<Group> {
  const key = await keyModel(k)
  const link = k.own || k.family === 'pit-tag' ? 1 : HANG[k.family][3]
  const group = new Group()
  group.add(key)
  if (link === 1) {
    const bail = new Group()
    bail.add(new Mesh(new TorusGeometry(4.4, 0.95, 12, 28, Math.PI), nickel))
    for (const side of [-4.4, 4.4]) {
      const leg = new Mesh(new CylinderGeometry(0.95, 0.95, 7, 12), nickel)
      leg.position.set(side, -3.5, 0)
      bail.add(leg)
    }
    bail.position.y = -2
    bail.rotation.y = 1.05
    group.add(bail)
    key.position.y = -5.4
  } else {
    // anilla pequeña que pasa por el agujero de la llave
    const ring = splitRing(7.4, 0.95)
    ring.position.y = -5
    ring.rotation.y = 1.05
    group.add(ring)
    key.position.y = -11.6
  }
  return shadowed(group)
}

/** La etiqueta de boxes, como las de verdad: sarga de color, canto remallado y letras bordadas. */
async function pitTag(k: KeySpec): Promise<Group> {
  const color = k.color ?? '#e10600'
  const [logo] = await Promise.all([k.logo ? image(k.logo).catch(() => undefined) : undefined, document.fonts.load('700 40px "Barlow SC"').catch(() => undefined)])
  const U = 8 // px por unidad
  const [W, H] = [52 * U, 112 * U]
  const map = canvas(W, H)
  const bump = canvas(W, H)
  const both = (paint: (g: CanvasRenderingContext2D) => void) => { paint(map); paint(bump) }
  map.fillStyle = '#0b0b0d'
  bump.fillStyle = '#5a5a5a'
  both((g) => { g.beginPath(); g.roundRect(0, 0, W, H, 5 * U); g.fill(); g.globalCompositeOperation = 'source-atop' })
  // la decoración: tela negra arriba y el color del coche abajo, partidas en diagonal
  const band = (g: CanvasRenderingContext2D, top: number, bottom: number, fill: string) => {
    g.fillStyle = fill
    g.beginPath(); g.moveTo(0, (top + 9) * U); g.lineTo(W, (top - 9) * U); g.lineTo(W, (bottom - 9) * U); g.lineTo(0, (bottom + 9) * U); g.fill()
  }
  band(map, 66, 140, color)
  // sarga: cordoncillos en diagonal
  for (let d = -H; d < W; d += 6) {
    for (const [g, light, dark] of [[map, 'rgba(255,255,255,.08)', 'rgba(0,0,0,.12)'], [bump, '#7d7d7d', '#3a3a3a']] as const) {
      g.lineWidth = 2.6
      g.strokeStyle = light
      g.beginPath(); g.moveTo(d, H); g.lineTo(d + H, 0); g.stroke()
      g.strokeStyle = dark
      g.beginPath(); g.moveTo(d + 3, H); g.lineTo(d + 3 + H, 0); g.stroke()
    }
  }
  /** hilos cortos y apretados, cruzados sobre lo que haya pintado */
  const threads = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, across: boolean, a: number) => {
    for (let t = 0; t < (across ? h : w); t += 3) {
      g.fillStyle = t % 6 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a})`
      if (across) g.fillRect(x, y + t, w, 1.6)
      else g.fillRect(x + t, y, 1.6, h)
    }
  }
  // canto remallado
  const E = 3.6 * U
  for (const [x, y, w, h, across] of [[0, 0, E, H, true], [W - E, 0, E, H, true], [0, 0, W, E, false], [0, H - E, W, E, false]] as const) {
    map.fillStyle = color
    map.fillRect(x, y, w, h)
    map.fillStyle = 'rgba(255,255,255,.12)'
    map.fillRect(x, y, w, h)
    threads(map, x, y, w, h, across, 0.2)
    bump.fillStyle = '#c8c8c8'
    bump.fillRect(x, y, w, h)
    threads(bump, x, y, w, h, across, 0.3)
  }
  // bordado: la marca, la doble franja y el dorsal o el modelo, tan grande como quepa en una o dos líneas
  const white = '#fffdf6'
  const [cr, cg, cb] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
  const ink = cr * 0.3 + cg * 0.59 + cb * 0.11 > 135 ? '#0b0b0d' : white
  const words = canvas(W, H)
  band(words, 62.5, 66, white)
  band(words, 68, 69.2, ink)
  words.drawImage(stamp(512, 508, white, logo, k.initials), W / 2 - 16 * U, 20 * U, 32 * U, 32 * U)
  words.fillStyle = ink
  words.textAlign = 'center'
  words.textBaseline = 'alphabetic'
  words.font = '700 100px "Barlow SC", sans-serif'
  const wide = (t: string) => words.measureText(t).width
  const parts = (k.label ?? '').toLocaleUpperCase('es').split(' ')
  const splits = parts.slice(1).map((_, i) => [parts.slice(0, i + 1).join(' '), parts.slice(i + 1).join(' ')])
  const longest = (l: string[]) => Math.max(...l.map(wide))
  const two = splits.sort((x, y) => longest(x) - longest(y))[0]
  const lines = two && wide(parts.join(' ')) > 230 ? two : [parts.join(' ')]
  const [room, tall] = [41 * U, (lines.length > 1 ? 21 : 34) * U]
  const px = Math.min(tall, (room / longest(lines)) * 100 * 1.12)
  words.font = `700 ${px}px "Barlow SC", sans-serif`
  lines.forEach((t, i) => {
    words.save()
    words.translate(W / 2, 91.5 * U + px * (0.36 + (i - (lines.length - 1) / 2) * 0.86))
    words.scale(Math.min(1, room / wide(t)), 1)
    words.fillText(t, 0, 0)
    words.restore()
  })
  words.setTransform(1, 0, 0, 1, 0, 0)
  words.globalCompositeOperation = 'source-atop'
  threads(words, 0, 0, W, H, true, 0.06)
  map.shadowColor = 'rgba(0,0,0,.45)'
  map.shadowBlur = 5
  map.shadowOffsetY = 2
  map.drawImage(words.canvas, 0, 0)
  bump.filter = 'blur(1px) brightness(.95)'
  bump.drawImage(words.canvas, 0, 0)
  bump.filter = 'none'
  map.shadowColor = 'transparent'
  // el agujero del ojete
  both((g) => { g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(W / 2, 11 * U, 3.6 * U, 0, 7); g.fill() })

  const cloth = new Mesh(
    relief(map, 1 / U, W / 2, 11 * U, 1.3, 1.6),
    cutout(map, { bumpMap: texture(bump, false), bumpScale: 3, roughness: 0.92, sheen: 0.2, sheenRoughness: 0.6, sheenColor: 0xffffff }),
  )
  const eyelet = new Group()
  for (const z of [1.2, -1.2]) {
    const lip = new Mesh(new TorusGeometry(4.5, 1.15, 12, 40), nickel)
    lip.position.z = z
    lip.scale.z = 0.7
    eyelet.add(lip)
  }
  const tag = new Group()
  tag.add(cloth, eyelet)
  tag.position.y = -11.4
  const ring = splitRing(7.4, 0.95)
  ring.position.y = -5
  ring.rotation.y = 1.05
  const group = new Group()
  group.add(tag, ring)
  return shadowed(group)
}

export interface Keychain {
  /** todo lo que cuelga; el origen es donde la anilla se apoya en el gancho */
  root: Group
  fob: Group
  key: Group
  side: 1 | -1
  /** etiqueta y volante: cada uno a un lado de la anilla, sin taparse (el volante y la altura del centro de la anilla) */
  pair?: { wheel: Object3D; center: number }
}

export const RING = 15 * MM
/** Monta el llavero completo de un coche. */
export async function keychain(k: KeySpec): Promise<Keychain> {
  // un coche de carreras lleva la etiqueta de boxes y, al lado en vez del cuero, el volante de su categoría
  const pair = !k.own && k.family === 'pit-tag'
  const [fobMesh, keyMesh] = await Promise.all(pair ? [wheelCharm(k), pitTag(k)] : [leatherFob(k), carKey(k)])
  const root = new Group()
  const ring = splitRing(RING, WIRE)
  const center = -(RING - WIRE - 1.6)
  ring.position.y = center
  // el cuero se ha corrido por la anilla hacia un lado, detrás de la llave
  const fob = new Group()
  fob.position.y = center
  // el volante cuelga por delante de la etiqueta; el cuero, por detrás de la llave
  if (pair) fobMesh.position.z = 15
  else fobMesh.position.set(0, -RING, 0)
  fob.add(fobMesh)
  const key = new Group()
  key.position.set(0, center - RING, 0)
  keyMesh.position.z = 7
  keyMesh.children.forEach((c) => { if (c instanceof Mesh && c.geometry instanceof TubeGeometry) c.position.z = -5 })
  key.add(keyMesh)
  root.add(ring, fob, key)
  return { root, fob, key, side: k.side, pair: pair ? { wheel: fobMesh.children.at(-1)!, center } : undefined }
}
