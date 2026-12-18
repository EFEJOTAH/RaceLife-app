import { detectCorners, type Corner } from './corners'
import type { LapProfile } from './profile'

export interface CoachFrame {
  /** metros desde la salida de la vuelta */
  m: number
  /** ms desde la salida de la vuelta */
  ms: number
  kmh: number
  gas: number
  brake: number
  gear?: number
  steer?: number
  x?: number
  z?: number
}

export interface CoachState {
  /** ms perdidos (+) o ganados (−) frente a la referencia en este punto */
  deltaMs: number
  refKmh: number
  refGas: number
  refBrake: number
  /** índice de la muestra de la referencia */
  i: number
  /** marcha que llevaba la referencia en este punto */
  refGear: number
  /** la curva que viene: metros a su frenada y a donde la referencia vuelve a acelerar */
  next?: { n: number; inM: number; gasInM: number; turnInM?: number; worst: boolean }
  /** lo que hay que decir ahora, si hay algo */
  say?: string
}

export const TOPICS = { brake: 'Frenada', steer: 'Dirección', line: 'Trazada', throttle: 'Acelerador', trail: 'Trail braking', gear: 'Marchas', speed: 'Velocidad' }
export type Topic = keyof typeof TOPICS

/** Cuándo habla, de qué y cuánto. */
export interface CoachFocus {
  /** antes de la curva (con lo que fallaste la última vez) o al salir de ella */
  before: boolean
  /** metros antes de la frenada a los que empieza a hablar */
  leadM: number
  /** cuántas cosas dice por consejo */
  words: number
  topics: Topic[]
  amount: 'full' | 'medium' | 'minimal'
  /** con porcentajes y metros */
  detail: boolean
  /** habla solo de las N curvas donde más pierdes; 0 = de todas */
  worst: number
  /** vuelta guiada: te narra cada curva de la referencia en vez de corregirte */
  guided?: boolean
  /** entrenando una sola curva: su número */
  only?: number
}

export const DEFAULT_FOCUS: CoachFocus = { before: true, leadM: 300, words: 2, topics: (Object.keys(TOPICS) as Topic[]).filter((t) => t !== 'steer'), amount: 'full', detail: true, worst: 0 }

/** Cómo pasaste una curva la última vez. */
export interface Attempt {
  brakeAt?: number
  releaseAt?: number
  maxBrake: number
  minKmh: number
  gasAt?: number
  apexGear?: number
  maxSteer?: number
  /** metros por fuera (+) o por dentro (−) de la referencia al pasar por su vértice */
  outM?: number
  lossMs: number
}

const TOO_LATE_S = 1 // con menos margen que esto, hablar solo estorba
const REACT_S = 1.2 // desde que acabas de oír el consejo hasta que mueves el pie
const CHARS_PER_S = 14 // lo que tarda la voz en decir la frase

// se entra en frenada con más pedal del que hace falta para salir de ella, así un temblor del pie no la parte en dos
const BRAKE_ON = 0.1
const BRAKE_OFF = 0.04
const BRAKE_MIN_MS = 180 // menos que esto es un toque
const BRAKE_REACH_M = 150 // más lejos de la frenada de referencia ya es la de otra curva

type Braking = { at: number; to: number; ms: number; untilMs: number; max: number; open: boolean }

/** De todo lo que has pisado el freno en la zona, la frenada de esta curva: la que más se parece en sitio y en fuerza. */
function ownBraking(all: Braking[], refAt: number): Braking | undefined {
  const cost = (b: Braking) => Math.abs(b.at - refAt) - b.max * 40
  return all
    .filter((b) => b.untilMs - b.ms >= BRAKE_MIN_MS && Math.abs(b.at - refAt) <= BRAKE_REACH_M)
    .sort((a, b) => cost(a) - cost(b))[0]
}
const ORDINAL = ['', 'primera', 'segunda', 'tercera', 'cuarta', 'quinta', 'sexta', 'séptima', 'octava']

function refCorner(ref: LapProfile, c: Corner) {
  let gas = c.apex
  while (gas < c.end && ref.gas[gas] < 0.6) gas++
  let max = c.brakeStart
  for (let i = c.brakeStart; i <= c.apex; i++) if (ref.brake[i] > ref.brake[max]) max = i
  let release = max
  while (release < c.end && ref.brake[release] >= 0.1) release++
  let steer = 0
  for (let i = c.brakeStart; i <= c.end; i++) steer = Math.max(steer, Math.abs(ref.steer[i]))
  let turnIn = c.brakeStart
  while (turnIn < c.apex && Math.abs(ref.steer[turnIn]) < steer * 0.3) turnIn++
  const a = Math.max(0, c.apex - 3), b = Math.min(ref.x.length - 1, c.apex + 3)
  const x = ref.x[c.apex], z = ref.z[c.apex]
  const dx = ref.x[b] - ref.x[a], dz = ref.z[b] - ref.z[a]
  const turn = Math.sign((x - ref.x[a]) * (ref.z[b] - z) - (z - ref.z[a]) * (ref.x[b] - x))
  const len = Math.hypot(dx, dz) || 1
  /** metros por fuera de la trazada de referencia */
  const outside = (px: number, pz: number) => (-turn * (dx * (pz - z) - dz * (px - x))) / len
  return { x, z, steer, outside, turnAt: steer > 0 ? turnIn * ref.step : undefined, brakeAt: c.brakeStart * ref.step, releaseAt: release * ref.step, maxBrake: ref.brake[max], gasAt: gas * ref.step, kmh: ref.speed[c.apex], gear: ref.gear[c.apex] }
}

/** Lo que hay que corregir en una curva, de lo más importante a lo menos, en frase larga y corta. */
function advice(a: Attempt, r: ReturnType<typeof refCorner>, f: CoachFocus): [string, string][] {
  const out: [string, string][] = []
  const has = (t: Topic) => f.topics.includes(t)
  const m = (v: number) => `${Math.round(Math.abs(v) / 5) * 5} metros`
  if (has('brake') && a.brakeAt !== undefined) {
    const d = a.brakeAt - r.brakeAt
    const when = d < 0 ? 'más tarde' : 'antes'
    if (Math.abs(d) >= 10) out.push(f.detail ? [`frena ${m(d)} ${when}`, `${m(d)} ${when}`] : [`frena ${when}`, when])
    const pct = `frena al ${Math.round((r.maxBrake * 100) / 5) * 5}%`
    if (a.maxBrake < r.maxBrake - 0.1) out.push(f.detail ? [pct, pct] : ['frena más fuerte', 'más fuerte'])
    else if (a.maxBrake > r.maxBrake + 0.15) out.push(f.detail ? [pct, pct] : ['frena más suave', 'más suave'])
  }
  if (has('trail') && a.releaseAt !== undefined && a.releaseAt - r.releaseAt <= -15) {
    const d = a.releaseAt - r.releaseAt
    out.push(f.detail ? [`suelta el freno ${m(d)} más tarde`, `suelta ${m(d)} después`] : ['alarga la frenada hacia el vértice', 'alarga la frenada'])
  }
  if (has('line') && a.outM !== undefined && Math.abs(a.outM) >= 2.5) {
    const d = `${Math.round(Math.abs(a.outM))} metros`
    if (a.outM > 0) out.push(f.detail ? [`pégate ${d} más al vértice`, `${d} más cerrado`] : ['pégate más al vértice', 'más cerrado'])
    else out.push(f.detail ? [`abre ${d} más en el vértice`, `${d} más abierto`] : ['abre más en el vértice', 'más abierto'])
  }
  if (has('steer') && a.maxSteer !== undefined && r.steer > 0) {
    if (a.maxSteer > r.steer * 1.2) out.push(['gira menos el volante', 'menos volante'])
    else if (a.maxSteer < r.steer * 0.8) out.push(['gira más el volante', 'más volante'])
  }
  const g = ORDINAL[r.gear]
  if (has('gear') && g && a.apexGear !== undefined && a.apexGear !== r.gear) out.push([`usa la ${g} marcha en el vértice`, `en ${g}`])
  if (has('speed') && a.minKmh - r.kmh <= -5) {
    const d = Math.round(r.kmh - a.minKmh)
    out.push(f.detail ? [`lleva ${d} kilómetros por hora más en el vértice`, `${d} más en el vértice`] : ['lleva más velocidad en el vértice', 'más velocidad'])
  }
  if (has('throttle') && a.gasAt !== undefined && a.gasAt - r.gasAt >= 15) {
    const d = a.gasAt - r.gasAt
    out.push(f.detail ? [`acelera ${m(d)} antes a la salida`, `gas ${m(d)} antes`] : ['acelera antes a la salida', 'gas antes'])
  }
  return out.slice(0, f.words)
}

function guide(n: number, r: ReturnType<typeof refCorner>): string {
  const g = ORDINAL[r.gear]
  const brake = r.maxBrake >= 0.15 ? `frena al ${Math.round((r.maxBrake * 100) / 10) * 10} por ciento` : 'sin apenas freno'
  return `Curva ${n}: ${brake}${g ? `, en ${g}` : ''}, ${Math.round(r.kmh)} en el vértice.`
}

function sentence(n: number, items: [string, string][], f: CoachFocus): string {
  const parts = items.map((x) => x[f.amount === 'minimal' ? 1 : 0])
  const body = f.amount === 'minimal' || parts.length < 2 ? parts.join(', ') : `${parts.slice(0, -1).join(', ')} y ${parts.at(-1)}`
  if (f.amount === 'full') return `En la curva ${n}, ${body}.`
  return `${body[0].toUpperCase()}${body.slice(1)}.`
}

/**
 * Sigue una vuelta en directo frente a otra guardada. Recuerda en `memory` cómo pasaste cada curva,
 * para decirte antes de llegar qué hacer distinto, o al salir qué has fallado.
 */
export function createLiveCoach(ref: LapProfile, focus: CoachFocus, memory: Map<number, Attempt> = new Map(), notes: Map<number, string> = new Map()) {
  const corners = detectCorners(ref)
  const refs = corners.map((c) => refCorner(ref, c))
  const last = ref.t.length - 1
  let k = 0 // curva en curso
  let warned = 0 // última curva avisada
  let cur: Attempt = { maxBrake: 0, minKmh: Infinity, lossMs: 0 }
  let deltaIn: number | undefined
  let nearest = Infinity
  let brakings: Braking[] = []
  let prevM = -Infinity
  const clear = () => {
    cur = { maxBrake: 0, minKmh: Infinity, lossMs: 0 }
    deltaIn = undefined
    nearest = Infinity
    brakings = []
  }
  const speaksOf = (n: number) => {
    if (focus.only) return n === focus.only
    if (!focus.worst || !memory.size) return true
    return [...memory].sort((a, b) => b[1].lossMs - a[1].lossMs).slice(0, focus.worst).some(([x]) => x === n)
  }
  return (f: CoachFrame): CoachState => {
    if (f.m < prevM - 50) {
      k = 0
      warned = 0
      clear()
    }
    prevM = f.m
    const i = Math.min(last, Math.max(0, Math.round(f.m / ref.step)))
    const deltaMs = f.ms - ref.t[i]
    let say: string | undefined
    let c = corners[k]
    if (c && i > c.end) {
      if (deltaIn !== undefined) {
        const b = ownBraking(brakings, refs[k].brakeAt)
        const done = { ...cur, ...(b ? { brakeAt: b.at, releaseAt: b.to, maxBrake: b.max } : {}), lossMs: deltaMs - deltaIn }
        memory.set(c.n, done)
        if (!focus.before && !focus.guided && speaksOf(c.n)) {
          const items = advice(done, refs[k], focus)
          if (items.length) say = sentence(c.n, items, focus)
        }
      }
      while (corners[k] && i > corners[k].end) k++
      clear()
      c = corners[k]
    }
    if (c && i >= c.brakeStart - 30) {
      deltaIn ??= deltaMs
      if (f.steer !== undefined) cur.maxSteer = Math.max(cur.maxSteer ?? 0, Math.abs(f.steer))
      if (f.x !== undefined && f.z !== undefined) {
        const d = Math.hypot(f.x - refs[k].x, f.z - refs[k].z)
        // lejísimos no es otra trazada: es otro sistema de coordenadas
        if (d < nearest && d < 25) {
          nearest = d
          cur.outM = refs[k].outside(f.x, f.z)
        }
      }
      const b = brakings.at(-1)
      if (b?.open) {
        b.untilMs = f.ms
        if (f.brake < BRAKE_OFF) b.open = false
        else {
          b.to = f.m
          b.max = Math.max(b.max, f.brake)
        }
      } else if (f.brake >= BRAKE_ON) brakings.push({ at: f.m, to: f.m, ms: f.ms, untilMs: f.ms, max: f.brake, open: true })
      if (i >= c.brakeStart && f.kmh < cur.minKmh) {
        cur.minKmh = f.kmh
        cur.apexGear = f.gear
      }
      if (cur.gasAt === undefined && i >= c.apex && f.gas >= 0.6) cur.gasAt = f.m
    }
    // el aviso mira la siguiente frenada aunque la curva anterior aún no haya terminado: si esperase, saldría encima
    if ((focus.before || focus.guided) && !say) {
      const at = refs.findIndex((r, j) => corners[j].n > warned && r.brakeAt > f.m)
      const inM = at < 0 ? Infinity : refs[at].brakeAt - f.m
      const mps = f.kmh / 3.6
      if (at >= 0) {
        const n = corners[at].n
        const before = memory.get(n)
        const items = before ? advice(before, refs[at], focus) : []
        const d = Math.max(10, Math.round(inM / 10) * 10)
        let text = !speaksOf(n) ? undefined
          : focus.guided ? guide(n, refs[at])
          : before ? (items.length ? sentence(n, items, focus) : undefined)
          : focus.topics.includes('brake') ? (focus.amount === 'full' ? `En la curva ${n}, frena en ${d} metros.` : `Frena en ${d}.`)
          : undefined
        const note = notes.get(n)
        if (text && note) text += ` Tu referencia: ${note}.`
        // una frase larga tiene que empezar antes: hay que oírla entera y que te sobre tiempo para hacerle caso
        const need = text ? mps * (REACT_S + text.length / CHARS_PER_S) : 0
        if (inM <= Math.max(focus.leadM, need)) {
          warned = n
          if (inM < mps * TOO_LATE_S) text = undefined
          say = text
        }
      }
    }
    return {
      deltaMs,
      refKmh: ref.speed[i],
      refGas: ref.gas[i],
      refBrake: ref.brake[i],
      refGear: ref.gear[i],
      i,
      ...(c ? { next: { n: c.n, inM: Math.max(0, refs[k].brakeAt - f.m), gasInM: refs[k].gasAt - f.m, turnInM: refs[k].turnAt === undefined ? undefined : refs[k].turnAt! - f.m, worst: speaksOf(c.n) } } : {}),
      ...(say ? { say } : {}),
    }
  }
}
