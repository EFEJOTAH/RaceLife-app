// El volante en miniatura que acompaña a la etiqueta de un coche de carreras: uno por categoría, en metal y carbono, con los puños y la marca del coche.
// El origen es la anilla de la que cuelga su cadenita.
import {
  CircleGeometry, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, Group, Mesh, MeshPhysicalMaterial, Path, Shape, TorusGeometry, Vector2, type BufferGeometry, type Texture,
} from 'three'
import type { WheelKind } from './keyFamily'
import type { KeySpec } from './keyMeshes'
import { canvas, image, nickel, shadowed, stamp, texture } from './keyParts'

type Points = Array<[number, number]>
const FONT = '"Barlow SC", sans-serif'
const suede = new MeshPhysicalMaterial({ color: 0x1b1c1f, roughness: 0.95, sheen: 0.5, sheenRoughness: 0.6 })
const black = new MeshPhysicalMaterial({ color: 0x131417, metalness: 0.5, roughness: 0.4, clearcoat: 0.3 })
const alloy = new MeshPhysicalMaterial({ color: 0xb9bdc4, metalness: 1, roughness: 0.3 })
const print = (map: Texture) => new MeshPhysicalMaterial({ map, transparent: true, depthWrite: false, roughness: 0.5 })

/** Polígono con las esquinas redondeadas. */
function rounded(points: Points, r: number): Shape {
  const at = points.map(([x, y]) => new Vector2(x, y))
  const s = new Shape()
  at.forEach((p, i) => {
    const towards = (q: Vector2) => p.clone().add(q.clone().sub(p).setLength(Math.min(r, q.distanceTo(p) / 2)))
    const [a, b] = [towards(at.at(i - 1)!), towards(at[(i + 1) % at.length])]
    if (i) s.lineTo(a.x, a.y)
    else s.moveTo(a.x, a.y)
    s.quadraticCurveTo(p.x, p.y, b.x, b.y)
  })
  s.closePath()
  return s
}
const mirror = (half: Points): Points => [...half, ...half.map(([x, y]): [number, number] => [-x, y]).reverse()]
const box = (x: number, y: number, w: number, h: number): Points => [[x - w / 2, y + h / 2], [x + w / 2, y + h / 2], [x + w / 2, y - h / 2], [x - w / 2, y - h / 2]]

/** Reparte la textura sobre el rectángulo de medio ancho W y medio alto H. */
function flatUv(geo: BufferGeometry, W: number, H: number): BufferGeometry {
  const p = geo.getAttribute('position')
  geo.setAttribute('uv', new Float32BufferAttribute(Array.from({ length: p.count }, (_, i) => [(p.getX(i) + W) / 2 / W, (p.getY(i) + H) / 2 / H]).flat(), 2))
  return geo
}

const slab = (shape: Shape, depth: number, bevel: number) =>
  new ExtrudeGeometry(shape, { depth, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 20 }).translate(0, 0, -depth / 2)

const PX = 16 // px por unidad
/** Cuerpo de carbono con lo que se pinte encima. */
function carbonBody(shape: Shape, W: number, H: number, depth: number, paint: (g: CanvasRenderingContext2D, at: (x: number, y: number) => [number, number]) => void): Mesh {
  const g = canvas(2 * W * PX, 2 * H * PX)
  const tow = 1.7 * PX
  for (let j = 0; j * tow < 2 * H * PX; j++) for (let i = 0; i * tow < 2 * W * PX; i++) {
    g.fillStyle = (i + j) % 4 < 2 ? '#26282c' : '#121316'
    g.fillRect(i * tow, j * tow, tow, tow)
  }
  paint(g, (x, y) => [(x + W) * PX, (H - y) * PX])
  return new Mesh(flatUv(slab(shape, depth, 0.7), W, H), [new MeshPhysicalMaterial({ map: texture(g), roughness: 0.42, metalness: 0.15, clearcoat: 0.9, clearcoatRoughness: 0.12 }), black])
}

function screen(g: CanvasRenderingContext2D, [x, y]: [number, number], w: number, h: number) {
  const [W, H] = [w * PX, h * PX]
  g.fillStyle = '#04060a'
  g.beginPath(); g.roundRect(x - W / 2, y - H / 2, W, H, PX); g.fill()
  g.fillStyle = '#0e3a63'
  g.fillRect(x - W / 2 + PX, y - H / 2 + PX, W * 0.26, H - 2 * PX)
  g.fillStyle = '#7a1518'
  g.fillRect(x + W / 2 - PX - W * 0.26, y - H / 2 + PX, W * 0.26, H - 2 * PX)
  g.fillStyle = '#fff'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = `700 ${H * 0.86}px ${FONT}`
  g.fillText('4', x, y + H * 0.04)
}

/** Botones y mandos: [x, y, radio, alto, color]; con aro, un mando giratorio con su raya. */
function controls(g: Group, z: number, list: Array<[number, number, number, number, string, string?]>) {
  for (const [x, y, r, h, color, hoop] of list) {
    const knob = new Mesh(new CylinderGeometry(r * 0.88, r, h, 28).rotateX(Math.PI / 2), new MeshPhysicalMaterial({ color, roughness: 0.35, clearcoat: 0.6, emissive: color, emissiveIntensity: 0.16 }))
    knob.position.set(x, y, z + h / 2)
    g.add(knob)
    if (!hoop) continue
    const lip = new Mesh(new TorusGeometry(r + 0.55, 0.6, 10, 32), new MeshPhysicalMaterial({ color: hoop, roughness: 0.35, metalness: 0.3, emissive: hoop, emissiveIntensity: 0.2 }))
    lip.position.set(x, y, z + 0.3)
    const mark = new Mesh(new CylinderGeometry(0.4, 0.4, r, 8), new MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.5 }))
    mark.position.set(x, y + r * 0.45, z + h)
    g.add(lip, mark)
  }
}

function lights(g: Group, y: number, z: number, step: number) {
  controls(g, z, ['#19e052', '#19e052', '#19e052', '#ff2b1c', '#ff2b1c', '#ff2b1c', '#2b7bff', '#2b7bff', '#2b7bff'].map((c, i) => [(i - 4) * step, y, 0.85, 0.5, c]))
}

const badge = (k: KeySpec, logo: HTMLImageElement | undefined, r: number, y: number, z: number, color = '#f5f3ec') => {
  const c = canvas(256, 256)
  c.drawImage(stamp(256, 236, color, logo, k.initials), 0, 0)
  const m = new Mesh(new CircleGeometry(r, 40), print(texture(c)))
  m.position.set(0, y, z)
  return m
}

/** Puños a los dos lados, gruesos y redondeados. */
function grips(g: Group, right: Points, r: number, depth: number, material: MeshPhysicalMaterial) {
  for (const s of [1, -1]) g.add(new Mesh(slab(rounded(right.map(([x, y]): [number, number] => [x * s, y]), r), depth, 1.6), material))
}

type Build = (g: Group, k: KeySpec, logo?: HTMLImageElement) => number

/** Fórmula: caja rectangular de carbono, pantalla grande, tres giratorios abajo y puños de silicona del color del coche. */
const formula: Build = (g, k, logo) => {
  const [W, H] = [27, 17]
  const body = rounded(mirror([[0, 15], [20, 15], [25, 10], [25, -10], [20, -15], [9, -15], [7, -12.5], [0, -12.5]]), 2.6)
  for (const s of [1, -1]) body.holes.push(new Path(rounded(box(s * 18.6, -0.5, 3.6, 17), 1.6).getPoints(8)))
  g.add(carbonBody(body, W, H, 3.6, (c, at) => {
    screen(c, at(0, 4.4), 17, 9.6)
    c.fillStyle = k.color!
    for (const s of [1, -1]) { c.beginPath(); c.moveTo(...at(s * 12, 15.8)); c.lineTo(...at(s * 26, 15.8)); c.lineTo(...at(s * 26, 9)); c.lineTo(...at(s * 17, 12.6)); c.fill() }
  }))
  grips(g, [[21.6, 10], [25, 10.5], [26.6, 6], [26.4, -8], [24, -12], [21.4, -10]], 2, 5, new MeshPhysicalMaterial({ color: k.color, roughness: 0.6 }))
  lights(g, 12, 2.4, 1.85)
  controls(g, 2.4, [
    ...[1, -1].flatMap((s): Array<[number, number, number, number, string]> => [[s * 12.6, 9.6, 1.5, 1.2, s > 0 ? '#ff2b1c' : '#19c04a'], [s * 12.6, 5.6, 1.5, 1.2, s > 0 ? '#ffd000' : '#f4f4f4'], [s * 12.6, 1.6, 1.5, 1.2, s > 0 ? '#2b7bff' : '#ff8a00'], [s * 12.6, -2.4, 1.5, 1.2, s > 0 ? '#f4f4f4' : '#ffd000']]),
    [-9.6, -8.4, 2.5, 1.8, '#1a1b1e', '#ff2b1c'], [9.6, -8.4, 2.5, 1.8, '#1a1b1e', '#2b7bff'], [0, -9.4, 2, 1.8, '#1a1b1e', '#ffd000'],
  ])
  g.add(badge(k, logo, 3.1, -3.9, 2.55))
  return 15
}

/** Hypercar y prototipo: más alto, con asas cerradas de ante, botones alrededor de la pantalla y tres selectores de colores. */
const proto: Build = (g, k, logo) => {
  const [W, H] = [27, 20]
  const body = rounded(mirror([[0, 18], [15, 18], [23, 15], [25.5, 8], [25, -9], [20, -16], [11, -18], [0, -18]]), 5)
  for (const s of [1, -1]) body.holes.push(new Path(rounded(([[16.2, 8], [20.4, 8], [20.6, -7], [17, -11], [15, -4]] as Points).map(([x, y]) => [x * s, y]), 1.8).getPoints(8)))
  g.add(carbonBody(body, W, H, 3.6, (c, at) => {
    screen(c, at(0, 5), 15, 9)
    c.fillStyle = k.color!
    c.beginPath(); c.moveTo(...at(-20, 19)); c.lineTo(...at(20, 19)); c.lineTo(...at(16, 14.6)); c.lineTo(...at(-16, 14.6)); c.fill()
  }))
  grips(g, [[21, 13], [25, 12], [26.8, 6], [26.4, -8], [22.6, -14.5], [19.4, -13], [22, -7], [22, 7]], 2.4, 5.4, suede)
  lights(g, 12.2, 2.4, 1.7)
  controls(g, 2.4, [
    ...[1, -1].flatMap((s): Array<[number, number, number, number, string]> => [[s * 10.8, 9.4, 1.5, 1.2, s > 0 ? '#ff2b1c' : '#ffd000'], [s * 11.4, 5.4, 1.5, 1.2, s > 0 ? '#19c04a' : '#2b7bff'], [s * 11.4, 1.4, 1.5, 1.2, s > 0 ? '#ffd000' : '#f4f4f4'], [s * 17.4, 12, 1.4, 1.2, s > 0 ? '#ff8a00' : '#19c04a']]),
    [-9, -7, 2.7, 1.8, '#1a1b1e', '#f4f4f4'], [0, -8.4, 2.7, 1.8, '#1a1b1e', '#2b7bff'], [9, -7, 2.7, 1.8, '#1a1b1e', '#ffd000'],
    [-5, -14, 1.4, 1.2, '#ff2b1c'], [5, -14, 1.4, 1.2, '#19c04a'],
  ])
  g.add(badge(k, logo, 2.5, -2.4, 2.55))
  return 18
}

/** GT: dos asas gruesas de ante, sin aro por arriba, cuatro giratorios con aro de color y la marca en lo alto. */
const gt: Build = (g, k, logo) => {
  const [W, H] = [28, 20]
  const body = rounded(mirror([[0, 13], [9, 14.5], [19, 12], [22, 6], [22, -8], [17, -14.5], [9, -14], [0, -12.5]]), 4)
  for (const s of [1, -1]) body.holes.push(new Path(rounded(([[14.6, 2.6], [19.6, 1.4], [19.4, -7.6], [15.6, -10.6], [13.4, -5]] as Points).map(([x, y]) => [x * s, y]), 1.8).getPoints(8)))
  g.add(carbonBody(body, W, H, 3.4, (c, at) => {
    c.strokeStyle = k.color!
    c.lineWidth = 0.9 * PX
    c.beginPath(); c.moveTo(...at(-12, 13.2)); c.lineTo(...at(-10.2, -13)); c.moveTo(...at(12, 13.2)); c.lineTo(...at(10.2, -13)); c.stroke()
  }))
  grips(g, [[12, 17.5], [18, 17.5], [24, 12.5], [27, 4], [26.6, -7], [22, -15.5], [15, -18], [12, -16.4], [18.6, -11], [21, -5], [21, 4], [18.4, 10.5], [13, 13.4]], 3, 5.4, suede)
  // el hilo de las costuras, del color del coche
  for (const s of [1, -1]) {
    const seam = new Mesh(new TorusGeometry(22.5, 0.35, 6, 40, 1.25), new MeshPhysicalMaterial({ color: k.color, roughness: 0.8 }))
    seam.rotation.z = s > 0 ? -0.62 : Math.PI - 0.62
    seam.position.set(s * 1.6, 0, 4.3)
    g.add(seam)
  }
  controls(g, 2.3, [
    [-5.4, 2.6, 2.4, 1.8, '#1a1b1e', '#ff2b1c'], [5.4, 2.6, 2.4, 1.8, '#1a1b1e', '#19c04a'], [-5.4, -5.4, 2.4, 1.8, '#1a1b1e', '#2b7bff'], [5.4, -5.4, 2.4, 1.8, '#1a1b1e', '#ffd000'],
    ...[1, -1].flatMap((s): Array<[number, number, number, number, string]> => [[s * 13.6, 9.6, 1.4, 1.2, s > 0 ? '#ff2b1c' : '#ffd000'], [s * 16.4, 5.6, 1.4, 1.2, s > 0 ? '#2b7bff' : '#19c04a'], [s * 11.6, 5.4, 1.4, 1.2, s > 0 ? '#ffd000' : '#ff8a00']]),
  ])
  g.add(badge(k, logo, 3, 9.2, 2.45))
  return 13.6
}

/** Volante redondo de ante con la marca de centro arriba: tres radios negros y botones (turismos y rallies) o aluminio taladrado (NASCAR). */
const round = (stock: boolean): Build => (g, k, logo) => {
  const R = 22.5
  g.add(new Mesh(new TorusGeometry(R, 2.9, 20, 96), suede))
  const mark = new Mesh(new TorusGeometry(R, 3.02, 20, 12, 0.2), new MeshPhysicalMaterial({ color: stock ? 0xe10600 : 0xffd000, roughness: 0.7 }))
  mark.rotation.z = Math.PI / 2 - 0.1
  g.add(mark)
  for (const a of stock ? [0.12, Math.PI - 0.12, -Math.PI / 2] : [0, Math.PI, -Math.PI / 2]) {
    const spoke = rounded([[5, 4.6], [21, 2.6], [21, -2.6], [5, -4.6]], 0.8)
    for (const [x, r] of stock ? [[10.4, 1.7], [14.2, 1.4], [17.6, 1.1]] : []) spoke.holes.push(new Path().absarc(x, 0, r, 0, Math.PI * 2, true))
    const m = new Mesh(slab(spoke, 1.6, 0.4), stock ? alloy : black)
    m.rotation.z = a
    g.add(m)
  }
  const hub = new Mesh(new CylinderGeometry(8.6, 9.4, 4.4, 48).rotateX(Math.PI / 2), new MeshPhysicalMaterial({ color: k.color, roughness: 0.45, clearcoat: 0.5 }))
  hub.position.z = 1.4
  g.add(hub, badge(k, logo, 6.6, 0, 3.7))
  if (!stock) controls(g, 1, [[-12.6, 1.9, 1.4, 1.4, '#ff2b1c'], [-12.6, -1.9, 1.4, 1.4, '#19c04a'], [12.6, 1.9, 1.4, 1.4, '#2b7bff'], [12.6, -1.9, 1.4, 1.4, '#ffd000'], [0, -13, 1.6, 1.4, '#f4f4f4']])
  return R + 2.6
}

const BUILD: Record<WheelKind, Build> = { formula, proto, gt, touring: round(false), stock: round(true) }

export async function wheelCharm(k: KeySpec): Promise<Group> {
  const [logo] = await Promise.all([k.logo ? image(k.logo).catch(() => undefined) : undefined, document.fonts.load(`700 40px ${FONT}`).catch(() => undefined)])
  const wheel = new Group()
  const top = BUILD[k.wheel ?? 'touring'](wheel, { ...k, color: k.color ?? '#e10600' }, logo)
  // la cadenita: eslabones alternos hasta la armella soldada en lo alto del volante
  const charm = new Group()
  const LINK = 4.1
  for (let i = 0; i < 4; i++) {
    const link = new Mesh(new TorusGeometry(2.5, 0.72, 10, 24), nickel)
    link.scale.y = 1.25
    link.position.y = -1.6 - i * LINK
    link.rotation.y = i % 2 ? 0.25 : 1.35
    charm.add(link)
  }
  wheel.scale.setScalar(0.92)
  // gira sobre su armella, que es de donde tira la cadena
  wheel.children.forEach((c) => { c.position.y -= top })
  wheel.position.y = -1.6 - 3 * LINK - 2.6
  charm.add(wheel)
  return shadowed(charm)
}
