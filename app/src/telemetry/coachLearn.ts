// Lo que el ingeniero aprende de ti sin IA: en qué curvas te sales o trompeas, por qué y con cuánto margen. Se guarda por circuito y coche.
import type { IncidentEvent } from '../analysis/incidents'

export interface Spot {
  /** veces que ha pasado */
  n: number
  causes: Record<string, number>
  /** suma de km/h pasados y de metros de frenada tardía, solo de las veces que se midieron */
  over: number
  late: number
  lates: number
}
export type Learned = Record<number, Spot>

const KEY = 'racelife.coach.learn'
const MAX = 40
const CAUSE: Record<string, string> = { entry: 'entrar pasado de velocidad', brake: 'soltar mal el freno al girar', exit: 'abrir el gas de golpe', lift: 'levantar el pie en plena curva' }

/** Suma un suceso a lo aprendido de su curva. */
export function learnSpot(prev: Spot | undefined, e: IncidentEvent): Spot {
  const s = prev ?? { n: 0, causes: {}, over: 0, late: 0, lates: 0 }
  return {
    n: s.n + 1,
    causes: e.cause ? { ...s.causes, [e.cause]: (s.causes[e.cause] ?? 0) + 1 } : s.causes,
    over: s.over + e.overKmh,
    late: s.late + (e.lateM ?? 0),
    lates: s.lates + (e.lateM === undefined ? 0 : 1),
  }
}

const topCause = (s: Spot) => Object.entries(s.causes).sort((a, b) => b[1] - a[1])[0]?.[0]

/** La frase que se añade al aviso cuando ya te ha pasado antes en esa curva. */
export function repeatNote(s: Spot): string | undefined {
  if (s.n < 2) return undefined
  const cause = topCause(s)
  const over = Math.round(s.over / s.n)
  const late = s.lates ? Math.round(s.late / s.lates) : 0
  const habit = cause === 'entry' && over >= 5 ? ` Sueles llegar ${over} kilómetros por hora pasado${late >= 5 ? ` y frenar ${late} metros tarde` : ''}: fija un punto de frenada antes y respétalo.` : cause ? ` Casi siempre por ${CAUSE[cause]}.` : ''
  return `Es la ${s.n}ª vez en esta curva.${habit}`
}

/** Respuesta a «¿dónde me salgo más?»: las curvas con más sucesos, con su causa habitual. */
export function spotsText(l: Learned): string | undefined {
  const top = Object.entries(l).map(([n, s]) => ({ n: Number(n), s })).sort((a, b) => b.s.n - a.s.n).slice(0, 3)
  if (!top.length) return undefined
  return `Donde más se te va: ${top.map(({ n, s }) => `la curva ${n}, ${s.n} ${s.n === 1 ? 'vez' : 'veces'}${topCause(s) ? ` por ${CAUSE[topCause(s) as string]}` : ''}`).join('; ')}.`
}

function all(): Record<string, Learned> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, Learned>) : {}
  } catch {
    return {}
  }
}

export const loadLearned = (combo: string): Learned => all()[combo] ?? {}

/** Apunta el suceso, lo guarda y devuelve lo que hay que añadir al aviso. */
export function recordIncident(combo: string, e: IncidentEvent): string | undefined {
  if (e.corner === undefined) return undefined
  const store = all()
  const learned = store[combo] ?? {}
  const spot = learnSpot(learned[e.corner], e)
  delete store[combo] // se vuelve a meter al final: se tiran primero las combinaciones que hace más que no usas
  store[combo] = { ...learned, [e.corner]: spot }
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(store).slice(-MAX))))
  } catch {
    // sin almacenamiento: lo aprendido dura hasta cerrar la app
  }
  return repeatNote(spot)
}
