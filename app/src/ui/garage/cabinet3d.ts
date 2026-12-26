// El armario de llaves en 3D. Cada balda es una caja de roble con fondo, iluminada desde arriba a la izquierda, y se pinta en su propio
// <canvas> detrás de los botones: así la página sigue siendo HTML normal (foco, lector de pantalla, clics) y solo se dibuja lo que se mueve.
import {
  CanvasTexture, CatmullRomCurve3, CylinderGeometry, DirectionalLight, EquirectangularReflectionMapping, Group, HemisphereLight, ImageBitmapLoader, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, PlaneGeometry,
  RepeatWrapping, Scene, SphereGeometry, SRGBColorSpace, Texture, TubeGeometry, Vector3, WebGLRenderer, type BufferGeometry, type Object3D,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { keychain, RING, type Keychain, type KeySpec } from './keyMeshes'
import { texture } from './keyParts'
import { nudge, sway, type Pendulum } from './swing'
import { watchTilt } from '../../lib/tilt'

const LEAN = 0.24 // radianes que se ladea un llavero con el móvil inclinado del todo: más, la perspectiva deforma la llave

/** Fondo de las baldas, en px de la página. */
const DEPTH = 78
const HANG_Z = -DEPTH + 34
const BLEED = 18 // lo que ocupa el marco alrededor
const GRAIN = 1300 // px que ocupa una foto de la madera (1,8 m)
const RAIL = { up: 15, down: 19, deep: 9 } // el listón donde van atornillados los ganchos

interface Hanging {
  id: string
  chain: Keychain
  hang: Pendulum
  key: Pendulum
  fob: Pendulum
  twist: Pendulum
  /** 0 en el gancho, 1 en la mano */
  lift: Pendulum
  target: number
  home: Vector3
  shelf: Shelf
}
interface Shelf {
  el: HTMLElement
  view: HTMLCanvasElement
  box: DOMRect
  group: Group
  /** centro de la vista: x del armario, y de la balda; z, lo lejos que está la cámara */
  eye: { x: number; y: number; z: number }
  light: { x: number; w: number }
  /** dónde cuelga cada coche de esta balda */
  spots: Array<{ id: string; home: Vector3; scale: number; side?: 1 | -1 }>
}

type Wood = Record<'map' | 'normalMap' | 'roughnessMap', Texture>
interface Studio {
  renderer: WebGLRenderer
  scene: Scene
  camera: PerspectiveCamera
  sun: DirectionalLight
  walnut: Wood
  oak: Wood
  size: [number, number]
}
let studio: Promise<Studio> | undefined
// los llaveros ya montados se guardan para la próxima vez que se abra el garaje. shortcut: no se tira ninguno; con miles de coches habría que poner un tope
const kept = new Map<string, Keychain>()
/** Deja que la página pinte y atienda al ratón entre una pieza y la siguiente. Con la ventana escondida no hay fotogramas: se sigue igual. */
const breathe = () => new Promise<void>((ok) => {
  const late = setTimeout(ok, 60)
  requestAnimationFrame(() => { clearTimeout(late); setTimeout(ok, 0) })
})

/** Un solo renderer para toda la sesión: crear y tirar contextos WebGL al entrar y salir del garaje acaba agotándolos. */
function setup(): Promise<Studio> {
  studio ??= (async () => {
    const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' })
    renderer.debug.checkShaderErrors = import.meta.env.DEV // preguntarlo obliga a esperar a la tarjeta gráfica
    renderer.toneMapping = NeutralToneMapping
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = PCFShadowMap
    const scene = new Scene()
    // un estudio de fotografía de verdad: es lo que se refleja en el metal y en el plástico de las llaves
    const hdr = await new HDRLoader().loadAsync(`${import.meta.env.BASE_URL}art/garage/studio.hdr`)
    hdr.mapping = EquirectangularReflectionMapping
    scene.environment = hdr
    scene.environmentIntensity = 0.8
    scene.environmentRotation.y = 2.4
    scene.add(new HemisphereLight(0xfff4e6, 0x3a2414, 0.3))
    const sun = new DirectionalLight(0xfff3e4, 3.5)
    sun.castShadow = true
    sun.shadow.mapSize.set(4096, 1024)
    sun.shadow.radius = 3.2
    sun.shadow.bias = -0.0006
    sun.shadow.normalBias = 0.6
    scene.add(sun, sun.target)
    const load = async (name: string, color = false) => {
      // como mapa de bits se descomprime en otro hilo; con una imagen normal lo haría la pantalla, parada, al pintarla
      const t = new Texture(await new ImageBitmapLoader().setOptions({ imageOrientation: 'flipY', colorSpaceConversion: 'none', premultiplyAlpha: 'none' }).loadAsync(`${import.meta.env.BASE_URL}art/garage/${name}.webp`))
      t.flipY = false
      t.needsUpdate = true
      if (color) t.colorSpace = SRGBColorSpace
      t.wrapS = t.wrapT = RepeatWrapping
      t.anisotropy = 8
      return t
    }
    const wood = async (name: string): Promise<Wood> => {
      const [map, normalMap, roughnessMap] = await Promise.all([load(name, true), load(`${name}-n`), load(`${name}-r`)])
      return { map, normalMap, roughnessMap }
    }
    const [walnut, oak] = await Promise.all([wood('walnut'), wood('oak')])
    for (const t of [...Object.values(walnut), ...Object.values(oak)]) {
      renderer.initTexture(t) // subirlas todas en el primer pintado paraba la app: una por fotograma
      await breathe()
    }
    return { renderer, scene, camera: new PerspectiveCamera(), sun, walnut, oak, size: [0, 0] as [number, number] }
  })()
  studio.catch(() => { studio = undefined })
  return studio
}

/** Una tabla: canto redondeado y la veta siguiendo su largo, a escala real y distinta en cada una. */
function board(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, material: MeshPhysicalMaterial, seed: number, radius = 2.4): Mesh {
  const [w, h, d] = [x1 - x0, y1 - y0, z1 - z0]
  const geo = new RoundedBoxGeometry(w, h, d, 3, Math.min(radius, w / 3, h / 3, d / 3))
  const p = geo.getAttribute('position')
  const n = geo.getAttribute('normal')
  const uv = geo.getAttribute('uv')
  const tall = h > w
  const shift = (seed * 0.377) % 1
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]
    const face = Math.abs(n.getZ(i)) > 0.6 ? 'z' : Math.abs(n.getY(i)) > Math.abs(n.getX(i)) ? 'y' : 'x'
    const along = tall ? y : x
    const across = face === 'z' ? (tall ? x : y) : z
    uv.setXY(i, across / GRAIN + shift * 2.3, along / GRAIN + shift)
  }
  const mesh = new Mesh(geo, material)
  mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

/** Gancho de latón: rosetón atornillado, varilla hacia fuera y punta hacia arriba. El origen es donde se apoya la anilla. */
function hookMesh(brass: MeshPhysicalMaterial): Group {
  const g = new Group()
  const reach = HANG_Z + DEPTH - RAIL.deep
  const base = new Mesh(new CylinderGeometry(9.5, 10.5, 2.6, 36).rotateX(Math.PI / 2), brass)
  base.position.set(0, 2, -reach + 1.3)
  const dome = new Mesh(new SphereGeometry(6, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.55), brass)
  dome.position.set(0, 2, -reach + 2.6)
  const path = new CatmullRomCurve3([[2, -reach + 2], [1.5, -reach + 14], [-2, -6], [-2.4, 2], [0.5, 9], [6, 12.5], [11, 13]].map(([y, z]) => new Vector3(0, y, z)))
  const rod = new Mesh(new TubeGeometry(path, 48, 2.1, 14), brass)
  const tip = new Mesh(new SphereGeometry(3, 20, 14), brass)
  tip.position.set(0, 12, 13)
  g.add(base, dome, rod, tip)
  g.traverse((m) => { m.castShadow = m.receiveShadow = true })
  return g
}

/** Chapa de acero cepillado con la categoría grabada, atornillada al montante. */
function plaque(text: string, w: number, h: number): Group {
  const k = 4
  const c = document.createElement('canvas')
  c.width = w * k
  c.height = h * k
  const g = c.getContext('2d')!
  g.fillStyle = '#a3a8ae'
  g.fillRect(0, 0, c.width, c.height)
  for (let i = 0; i < c.width * 3; i++) {
    g.fillStyle = `rgba(${i % 2 ? '255,255,255' : '40,44,50'},${Math.random() * 0.13})`
    g.fillRect(Math.random() * c.width, Math.random() * c.height - c.height * 0.3, 1, c.height * (0.2 + Math.random() * 0.6))
  }
  g.translate(c.width / 2, c.height / 2)
  g.rotate(-Math.PI / 2)
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  const size = w * k * 0.56
  g.font = `400 ${size}px "Saira Stencil One", sans-serif`
  const fit = Math.min(1, ((h - 44) * k) / g.measureText(text).width)
  g.scale(fit, fit)
  // grabado: el filo de abajo coge luz y el fondo queda oscuro
  g.fillStyle = 'rgba(255,255,255,.9)'
  g.fillText(text, -k * 0.4, k * 0.5 + size * 0.04)
  g.fillStyle = '#23262a'
  g.fillText(text, 0, size * 0.04)
  const metal = new MeshPhysicalMaterial({ map: texture(g), metalness: 0.9, roughness: 0.38 })
  const out = new Group()
  const plate = new Mesh(new RoundedBoxGeometry(w, h, 2.4, 3, 1), metal)
  plate.position.z = 1.2
  out.add(plate)
  const screw = new MeshPhysicalMaterial({ color: 0x9ea2a7, metalness: 1, roughness: 0.32 })
  const slot = new MeshBasicMaterial({ color: 0x141414 })
  for (const [y, a] of [[h / 2 - 10, 0.5], [10 - h / 2, 2.1]]) {
    const head = new Mesh(new CylinderGeometry(4, 4.6, 1.8, 28).rotateX(Math.PI / 2), screw)
    head.position.set(0, y, 3.1)
    const cut = new Mesh(new PlaneGeometry(6.4, 1.1), slot)
    cut.position.set(0, y, 4.05)
    cut.rotation.z = a
    out.add(head, cut)
  }
  out.traverse((m) => { m.castShadow = m.receiveShadow = true })
  return out
}

/** La penumbra de los rincones: una caja con fondo recibe menos luz junto a los cantos. */
function corners(w: number, h: number): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 256
  const g = c.getContext('2d')!
  const side = (x0: number, y0: number, x1: number, y1: number, a: number) => {
    const l = g.createLinearGradient(x0, y0, x1, y1)
    l.addColorStop(0, `rgba(10,6,3,${a})`)
    l.addColorStop(0.4, `rgba(10,6,3,${a * 0.35})`)
    l.addColorStop(1, 'rgba(10,6,3,0)')
    g.fillStyle = l
    g.fillRect(0, 0, 512, 256)
  }
  const [px, py] = [512 / w, 256 / h]
  side(0, 0, 90 * px, 0, 0.75)
  side(512, 0, 512 - 90 * px, 0, 0.6)
  side(0, 0, 0, 110 * py, 0.8)
  side(0, 256, 0, 256 - 60 * py, 0.6)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

export interface Cabinet {
  /** la llave que se tiene en la mano (la de la ficha abierta) */
  pick(id?: string): void
  dispose(): void
}

export async function mountCabinet(root: HTMLElement, keys: Map<string, KeySpec>, picked?: string): Promise<Cabinet> {
  const s = await setup()
  await document.fonts.load('20px "Saira Stencil One"').catch(() => undefined)
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  const walnut = new MeshPhysicalMaterial({ ...s.walnut, color: 0x9c9490, specularIntensity: 0.35 })
  const oak = new MeshPhysicalMaterial({ ...s.oak, color: 0xb5aeb0, specularIntensity: 0.5 })
  const brass = new MeshPhysicalMaterial({ color: 0xc59a4e, metalness: 1, roughness: 0.27 })
  const own = new Set<BufferGeometry>()
  const shelves: Shelf[] = []
  const hanging = new Map<string, Hanging>()
  const chains = new Map<string, Keychain>()
  let closed = false
  let held = picked
  const cells = [...root.querySelectorAll<HTMLElement>('.shelf')]
  /** el tamaño con el que está hecho el armario, y el del lienzo donde cabe su balda más grande */
  let made = ''
  let stage: [number, number] = [0, 0]
  let turn = 0
  const measured = () => `${root.offsetWidth}x${root.offsetHeight}`

  const clear = () => {
    for (const h of shelves) {
      h.group.removeFromParent()
      h.view.remove()
    }
    for (const g of own) g.dispose()
    own.clear()
    shelves.length = 0
  }

  function start() {
    turn++
    clear()
    made = measured()
    stage = [Math.max(0, ...cells.map((el) => el.offsetWidth)) + 2 * BLEED, Math.max(0, ...cells.map((el) => el.offsetHeight)) + 2 * BLEED]
  }
  /** Rehace el armario entero de una vez: al cambiar de tamaño no puede verse a medias. */
  function layout() {
    start()
    cells.forEach((_, n) => build(n))
    paint(new Set(shelves))
  }
  /** Lo monta por primera vez, una balda por fotograma. */
  async function unfold() {
    start()
    const mine = turn
    for (let n = 0; n < cells.length; n++) {
      const shelf = build(n)
      if (!shelf) return
      if (!n) {
        // los materiales se compilan sin parar la pantalla; las demás baldas llevan los mismos
        shelf.group.visible = true
        await s.renderer.compileAsync(shelf.group, s.camera, s.scene).catch(() => undefined)
        shelf.group.visible = false
      }
      if (closed || mine !== turn) return
      paint(new Set([shelf]))
      await breathe()
      if (closed || mine !== turn) return
    }
  }

  /** Lee dónde ha puesto la página una balda, su chapa y sus ganchos, y construye la madera alrededor. */
  function build(n: number): Shelf | undefined {
    const at = root.getBoundingClientRect()
    if (!at.width) return undefined
    const rects = cells.map((el) => el.getBoundingClientRect())
    const [left, right] = [Math.min(...rects.map((r) => r.left)), Math.max(...rects.map((r) => r.right))]
    const [top, bottom] = [Math.min(...rects.map((r) => r.top)), Math.max(...rects.map((r) => r.bottom))]
    const el = cells[n]
    const r = rects[n]
    const inner = el.querySelector('ul')!.getBoundingClientRect()
    if (!inner.width || !inner.height) return undefined // la balda se está quitando o aún no se ve: no hay dónde dibujar
    const edge = { l: r.left - left < 2 ? BLEED : 0, r: right - r.right < 2 ? BLEED : 0, t: r.top - top < 2 ? BLEED : 0, b: bottom - r.bottom < 2 ? BLEED : 0 }
    // distancia de la cámara al frente: más lejos cuanto más ancho, para que los extremos no se deformen,
    // y cuanto más alta la balda, para que el suelo no suba hasta tapar las etiquetas de abajo
    const EYE = Math.max(1500, at.width * 1.35, r.height * 3.6)
    const eye = { x: at.left + at.width / 2, y: r.top + r.height * 0.4, z: EYE }
    const X = (x: number, z = 0) => ((x - eye.x) * (EYE - z)) / EYE
    const Y = (y: number, z = 0) => ((eye.y - y) * (EYE - z)) / EYE
    const group = new Group()
    const add = <T extends Mesh | Group>(m: T, x?: number, y?: number, z?: number): T => {
      if (x !== undefined) m.position.set(x, y!, z!)
      group.add(m)
      m.traverse((c) => { if (c instanceof Mesh) own.add(c.geometry) })
      return m
    }
    const [x0, x1, yTop, yBottom] = [X(inner.left), X(inner.right), Y(inner.top), Y(inner.bottom)]
    const outer = { l: X(r.left), r: X(r.right), t: Y(r.top), b: Y(r.bottom) }

    // fondo: tablas machihembradas de roble, cada una con su veta y una junta en bisel
    const planks = Math.max(3, Math.round((x1 - x0) / 104))
    const pw = (x1 - x0 + 90) / planks
    for (let i = 0; i < planks; i++) add(board(x0 - 45 + i * pw, x0 - 45 + (i + 1) * pw, yBottom - 50, yTop + 50, -DEPTH - 14, -DEPTH, oak, n * 7.3 + i * 1.9, 1.7))
    const [w, h] = [((x1 - x0) * (EYE + DEPTH)) / EYE, ((yTop - yBottom) * (EYE + DEPTH)) / EYE]
    const shade = add(new Mesh(new PlaneGeometry(x1 - x0, yTop - yBottom), new MeshBasicMaterial({ map: corners(w, h), transparent: true, depthWrite: false, toneMapped: false })), (x0 + x1) / 2, (yTop + yBottom) / 2, -DEPTH + 0.4)
    shade.renderOrder = 1

    // techo, balda y montantes; lo de fuera del marco solo hace falta para la sombra
    add(board(outer.l - 200, outer.r + 200, yTop, Y(r.top - edge.t) + (edge.t ? 0 : 30), -DEPTH, edge.t ? 3 : -1, walnut, n + 3))
    add(board(outer.l - 200, outer.r + 200, Y(r.bottom + edge.b), yBottom, -DEPTH, 3, walnut, n * 1.7 + 1))
    add(board(outer.l, x0, outer.b - 60, outer.t + 60, -DEPTH, 0, walnut, n * 2.1 + 5))
    add(board(x1, x1 + 64, outer.b - 60, outer.t + 60, -DEPTH, 0, walnut, n * 2.1 + 8))
    if (edge.l) add(board(X(r.left - BLEED), outer.l, outer.b - 80, outer.t + 80, -DEPTH, 6, walnut, 11))
    if (edge.r) add(board(outer.r, X(r.right + BLEED), outer.b - 80, outer.t + 80, -DEPTH, 6, walnut, 13))

    const label = el.querySelector<HTMLElement>('.shelf-plaque')
    if (label) {
      const p = label.getBoundingClientRect()
      add(plaque((label.textContent ?? '').toLocaleUpperCase('es'), p.width, p.height), X(p.left + p.width / 2), Y(p.top + p.height / 2), 0)
    }

    const view = document.createElement('canvas')
    view.className = 'shelf-view'
    view.setAttribute('aria-hidden', 'true')
    Object.assign(view.style, { left: `${-edge.l}px`, top: `${-edge.t}px`, width: `${r.width + edge.l + edge.r}px`, height: `${r.height + edge.t + edge.b}px` })
    el.prepend(view)
    const shelf: Shelf = { el, view, box: new DOMRect(r.left - edge.l, r.top - edge.t, r.width + edge.l + edge.r, r.height + edge.t + edge.b), group, eye, light: { x: (x0 + x1) / 2, w: x1 - x0 }, spots: [] }
    shelves.push(shelf)
    s.scene.add(group)
    group.visible = false

    const rails = new Set<number>()
    for (const spot of el.querySelectorAll<HTMLElement>('.hang, .hook-free')) {
      const b = spot.getBoundingClientRect()
      if (!b.width) continue
      if (!rails.has(Math.round(b.top))) {
        rails.add(Math.round(b.top))
        const y = Y(b.top + 12, HANG_Z) + 2
        add(board(x0 - 30, x1 + 30, y - RAIL.down, y + RAIL.up, -DEPTH, -DEPTH + RAIL.deep, walnut, n * 3.1 + rails.size, 2.6))
      }
      const home = new Vector3(X(b.left + b.width / 2, HANG_Z), Y(b.top + 12, HANG_Z), HANG_Z)
      add(hookMesh(brass), home.x, home.y, home.z)
      const id = spot.closest<HTMLElement>('.hook')?.dataset.id
      if (!id) continue
      const scale = (b.width * 1.4) / 160
      // junto a un lateral, el cuero se abre hacia dentro
      const room = 62 * scale + 30
      const middle = b.left + b.width / 2
      shelf.spots.push({ id, home, scale, side: middle - inner.left < room ? 1 : inner.right - middle < room ? -1 : undefined })
    }
    hang(shelf)
    return shelf
  }

  /** Cuelga de su gancho los llaveros de la balda que ya estén montados. */
  function hang(shelf: Shelf) {
    for (const { id, home, scale, side } of shelf.spots) {
      const chain = chains.get(id)
      if (!chain || chain.root.parent === shelf.group) continue
      chain.root.scale.setScalar(scale)
      // las etiquetas, todas hacia el mismo lado: alternadas, dos vecinas se tocan
      chain.side = chain.pair ? 1 : side ?? chain.side
      shelf.group.add(chain.root)
      const still = () => ({ a: 0, v: 0 })
      const was = hanging.get(id)
      const h: Hanging = was ? Object.assign(was, { home, shelf }) : { id, chain, hang: still(), key: still(), fob: still(), twist: still(), lift: { a: id === held ? 1 : 0, v: 0 }, target: id === held ? 1 : 0, home, shelf }
      hanging.set(id, h)
      place(h)
    }
  }

  function place(h: Hanging) {
    const { root: r, key, fob, side, pair } = h.chain
    const up = h.lift.a
    r.position.set(h.home.x, h.home.y + up * 30, h.home.z + up * 130)
    r.rotation.set(up * -0.1, h.twist.a * 0.25, h.hang.a)
    fob.rotation.set(0, h.twist.a * 0.4, side * (pair ? 0.4 : 0.62) + h.fob.a)
    // en reposo la llave mira de frente: girada, la perspectiva le deforma las proporciones
    key.rotation.set(0, h.twist.a, h.key.a - (pair ? side * 0.04 : 0))
    if (!pair) return
    // la etiqueta se corre hacia un lado y el volante hacia el otro, derecho aunque su cadena vaya en diagonal
    for (const [part, x] of [[key, -side * 17], [fob, side * 17]] as const) part.position.set(x, pair.center - Math.sqrt(RING * RING - x * x), 0)
    pair.wheel.rotation.z = side * -0.4
  }

  function paint(dirty: Set<Shelf>) {
    const ratio = Math.min(2, Math.max(1.5, devicePixelRatio || 1))
    const [W, H] = stage
    if (!W || !dirty.size) return
    if (s.size[0] !== W || s.size[1] !== H) {
      s.renderer.setPixelRatio(ratio)
      s.renderer.setSize(W, H, false)
      s.size = [W, H]
    }
    for (const q of dirty) {
      const { box: b, eye } = q
      const EYE = eye.z
      q.group.visible = true
      const near = 200
      const k = near / EYE
      s.camera.position.set(0, 0, EYE)
      s.camera.updateMatrixWorld()
      s.camera.projectionMatrix.makePerspective((b.left - eye.x) * k, (b.right - eye.x) * k, (eye.y - b.top) * k, (eye.y - b.bottom) * k, near, EYE + 400)
      s.camera.projectionMatrixInverse.copy(s.camera.projectionMatrix).invert()
      const { sun } = s
      sun.target.position.set(q.light.x, 0, -40)
      sun.position.set(q.light.x - 330, 430, 640)
      const c = sun.shadow.camera
      Object.assign(c, { left: -q.light.w / 2 - 90, right: q.light.w / 2 + 90, top: b.height / 2 + 90, bottom: -b.height / 2 - 90, near: 200, far: 1500 })
      c.updateProjectionMatrix()
      s.renderer.setViewport(0, 0, b.width, b.height)
      s.renderer.render(s.scene, s.camera)
      q.group.visible = false
      const [w, h] = [Math.round(b.width * ratio), Math.round(b.height * ratio)]
      if (q.view.width !== w) q.view.width = w
      if (q.view.height !== h) q.view.height = h
      const g = q.view.getContext('2d')!
      g.drawImage(s.renderer.domElement, 0, s.renderer.domElement.height - h, w, h, 0, 0, w, h)
    }
  }

  // ── movimiento ── los llaveros se mecen (swing.ts); se para del todo cuando ya no se nota
  let frame = 0
  let before = 0
  /** hacia dónde tira la gravedad al inclinar el móvil */
  let down = 0
  const seen = (q: Shelf) => { const r = q.el.getBoundingClientRect(); return r.bottom > -80 && r.top < innerHeight + 80 }
  const rest = (h: Hanging) => Math.abs(h.hang.a - down) + Math.abs(h.hang.v) / 8 < 0.002 && [h.key, h.fob, h.twist].every((p) => Math.abs(p.a) + Math.abs(p.v) / 8 < 0.002) && Math.abs(h.lift.a - h.target) + Math.abs(h.lift.v) / 20 < 0.002
  function tick(now: number) {
    const dt = Math.min((now - before) / 1000 || 0.016, 0.034)
    before = now
    const dirty = new Set<Shelf>()
    for (const h of hanging.values()) {
      if (rest(h) || (down && !seen(h.shelf))) continue
      sway(h, dt, down)
      const l = h.lift
      l.v += (170 * (h.target - l.a) - 22 * l.v) * dt
      l.a += l.v * dt
      if (rest(h)) {
        for (const p of [h.hang, h.key, h.fob, h.twist, l]) p.a = p.v = 0
        h.hang.a = down
        l.a = h.target
      }
      place(h)
      dirty.add(h.shelf)
    }
    if (dirty.size) paint(dirty)
    frame = dirty.size && !closed ? requestAnimationFrame(tick) : 0
  }
  const wake = () => {
    if (frame) return
    before = performance.now()
    frame = requestAnimationFrame(tick)
  }
  const push = (h: Hanging, v: number) => {
    if (calm) return
    nudge(h, v)
    wake()
  }
  const under = (e: PointerEvent) => hanging.get((e.target as Element).closest<HTMLElement>('.hook')?.dataset.id ?? '')
  // al entrar en un llavero se le da un toque; moverse por encima lo empuja hacia donde va el ratón
  const over = (e: PointerEvent) => {
    const h = under(e)
    if (h && e.pointerType === 'mouse' && !(e.target as Element).closest('.hook')!.contains(e.relatedTarget as Node)) push(h, e.movementX < 0 ? -1.5 : 1.5)
  }
  const move = (e: PointerEvent) => {
    const h = under(e)
    if (h && e.pointerType === 'mouse' && e.movementX) push(h, Math.max(-24, Math.min(24, e.movementX)) * 0.032)
  }
  root.addEventListener('pointerover', over)
  root.addEventListener('pointermove', move)
  const offTilt = watchTilt(({ x }) => {
    const next = Math.round(x * LEAN * 100) / 100
    if (next === down) return
    down = next
    wake()
  })

  const name = (id: string) => `${id} ${JSON.stringify(keys.get(id))}`
  for (const id of keys.keys()) {
    const c = kept.get(name(id))
    if (c) chains.set(id, c)
  }
  // avisa también nada más empezar a mirar: solo cuenta si de verdad ha cambiado
  const watch = new ResizeObserver(() => { if (measured() !== made) layout() })
  /** Las fotos de una llave, a la tarjeta gráfica antes de colgarla, una por fotograma. */
  const upload = async (o: Object3D) => {
    const all = new Set<Texture>()
    o.traverse((m) => { if (m instanceof Mesh) for (const mat of [m.material].flat() as MeshPhysicalMaterial[]) for (const t of [mat.map, mat.bumpMap, mat.normalMap, mat.roughnessMap]) if (t) all.add(t) })
    for (const t of all) {
      if (closed) return
      s.renderer.initTexture(t)
      await breathe()
    }
  }
  /** Monta lo que falta, balda a balda de arriba abajo: la madera ya está a la vista y las llaves van cayendo en su gancho. */
  const fill = async () => {
    for (let n = 0; n < shelves.length && !closed; n++) {
      for (const { id } of [...shelves[n].spots]) {
        const k = keys.get(id)
        if (!k || chains.has(id)) continue
        // sin su foto, ese gancho se queda vacío: el resto del armario se ve igual
        const c = await keychain(k).catch(() => undefined)
        await breathe()
        if (closed) return
        if (c) await upload(c.root)
        if (closed) return
        if (!c) continue
        chains.set(id, c)
        if (!k.own) kept.set(name(id), c)
      }
      const shelf = shelves[n]
      if (!shelf) return
      hang(shelf)
      paint(new Set([shelf]))
      if (!calm) shelf.spots.forEach(({ id }, i) => { const h = hanging.get(id); if (h) push(h, (i % 2 ? 1 : -1) * (0.3 + (i % 3) * 0.07)) })
      await breathe()
    }
  }
  if (!closed) {
    watch.observe(root)
    void unfold().then(fill).catch((e) => console.warn('Armario sin 3D:', e))
  }

  return {
    pick(id) {
      held = id
      for (const h of hanging.values()) {
        const target = h.id === id ? 1 : 0
        if (target === h.target) continue
        h.target = target
        if (calm) { h.lift.a = target; place(h); paint(new Set([h.shelf])) } else push(h, target ? 0.8 : -1.6)
      }
    },
    dispose() {
      closed = true
      cancelAnimationFrame(frame)
      watch.disconnect()
      root.removeEventListener('pointerover', over)
      root.removeEventListener('pointermove', move)
      offTilt()
      clear()
      // los de serie se quedan guardados; los de una foto del usuario, no
      for (const [id, c] of chains) if (!kept.has(name(id))) c.root.traverse((m) => {
        if (!(m instanceof Mesh)) return
        m.geometry.dispose()
        for (const t of [m.material].flat() as MeshPhysicalMaterial[]) if (t.map) { for (const x of [t.map, t.bumpMap, t.normalMap, t.roughnessMap]) x?.dispose(); t.dispose() }
      })
      for (const m of [oak, walnut, brass]) m.dispose()
    },
  }
}
