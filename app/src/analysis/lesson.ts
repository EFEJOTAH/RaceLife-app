// La vuelta explicada como la contaría un instructor, solo con lo medido: qué cuesta más, por qué, cómo se practica y qué se nota al hacerlo bien.
import { fmtSec } from '../lib/format'
import { gains, type Fault, type Row } from './causes'
import { byWeight, cameFrom } from './diagnosis'
import { guideOf } from './guide'
import type { Habits, Pace } from './history'

/** Un trozo de la explicación; con `n`, la curva de la que habla. */
export interface Step { n?: number; text: string }
export interface Lesson {
  gapMs: number
  rows: Row[]
  /** lo que hace que las dos vueltas no se puedan comparar tal cual */
  unlike: string[]
  habits?: Habits
  pace?: Pace
  /** lo propio del coche que lleva */
  car?: string
}

const MIN_LOSS_MS = 40
const up = (s: string) => s[0].toUpperCase() + s.slice(1)
const cost = (r: Row) => Math.max(0, r.insight.lossMs) + (r.straight?.fault ? r.straight.lossMs : 0)
const faultsOf = (r: Row): Fault[] => [...(r.insight.lossMs >= MIN_LOSS_MS ? byWeight(r).slice(0, 2) : []), ...(r.straight?.fault ? [r.straight.fault] : [])]
const PACE: Record<Pace['level'], string> = {
  steady: 'Eres muy regular: ya puedes buscar tiempo curva a curva',
  fair: 'Eres bastante regular, pero todavía hay vueltas que se te escapan',
  rough: 'Tus vueltas cambian mucho de una a otra: antes que ir más rápido, busca repetir cinco iguales',
}
export const paceSaid = (p: Pace) => `${PACE[p.level]}. Tu vuelta normal va a ${fmtSec(p.gapMs)} s de la mejor.`
export const habitSaid = ({ of, list: [h] }: Habits) => `Lo que más repites es esto: ${h.type}. Sale en ${h.laps} de tus últimas ${of} vueltas${h.circuits > 1 ? ` y en ${h.circuits} circuitos distintos: es costumbre tuya, no de una curva` : ''}.`

export function lesson({ gapMs, rows, unlike, habits, pace, car }: Lesson): Step[] {
  const bad = rows.filter((r) => cost(r) >= MIN_LOSS_MS && faultsOf(r).length).sort((a, b) => cost(b) - cost(a)).slice(0, 3)
  const open = [gapMs > 0 ? `Pierdes ${fmtSec(gapMs)} s frente a la referencia.` : 'Vas más rápido que la referencia.', unlike.length > 0 && `Ojo, no son iguales: ${unlike.join(', ')}.`, pace && paceSaid(pace)].filter(Boolean).join(' ')
  if (!bad.length) return [{ text: `${open} ${gapMs > 0 ? 'Está repartido por toda la vuelta, sin un fallo claro. Sigue sumando vueltas iguales.' : 'No veo ninguna curva en la que pierdas de verdad. Repítelo.'}` }]
  const good = rows.filter((r) => r.insight.lossMs <= -MIN_LOSS_MS && gains(r.insight)).sort((a, b) => a.insight.lossMs - b.insight.lossMs)[0]
  const [first] = faultsOf(bad[0]), guide = guideOf(first.type)
  return [
    { text: `${open} Vamos con lo que más cuesta.` },
    ...bad.map((r, k) => {
      const [f, next] = faultsOf(r)
      const after = next && cameFrom(r.faults, next) === f ? ` De ahí viene también lo siguiente: ${next.type}.` : ''
      return { n: r.insight.n, text: `Curva ${r.insight.n}. Pierdes ${fmtSec(cost(r))} s: ${f.said}. ${k ? '' : `Cuesta tiempo porque ${f.why}. `}${up(f.fix)}.${after}` }
    }),
    ...(good ? [{ n: good.insight.n, text: `En la curva ${good.insight.n} ganas ${fmtSec(good.insight.lossMs)} s: ${gains(good.insight)}. Esa, igual.` }] : []),
    ...(habits?.list.length ? [{ text: habitSaid(habits) }] : []),
    ...(car ? [{ text: car }] : []),
    { text: `En la próxima salida piensa solo en la curva ${bad[0].insight.n}.${guide ? ` ${guide.drill} Sabrás que va bien por esto: ${guide.feel[0].toLowerCase()}${guide.feel.slice(1)}` : ''}` },
  ]
}
