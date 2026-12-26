/** Una muestra cruda de la vuelta en curso: distancia desde el inicio de la vuelta (m), tiempo (ms) y lo que hace el coche. */
export interface RawFrame {
  d: number
  t: number
  kmh: number
  gas: number
  brake: number
  steer: number
  gear: number
  x: number
  z: number
  /** Revoluciones del motor, si el juego las da. */
  rpm?: number
  /** Lo que resbala la rueda que peor va (%): −100 bloqueada, +40 gira un 40 % más de la cuenta; y cuál es (DI, DD, TI, TD). */
  slip?: number
  wheel?: number
  /** Ruedas en la hierba, la tierra o la grava. */
  off?: number
}

/**
 * Una vuelta remuestreada cada `step` metros: así dos vueltas se comparan punto a punto (el índice i es la misma posición de la pista).
 * Es el formato común para todos los juegos: cada lector entrega muestras crudas y de aquí sale lo mismo siempre.
 */
export interface LapProfile {
  step: number
  length: number
  speed: number[]
  brake: number[]
  gas: number[]
  steer: number[]
  gear: number[]
  /** ms desde el inicio de la vuelta en cada punto. */
  t: number[]
  x: number[]
  z: number[]
  rpm?: number[]
  /** Lo que resbala la rueda que peor va (ver RawFrame), cuál es y cuántas pisan fuera. */
  slip?: number[]
  wheel?: number[]
  off?: number[]
  /** Solo en vueltas cronometradas con el GPS del móvil: [lat, lon] del punto (0, 0). No tienen pedales ni marcha. */
  origin?: [number, number]
}

const MIN_FRAMES = 20
const MIN_LENGTH_M = 300
const TELEPORT_M = 20 // lo que la posición puede superar a la distancia recorrida (ruido del GPS) antes de contar como salto
const r2 = (n: number) => Math.round(n * 100) / 100

/** Remuestrea por distancia. Devuelve undefined si la vuelta es demasiado corta o tiene muy pocas muestras. */
export function buildProfile(raw: RawFrame[], step = 5): LapProfile | undefined {
  // solo muestras válidas y con la distancia creciendo: un reinicio o un salto atrás se ignora
  // un salto de posición mayor que lo recorrido es un teletransporte (el juego coloca el coche en la salida o lo aparta tras la meta):
  // parte la vuelta y se queda el trozo más largo, para que no salga una raya recta en el mapa
  const segs: RawFrame[][] = [[]]
  for (const s of raw) {
    if (![s.d, s.t, s.kmh, s.gas, s.brake, s.steer, s.gear, s.x, s.z].every(Number.isFinite)) continue
    const cur = segs[segs.length - 1]
    const prev = cur[cur.length - 1]
    if (prev && s.d <= prev.d) continue
    if (prev && Math.hypot(s.x - prev.x, s.z - prev.z) > s.d - prev.d + TELEPORT_M) segs.push([s])
    else cur.push(s)
  }
  const span = (a: RawFrame[]) => (a.length ? a[a.length - 1].d - a[0].d : 0)
  const f = segs.reduce((a, b) => (span(b) > span(a) ? b : a))
  if (f.length < MIN_FRAMES) return undefined
  const d0 = f[0].d
  const length = f[f.length - 1].d - d0
  if (length < MIN_LENGTH_M) return undefined

  const n = Math.floor(length / step) + 1
  const p: LapProfile = { step, length: Math.round(length), speed: [], brake: [], gas: [], steer: [], gear: [], t: [], x: [], z: [] }
  if (f.every((s) => Number.isFinite(s.rpm) && s.rpm! > 0)) p.rpm = []
  const has = (key: 'slip' | 'off') => f.every((s) => s[key] !== undefined)
  if (has('slip')) { p.slip = []; p.wheel = [] }
  if (has('off')) p.off = []
  let j = 0
  for (let i = 0; i < n; i++) {
    const d = d0 + i * step
    while (j < f.length - 2 && f[j + 1].d < d) j++
    const a = f[j]
    const b = f[Math.min(j + 1, f.length - 1)]
    const k = b.d === a.d ? 0 : Math.min(1, Math.max(0, (d - a.d) / (b.d - a.d)))
    const lerp = (u: number, v: number) => u + (v - u) * k
    p.speed.push(r2(lerp(a.kmh, b.kmh)))
    p.brake.push(r2(lerp(a.brake, b.brake)))
    p.gas.push(r2(lerp(a.gas, b.gas)))
    p.steer.push(r2(lerp(a.steer, b.steer)))
    p.gear.push(k < 0.5 ? a.gear : b.gear)
    p.t.push(Math.round(lerp(a.t, b.t) - f[0].t))
    p.x.push(r2(lerp(a.x, b.x)))
    p.z.push(r2(lerp(a.z, b.z)))
    p.rpm?.push(Math.round(lerp(a.rpm!, b.rpm!)))
    // un bloqueo dura décimas: de cada tramo queda lo peor, no la media
    let worst = k < 0.5 ? a : b, off = worst.off
    for (let q = j; q >= 0 && f[q].d > d - step / 2; q--) { if (Math.abs(f[q].slip ?? 0) > Math.abs(worst.slip ?? 0)) worst = f[q]; off = Math.max(off ?? 0, f[q].off ?? 0) }
    for (let q = j + 1; q < f.length && f[q].d <= d + step / 2; q++) { if (Math.abs(f[q].slip ?? 0) > Math.abs(worst.slip ?? 0)) worst = f[q]; off = Math.max(off ?? 0, f[q].off ?? 0) }
    p.slip?.push(worst.slip!)
    p.wheel?.push(worst.wheel ?? 0)
    p.off?.push(off!)
  }
  return p
}
