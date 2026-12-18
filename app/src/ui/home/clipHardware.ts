import {
  ACESFilmicToneMapping,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  CylinderGeometry,
  Group,
  LineBasicMaterial,
  LineLoop,
  Mesh,
  Object3D,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  OrthographicCamera,
  Path,
  PMREMGenerator,
  Scene,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
} from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import type { LanyardLayout } from './lanyardLayout'

/**
 * El herraje del cordón como en DiRT 2, renderizado en 3D de verdad con las proporciones de lanyardLayout: la cinta cosida plana y
 * doblada por el ojo de un giratorio, un mosquetón negro corto que engancha una anilla partida negra grande, y la anilla entrando por
 * la ranura (con su muesca) de la funda. El plástico es un plano invisible (solo profundidad) con el agujero recortado: lo que queda
 * detrás se tapa y se repinta apagado, como visto a través del plástico. Refleja un estudio que gira un poco con la inclinación.
 * Un solo renderer para todos los pases; cada uno copia el resultado a su <canvas>.
 */
export type HardwareScene = {
  lay: LanyardLayout
  x: number // centro de la ranura en el canvas (px)
  y: number // canto de arriba de la funda en el canvas (px)
  holeH: number
}

type Stage = { renderer: WebGLRenderer; scene: Scene; camera: OrthographicCamera; rig: Group; key: string }
let stage: Stage | null | undefined

function setup(): Stage | null {
  if (stage !== undefined) return stage
  try {
    const renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, premultipliedAlpha: true })
    renderer.setClearColor(0x000000, 0)
    renderer.toneMapping = ACESFilmicToneMapping
    const scene = new Scene()
    const pmrem = new PMREMGenerator(renderer)
    const room = new RoomEnvironment()
    scene.environment = pmrem.fromScene(room, 0.03).texture
    room.dispose()
    pmrem.dispose()
    const rig = new Group()
    scene.add(rig)
    stage = { renderer, scene, camera: new OrthographicCamera(0, 1, 0, -1, -400, 400), rig, key: '' }
  } catch {
    stage = null
  }
  return stage
}

// plástico negro inyectado (mosquetón, giratorio) y la anilla de acero pavonado negro
const blackPlastic = () => new MeshPhysicalMaterial({ color: 0x0c0d0f, metalness: 0, roughness: 0.45, clearcoat: 0.35, clearcoatRoughness: 0.3 })
const blackSteel = (o: ConstructorParameters<typeof MeshPhysicalMaterial>[0] = {}) =>
  new MeshPhysicalMaterial({ color: 0x2a2c30, metalness: 0.75, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.15, ...o })

// tela de la cinta: jaspeado gris oscuro con canalé y, en la parte cosida, pespunte blanco en caja con aspa
const fabricTex: Partial<Record<'sewn' | 'plain', CanvasTexture>> = {}
function fabric(sewn = true) {
  const k = sewn ? 'sewn' : 'plain'
  let tex = fabricTex[k]
  if (!tex) {
    const cv = document.createElement('canvas')
    cv.width = 128
    cv.height = 128
    const g = cv.getContext('2d')!
    g.fillStyle = '#3a3b40'
    g.fillRect(0, 0, 128, 128)
    for (let i = 0; i < 1400; i++) {
      g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.18)'
      g.fillRect(Math.random() * 128, Math.random() * 128, 2, 1)
    }
    for (let y = 0; y < 128; y += 2) {
      g.fillStyle = 'rgba(0,0,0,0.14)'
      g.fillRect(0, y, 128, 1)
    }
    if (sewn) {
      g.strokeStyle = 'rgba(235,235,230,0.85)'
      g.lineWidth = 2.5
      g.setLineDash([6, 4])
      g.strokeRect(14, 18, 100, 84)
      g.beginPath()
      g.moveTo(14, 18)
      g.lineTo(114, 102)
      g.moveTo(114, 18)
      g.lineTo(14, 102)
      g.stroke()
    }
    tex = new CanvasTexture(cv)
    tex.colorSpace = SRGBColorSpace
    fabricTex[k] = tex
  }
  return new MeshPhysicalMaterial({ map: tex, color: 0x5c5c60, roughness: 0.95, sheen: 0.3, sheenRoughness: 0.9, sheenColor: 0x55555a })
}

/** Ranura europea: alargada con extremos redondos y una muesca arriba en el centro, donde apoya la anilla (y hacia arriba). */
function slotOutline<T extends Path>(p: T, w: number, h: number, ws: number): T {
  const r = h / 2
  const nw = 0.3 * ws
  const nh = 0.35 * h
  p.moveTo(-w / 2 + r, -r)
  p.lineTo(w / 2 - r, -r)
  p.absarc(w / 2 - r, 0, r, -Math.PI / 2, Math.PI / 2, false)
  p.lineTo(nw / 2 + nh, r)
  p.quadraticCurveTo(nw / 2, r, nw / 2, r + nh)
  p.lineTo(-nw / 2, r + nh)
  p.quadraticCurveTo(-nw / 2, r, -nw / 2 - nh, r)
  p.lineTo(-w / 2 + r, r)
  p.absarc(-w / 2 + r, 0, r, Math.PI / 2, (3 * Math.PI) / 2, false)
  return p
}

function build(s: Stage, cw: number, ch: number, h: HardwareScene) {
  s.rig.traverse((o) => (o as Mesh).geometry?.dispose())
  s.rig.clear()
  const L = h.lay
  // de coordenadas del diseño (x desde el centro de la ranura, y desde el canto, hacia abajo) a la escena (y hacia arriba)
  const put = <M extends Object3D>(m: M, x: number, y: number, z = 0) => {
    m.position.set(h.x + x, -(h.y + y), z)
    s.rig.add(m)
    return m
  }
  // el plástico de la funda (solo profundidad) desde el canto hacia abajo, con el agujero recortado
  const sheet = new Shape()
  sheet.moveTo(-h.x, 0).lineTo(cw - h.x, 0).lineTo(cw - h.x, -(ch - h.y)).lineTo(-h.x, -(ch - h.y)).lineTo(-h.x, 0)
  const hole = slotOutline(new Path(), L.ws, h.holeH, L.ws)
  const holePath = new Path(hole.getPoints(24).map((p) => p.clone().setY(p.y - L.slotY)))
  sheet.holes.push(holePath)
  const plastic = new Mesh(new ShapeGeometry(sheet), new MeshBasicMaterial({ colorWrite: false }))
  plastic.renderOrder = 0
  put(plastic, 0, 0)
  // el agujero: hueco oscuro con el labio de abajo cogiendo luz
  const holeShape = slotOutline(new Shape(), L.ws, h.holeH, L.ws)
  const dark = put(new Mesh(new ShapeGeometry(holeShape, 24), new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false })), 0, L.slotY, -1)
  dark.renderOrder = 0
  const lipPts = holeShape.getPoints(24).map((p) => new Vector3(p.x, p.y, 0))
  put(new LineLoop(new BufferGeometry().setFromPoints(lipPts), new LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45 })), 0, L.slotY + 1, 0.5)
  put(new LineLoop(new BufferGeometry().setFromPoints(lipPts), new LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55 })), 0, L.slotY, 0.6)

  // anilla partida: atraviesa la funda por el agujero; la mitad derecha va por detrás del plástico y se ve apagada a través de él
  const ringGeo = new TorusGeometry(L.ry, L.tube, 20, 96)
  const ring = put(new Mesh(ringGeo, blackSteel()), L.ringX, L.ringY, L.ringZ)
  ring.rotation.y = L.turn
  ring.renderOrder = 1
  const ghost = put(new Mesh(ringGeo, blackSteel({ transparent: true, opacity: 0.3, depthTest: false, depthWrite: false })), L.ringX, L.ringY, L.ringZ)
  ghost.rotation.y = L.turn
  ghost.renderOrder = 2

  // mosquetón de llavero: cuerpo recto, curva que abraza la anilla por arriba y gatillo; en el plano perpendicular a la anilla
  const plasticMat = blackPlastic()
  const r = L.hookR
  const cy = -L.hookLen
  const pts: [number, number][] = [[0, 0], [0, cy * 0.5], [0, cy]]
  for (let i = 1; i <= 12; i++) {
    const a = (i / 12) * Math.PI
    pts.push([r - r * Math.cos(a), cy - r * Math.sin(a)])
  }
  pts.push([2 * r, cy + 1.3 * r], [1.75 * r, cy + 1.9 * r])
  const tubeOf = (p: [number, number][], rad: number) =>
    new Mesh(new TubeGeometry(new CatmullRomCurve3(p.map(([z, y]) => new Vector3(0, y, z))), 72, rad, 14), plasticMat)
  const hook = new Group()
  hook.add(tubeOf(pts, 0.075 * L.ws))
  hook.add(tubeOf([[0.2 * r, cy + 0.6 * L.hookLen], [1.1 * r, cy + 2.6 * r], [1.75 * r, cy + 1.95 * r]], 0.035 * L.ws))
  hook.scale.set(0.5, 1, 1) // plástico moldeado: plano, no redondo como un alambre
  hook.rotation.y = L.turn
  put(hook, L.hookX, L.hookTop, L.hookZ)

  // giratorio: barril, cuello y ojo rectangular tan ancho como la cinta
  put(new Mesh(new CylinderGeometry(0.05 * L.ws, 0.04 * L.ws, L.barrelH, 28), plasticMat), L.hookX, L.hookTop - L.barrelH / 2, L.hookZ)
  const neckH = 0.03 * L.ws + 2
  put(new Mesh(new CylinderGeometry(0.022 * L.ws, 0.022 * L.ws, neckH, 16), plasticMat), L.hookX, L.eyeBottom + neckH / 2 - 1, L.hookZ)
  const eyePts: Vector3[] = []
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2
    const sx = Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.3)
    const sy = Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.3)
    eyePts.push(new Vector3((sx * L.eyeW) / 2, (sy * L.eyeH) / 2, 0))
  }
  put(new Mesh(new TubeGeometry(new CatmullRomCurve3(eyePts, true), 96, L.eyeTube, 10, true), plasticMat), L.hookX, L.eyeBottom - L.eyeH / 2, L.hookZ)

  // la cinta: los dos lados cosidos planos (pespunte en caja con aspa) y doblados por la barra de arriba del ojo
  const sewn = put(new Mesh(new BoxGeometry(L.ribbonW, L.sewnH + 2, 0.02 * L.ws), fabric()), L.hookX, L.sewnTop + L.sewnH / 2, L.hookZ + L.eyeTube + 1)
  sewn.renderOrder = 1
  const fold = put(new Mesh(new CylinderGeometry(L.eyeTube + 1.2, L.eyeTube + 1.2, L.ribbonW, 20), fabric(false)), L.hookX, L.barY, L.hookZ)
  fold.rotation.z = Math.PI / 2
}

/** Pinta el herraje en su canvas. Devuelve false si no hay WebGL (entonces se queda el dibujo de CSS). */
export function paintClip(target: HTMLCanvasElement, h: HardwareScene, tilt: { tx: number; ty: number }): boolean {
  const s = setup()
  if (!s) return false
  const cw = target.clientWidth
  const ch = target.clientHeight
  if (!cw || !ch) return true
  const key = `${cw}x${ch}:${h.x}:${h.y}:${h.holeH}:${h.lay.ws}:${h.lay.ribbonW}`
  if (s.key !== key) {
    s.key = key
    build(s, cw, ch, h)
    Object.assign(s.camera, { left: 0, right: cw, top: 0, bottom: -ch })
    s.camera.position.set(0, 0, 200)
    s.camera.updateProjectionMatrix()
  }
  // al inclinar el pase, el estudio gira un poco: los brillos corren por el plástico y el metal
  s.scene.environmentRotation.set(0.55 + tilt.ty * 0.35, -0.6 + tilt.tx * 0.6, 0)
  const dpr = Math.min(devicePixelRatio || 1, 2)
  s.renderer.setPixelRatio(dpr)
  s.renderer.setSize(cw, ch, false)
  s.renderer.render(s.scene, s.camera)
  const W = Math.round(cw * dpr)
  const H = Math.round(ch * dpr)
  if (target.width !== W || target.height !== H) {
    target.width = W
    target.height = H
  }
  const ctx = target.getContext('2d')
  if (!ctx) return false
  ctx.clearRect(0, 0, W, H)
  ctx.drawImage(s.renderer.domElement, 0, 0, W, H)
  return true
}
