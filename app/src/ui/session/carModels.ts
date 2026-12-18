// Miniaturas 3D de coches, una por categoría, hechas con geometría (sin archivos). Medidas en metros; el morro mira a +z.
type Three = typeof import('three')
type P = [number, number] // [z, y] del perfil lateral

interface Spec {
  label: string
  body: P[]
  width: number
  cabin?: P[]
  cabinWidth?: number
  /** radio, anchura, medio ancho de vías, eje delantero, eje trasero */
  wheels: [number, number, number, number, number]
  /** piezas sueltas: ancho, alto, largo, x, y, z, color ('' = el del coche) */
  parts?: [number, number, number, number, number, number, string][]
}

const DARK = '#14161a'
const wing = (w: number, y: number, z: number): NonNullable<Spec['parts']> => [
  [w, 0.06, 0.38, 0, y, z, DARK], [0.07, 0.34, 0.16, -w * 0.28, y - 0.18, z, DARK], [0.07, 0.34, 0.16, w * 0.28, y - 0.18, z, DARK],
  [0.04, 0.26, 0.48, -w / 2, y, z, ''], [0.04, 0.26, 0.48, w / 2, y, z, ''],
]
const formula = (scale: number, halo: boolean): Omit<Spec, 'label'> => ({
  body: ([[-2.3, 0.2], [-2.3, 0.55], [-0.9, 0.95], [-0.3, 0.95], [0, 0.6], [0.9, 0.55], [2.6, 0.32], [2.6, 0.18]] as P[]).map(([z, y]) => [z * scale, y * scale]),
  width: 0.62 * scale,
  wheels: [0.36 * scale, 0.36 * scale, 0.82 * scale, 1.7 * scale, -1.65 * scale],
  parts: ([
    [1.9, 0.07, 0.5, 0, 0.16, 2.55, DARK], [1.05, 0.07, 0.42, 0, 0.98, -2.3, DARK], [0.05, 0.5, 0.5, -0.53, 0.78, -2.3, ''], [0.05, 0.5, 0.5, 0.53, 0.78, -2.3, ''],
    [0.45, 0.38, 1.7, -0.55, 0.36, -0.5, ''], [0.45, 0.38, 1.7, 0.55, 0.36, -0.5, ''], [0.26, 0.26, 0.28, 0, 0.82, 0.05, '#f4f5f7'],
    ...(halo ? [[0.62, 0.06, 0.75, 0, 1.03, 0.1, DARK], [0.06, 0.4, 0.06, 0, 0.84, 0.48, DARK]] : []),
  ] as NonNullable<Spec['parts']>).map(([w, h, l, x, y, z, c]) => [w * scale, h * scale, l * scale, x * scale, y * scale, z * scale, c]),
})

const SPECS = {
  calle: { label: 'Deportivo', width: 1.82, cabinWidth: 1.5, wheels: [0.34, 0.27, 0.8, 1.3, -1.3],
    body: [[-2.2, 0.25], [-2.2, 0.75], [-1.5, 0.88], [1, 0.82], [2.2, 0.58], [2.2, 0.25]], cabin: [[-1.7, 0.84], [-0.6, 1.28], [0.3, 1.28], [1.05, 0.8]] },
  superdeportivo: { label: 'Superdeportivo', width: 1.98, cabinWidth: 1.45, wheels: [0.35, 0.32, 0.86, 1.38, -1.32],
    body: [[-2.3, 0.2], [-2.3, 0.78], [-1, 0.84], [0.9, 0.66], [2.3, 0.36], [2.3, 0.2]], cabin: [[-1.2, 0.8], [-0.3, 1.14], [0.35, 1.12], [1.25, 0.6]] },
  hiperdeportivo: { label: 'Hiperdeportivo', width: 2.02, cabinWidth: 1.3, wheels: [0.36, 0.33, 0.88, 1.42, -1.35],
    body: [[-2.35, 0.18], [-2.35, 0.82], [-1, 0.84], [0.9, 0.6], [2.35, 0.3], [2.35, 0.18]], cabin: [[-1.3, 0.8], [-0.2, 1.12], [0.5, 1.08], [1.4, 0.52]], parts: wing(1.8, 1.12, -2.15) },
  utilitario: { label: 'Utilitario', width: 1.72, cabinWidth: 1.52, wheels: [0.31, 0.22, 0.76, 1.22, -1.22],
    body: [[-1.95, 0.25], [-1.95, 0.9], [1, 0.9], [1.95, 0.7], [1.95, 0.25]], cabin: [[-1.9, 0.88], [-1.6, 1.46], [0.25, 1.46], [1.05, 0.88]] },
  berlina: { label: 'Berlina', width: 1.84, cabinWidth: 1.54, wheels: [0.33, 0.24, 0.8, 1.42, -1.42],
    body: [[-2.4, 0.25], [-2.4, 0.9], [1.1, 0.9], [2.4, 0.66], [2.4, 0.25]], cabin: [[-1.65, 0.88], [-0.95, 1.42], [0.45, 1.42], [1.25, 0.88]] },
  muscle: { label: 'Muscle', width: 1.92, cabinWidth: 1.55, wheels: [0.35, 0.3, 0.83, 1.45, -1.4],
    body: [[-2.45, 0.25], [-2.45, 0.9], [0.6, 0.92], [2.45, 0.82], [2.45, 0.25]], cabin: [[-1.9, 0.88], [-0.95, 1.35], [-0.05, 1.35], [0.7, 0.9]], parts: [[0.5, 0.13, 0.8, 0, 0.95, 1.4, DARK]] },
  suv: { label: 'SUV y todoterreno', width: 1.95, cabinWidth: 1.75, wheels: [0.43, 0.3, 0.84, 1.42, -1.42],
    body: [[-2.3, 0.4], [-2.3, 1.15], [1.05, 1.15], [2.3, 0.98], [2.3, 0.4]], cabin: [[-2.25, 1.12], [-2.05, 1.85], [0.3, 1.85], [1.05, 1.12]] },
  pickup: { label: 'Pick-up', width: 1.98, cabinWidth: 1.76, wheels: [0.43, 0.3, 0.86, 1.72, -1.6],
    body: [[-2.7, 0.42], [-2.7, 1.12], [1.35, 1.14], [2.7, 1.02], [2.7, 0.42]], cabin: [[-0.55, 1.1], [-0.4, 1.86], [0.75, 1.86], [1.4, 1.12]] },
  clasico: { label: 'Clásico e histórico', width: 1.66, cabinWidth: 1.34, wheels: [0.33, 0.2, 0.73, 1.2, -1.15],
    body: [[-2.05, 0.3], [-2.1, 0.62], [-1.5, 0.82], [1, 0.84], [2, 0.66], [2.05, 0.3]], cabin: [[-1.55, 0.8], [-0.75, 1.34], [0.2, 1.34], [0.85, 0.82]], parts: [[0.24, 0.03, 3.9, 0, 0.87, 0, '#f4f5f7']] },
  turismo: { label: 'Turismo (TCR, DTM)', width: 1.95, cabinWidth: 1.55, wheels: [0.33, 0.29, 0.86, 1.33, -1.33],
    body: [[-2.2, 0.16], [-2.2, 0.85], [1, 0.86], [2.25, 0.55], [2.25, 0.16]], cabin: [[-1.85, 0.84], [-1.2, 1.34], [0.2, 1.34], [1.05, 0.84]], parts: wing(1.75, 1.42, -2) },
  gt: { label: 'GT3, GT4, GT2 y copas', width: 2.02, cabinWidth: 1.48, wheels: [0.35, 0.32, 0.88, 1.32, -1.32],
    body: [[-2.25, 0.14], [-2.25, 0.8], [-1.4, 0.86], [0.95, 0.76], [2.3, 0.44], [2.3, 0.14]], cabin: [[-1.65, 0.82], [-0.55, 1.26], [0.25, 1.26], [1.1, 0.74]],
    parts: [...wing(1.9, 1.38, -2.15), [2.05, 0.05, 0.4, 0, 0.12, 2.3, DARK]] },
  nascar: { label: 'NASCAR y stock cars', width: 1.98, cabinWidth: 1.55, wheels: [0.36, 0.3, 0.85, 1.4, -1.4],
    body: [[-2.45, 0.16], [-2.45, 0.92], [0.9, 0.9], [2.5, 0.62], [2.5, 0.16]], cabin: [[-1.75, 0.9], [-0.75, 1.35], [0.15, 1.35], [1, 0.88]], parts: [[1.8, 0.22, 0.06, 0, 1.02, -2.42, DARK]] },
  drift: { label: 'Drift', width: 2, cabinWidth: 1.5, wheels: [0.34, 0.31, 0.93, 1.3, -1.3],
    body: [[-2.2, 0.16], [-2.2, 0.8], [-1.5, 0.88], [1, 0.82], [2.2, 0.55], [2.2, 0.16]], cabin: [[-1.7, 0.84], [-0.65, 1.28], [0.25, 1.28], [1.05, 0.8]], parts: wing(1.7, 1.3, -2.05) },
  rally: { label: 'Rally', width: 1.86, cabinWidth: 1.56, wheels: [0.34, 0.25, 0.84, 1.28, -1.28],
    body: [[-2.02, 0.32], [-2.02, 0.95], [0.95, 0.95], [2.05, 0.72], [2.05, 0.32]], cabin: [[-1.95, 0.93], [-1.6, 1.46], [0.2, 1.46], [1, 0.93]],
    parts: [...wing(1.6, 1.62, -1.75), [0.32, 0.12, 0.42, 0, 1.52, -0.4, DARK], [0.2, 0.2, 0.14, -0.48, 0.82, 2.08, '#fff6b0'], [0.2, 0.2, 0.14, -0.16, 0.82, 2.11, '#fff6b0'], [0.2, 0.2, 0.14, 0.16, 0.82, 2.11, '#fff6b0'], [0.2, 0.2, 0.14, 0.48, 0.82, 2.08, '#fff6b0']] },
  raid: { label: 'Rally raid y buggy', width: 1.55, cabinWidth: 1.45, wheels: [0.5, 0.36, 1.02, 1.55, -1.45],
    body: [[-2.1, 0.55], [-2.1, 1.15], [0.95, 1.15], [2.05, 0.9], [2.05, 0.55]], cabin: [[-1.3, 1.12], [-0.9, 1.8], [0.3, 1.8], [1, 1.12]], parts: [[1.2, 0.14, 0.14, 0, 1.9, 0.25, '#fff6b0'], [0.75, 0.3, 0.75, 0, 1.3, -1.7, '#050505']] },
  prototipo: { label: 'Hypercar, LMDh y LMP', width: 2, cabinWidth: 0.98, wheels: [0.35, 0.33, 0.86, 1.55, -1.5],
    body: [[-2.5, 0.12], [-2.5, 0.68], [-0.5, 0.72], [1.2, 0.6], [2.5, 0.32], [2.5, 0.12]], cabin: [[-1.2, 0.68], [-0.25, 1.12], [0.5, 1.08], [1.35, 0.54]],
    parts: [...wing(1.85, 1.1, -2.4), [0.05, 0.45, 1.75, 0, 1.05, -1.45, '']] },
  f1: { label: 'Fórmula 1', ...formula(1.05, true) },
  indycar: { label: 'IndyCar', ...formula(0.98, true) },
  formula: { label: 'F2, F3 y F4', ...formula(0.88, true) },
  monoplaza: { label: 'Monoplaza clásico', ...formula(0.86, false) },
  kart: { label: 'Kart', width: 0.5, wheels: [0.15, 0.2, 0.6, 0.55, -0.55],
    body: [[-0.85, 0.06], [-0.85, 0.2], [0.95, 0.17], [0.95, 0.06]],
    parts: [[1.3, 0.14, 0.2, 0, 0.14, -0.9, DARK], [0.22, 0.16, 0.8, -0.5, 0.14, 0, ''], [0.22, 0.16, 0.8, 0.5, 0.14, 0, ''], [0.42, 0.5, 0.35, 0, 0.45, -0.25, DARK], [0.28, 0.28, 0.3, 0, 0.85, -0.2, '#f4f5f7'], [0.3, 0.04, 0.12, 0, 0.5, 0.25, '#050505']] },
  camion: { label: 'Camión de carreras', width: 2.45, cabinWidth: 2.35, wheels: [0.52, 0.42, 1.04, 2, -1.75],
    body: [[-2.9, 0.55], [-2.9, 1.2], [2.9, 1.3], [2.9, 0.55]], cabin: [[0.2, 1.25], [0.2, 2.7], [1.7, 2.7], [2.05, 1.3]], parts: [[2.2, 0.08, 0.6, 0, 2.85, 0.6, DARK], [0.16, 1.8, 0.16, -0.9, 2, 0, DARK]] },
  furgoneta: { label: 'Furgoneta', width: 1.95, cabinWidth: 1.85, wheels: [0.35, 0.25, 0.86, 1.65, -1.55],
    body: [[-2.6, 0.32], [-2.6, 1.3], [1.7, 1.3], [2.6, 0.95], [2.6, 0.32]], cabin: [[-2.55, 1.28], [-2.5, 2.25], [1, 2.25], [1.8, 1.28]] },
} satisfies Record<string, Spec>

export type CarModel = keyof typeof SPECS
export const CAR_MODELS = Object.entries(SPECS).map(([id, s]) => [id as CarModel, s.label] as const)

// de lo más concreto a lo más general: gana la primera que encaja
const RULES: [CarModel, RegExp][] = [
  ['kart', /\bkart|karting|rotax/],
  ['camion', /cami[oó]n|truck racing|race truck|scania|\bman tg|freightliner/],
  ['rally', /rally|wrc|\br5\b|group [ab]\b|grupo [ab]\b|quattro s1|delta (s4|hf|integrale)|stratos|\b037\b|fabia rs/],
  ['raid', /dakar|raid|buggy|baja|trophy truck|\butv\b|side.by.side/],
  ['f1', /\bf1\b|formula ?(1|one|uno)|f[oó]rmula ?1|\bsf-?\d\d|\brb\d\d\b|\bw1\d\b|\bmcl\d\d/],
  ['indycar', /indy ?car|dallara ir|\bir-?\d\d/],
  ['monoplaza', /(lotus (25|49|72|98t))|monoplaza cl|historic formula|formula ford|formula vee/],
  ['formula', /\bf[2-4]\b|formula|f[oó]rmula|tatuus|super ?formula|monoplaza/],
  ['prototipo', /lmp|lmdh|\blmh\b|hypercar|prototip|prototype|\b499p\b|\b963\b|\bgr010\b|\b919\b|\br18\b|\b956\b|\b962\b|group c|grupo c|radical/],
  ['nascar', /nascar|stock ?car|cup series/],
  ['drift', /drift/],
  ['gt', /\bgt[24e]\b|\bgt3\b(?!.*\brs\b)|\bgte\b|gt3 ?(cup|r\b|evo)|\bcup\b|challenge|super trofeo|trofeo|\bgtd\b|\bgt500\b|\bgt300\b/],
  ['turismo', /\btcr\b|\bdtm\b|btcc|wtcc|wtcr|touring|turismo/],
  ['hiperdeportivo', /bugatti|koenigsegg|pagani|laferrari|\bp1\b|\b918\b|valkyrie|rimac|senna\b/],
  ['superdeportivo', /ferrari|lamborghini|mclaren|\br8\b|huracan|aventador|\bnsx\b|\bford gt\b|\bmc20\b|corvette c8/],
  ['clasico', /\b19[0-7]\d\b|cl[aá]sic|classic|hist[oó]ric|vintage|250 gto|\be-type\b|cobra/],
  ['muscle', /mustang|camaro|challenger|charger|corvette|\bgto\b|muscle/],
  ['pickup', /pick.?up|hilux|ranger|f-?150|raptor|amarok|navara/],
  ['furgoneta', /furgoneta|\bvan\b|transporter|transit|sprinter/],
  ['suv', /\bsuv\b|todoterreno|4x4|defender|wrangler|land cruiser|cayenne|\burus\b|\bx[3-7]\b|\bq[3-8]\b|macan/],
  ['utilitario', /\bfiesta\b|\bpolo\b|\bclio\b|\bgolf\b|\b208\b|\b500\b|ibiza|yaris|\bmini\b|corsa\b|abarth|hatch|utilitario/],
  ['berlina', /berlina|sedan|saloon|\bm5\b|\brs6\b|passat|giulia|panamera|serie [357]|taycan/],
]

/** Qué miniatura le toca a un coche. Manda su nombre (un GT3 RS es de calle aunque su categoría diga GT3); la categoría decide solo si el nombre no dice nada. */
export function modelFor(name: string, category = ''): CarModel {
  if (/gt3 rs|gt2 rs|gt4 rs/i.test(name)) return 'calle'
  const byName = byText(name)
  return byName === 'calle' && category.trim() ? byText(category) : byName
}

function byText(name: string): CarModel {
  // «Assetto Corsa» no es un Opel Corsa
  const t = name.toLowerCase().replace(/assetto corsa( \w+)?/g, '')
  return RULES.find(([, re]) => re.test(t))?.[0] ?? 'calle'
}

export function buildCar(T: Three, model: CarModel, color: string, opacity = 1) {
  const s: Spec = SPECS[model]
  const g = new T.Group()
  const mat = (c: string, metal = 0.35, rough = 0.38) => new T.MeshStandardMaterial({ color: c || color, roughness: rough, metalness: metal, transparent: opacity < 1, opacity })
  const paint = mat(''), glass = mat(DARK, 0.6, 0.15), tyre = mat('#060606', 0, 0.9), rim = mat('#aeb4bf', 0.8, 0.3)
  const side = (pts: P[], width: number, material: InstanceType<Three['Material']>) => {
    const shape = new T.Shape()
    pts.forEach(([z, y], i) => (i ? shape.lineTo(z, y) : shape.moveTo(z, y)))
    shape.closePath()
    const bevel = Math.min(0.07, width * 0.08)
    const geo = new T.ExtrudeGeometry(shape, { depth: width - 2 * bevel, bevelThickness: bevel, bevelSize: bevel * 0.7, bevelSegments: 2 })
    geo.translate(0, 0, -(width - 2 * bevel) / 2)
    geo.rotateY(-Math.PI / 2)
    const mesh = new T.Mesh(geo, material)
    g.add(mesh)
  }
  const box = (w: number, h: number, l: number, x: number, y: number, z: number, material: InstanceType<Three['Material']>) => {
    const mesh = new T.Mesh(new T.BoxGeometry(w, h, l), material)
    mesh.position.set(x, y, z)
    g.add(mesh)
  }
  side(s.body, s.width, paint)
  if (s.cabin) {
    const w = s.cabinWidth ?? s.width * 0.8
    side(s.cabin, w, glass)
    // el techo, del color del coche
    const top = Math.max(...s.cabin.map((p) => p[1])), roof = s.cabin.filter((p) => p[1] > top - 0.06).map((p) => p[0])
    const a = Math.min(...roof), b = Math.max(...roof)
    if (b > a) box(w * 0.96, 0.06, b - a, 0, top + 0.02, (a + b) / 2, paint)
  }
  const [r, tw, half, front, rear] = s.wheels
  for (const z of [front, rear]) for (const x of [-half, half]) {
    for (const [radius, width, material] of [[r, tw, tyre], [r * 0.6, tw * 1.04, rim]] as const) {
      const geo = new T.CylinderGeometry(radius, radius, width, 20)
      geo.rotateZ(Math.PI / 2)
      const mesh = new T.Mesh(geo, material)
      mesh.position.set(x, r, z)
      g.add(mesh)
    }
  }
  for (const [w, h, l, x, y, z, c] of s.parts ?? []) box(w, h, l, x, y, z, c ? mat(c) : paint)
  const nose = Math.max(...s.body.map((p) => p[0])), tail = Math.min(...s.body.map((p) => p[0]))
  if (!['kart', 'f1', 'indycar', 'formula', 'monoplaza'].includes(model)) {
    const y = s.wheels[0] + 0.32, lamp = mat('#fdfbe8', 0, 0.2), stop = mat('#ff2a20', 0, 0.3)
    for (const x of [-s.width * 0.36, s.width * 0.36]) {
      box(s.width * 0.16, 0.1, 0.08, x, y, nose + 0.04, lamp)
      box(s.width * 0.18, 0.09, 0.08, x, y + 0.08, tail - 0.04, stop)
    }
  }
  g.userData.length = nose - tail
  return g
}

const shots = new Map<string, { url: string; size: number }>()
/** La miniatura vista desde arriba, como imagen para el mapa 2D: el morro queda hacia abajo. `size` es el lado de la imagen en metros. */
export async function topView(model: CarModel, color: string): Promise<{ url: string; size: number }> {
  const key = `${model}|${color}`
  const had = shots.get(key)
  if (had) return had
  const T = await import('three')
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.setSize(384, 384, false)
  const scene = new T.Scene()
  scene.add(new T.HemisphereLight('#ffffff', '#3a3f48', 2.6))
  const sun = new T.DirectionalLight('#ffffff', 2)
  sun.position.set(3, 10, 4)
  scene.add(sun)
  const car = buildCar(T, model, color)
  scene.add(car)
  const half = (car.userData.length as number) * 0.58
  const camera = new T.OrthographicCamera(-half, half, half, -half, 0.1, 50)
  camera.position.set(0, 20, 0)
  camera.up.set(0, 0, -1)
  camera.lookAt(0, 0, 0)
  renderer.render(scene, camera)
  const shot = { url: renderer.domElement.toDataURL('image/png'), size: half * 2 }
  car.traverse((o) => {
    const mesh = o as InstanceType<typeof T.Mesh>
    if (!mesh.isMesh) return
    mesh.geometry.dispose()
    ;(mesh.material as InstanceType<typeof T.Material>).dispose()
  })
  renderer.dispose()
  renderer.forceContextLoss()
  shots.set(key, shot)
  return shot
}
