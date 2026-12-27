// El plan de entreno: lo que más tiempo cuesta en una vuelta, convertido en dos o tres objetivos que se miden solos en las siguientes.
import { MAX_LENGTH_GAP, type Fault, type Row } from './causes'
import { byWeight } from './diagnosis'
import type { LapProfile } from './profile'
import { putRecord, readRecord } from '../lib/store'

export interface Goal {
  n: number
  straight: boolean
  type: string
  /** qué hacer */
  fix: string
  fromM: number
  toM: number
  /** lo que tardaste en ese trozo y lo que perdías frente a la referencia */
  baseMs: number
  lossMs: number
}
/** `laps`: lo que se ha tardado en cada objetivo en cada vuelta desde el plan. Se apunta al guardarla: después casi todas las vueltas se borran. */
export interface Plan { at: number; length: number; goals: Goal[]; laps: { at: number; ms: number[] }[] }
export type GoalState = 'waiting' | 'trying' | 'once' | 'done'

const GOALS = 3, WORTH_MS = 40, KEEP_LAPS = 60
/** Lo que no se entrena: un susto suelto, o algo que es del coche o viene de otra curva. */
const NOT_YOURS = new Set(['trompo o parada', 'menos velocidad punta', 'algo más lento'])

/** Lo que se tarda entre dos distancias de la vuelta; si la segunda va antes, pasando por la meta. */
export function spanMs(p: LapProfile, fromM: number, toM: number): number {
  const at = (m: number) => p.t[Math.max(0, Math.min(p.t.length - 1, Math.round(m / p.step)))]
  return fromM <= toM ? at(toM) - at(fromM) : p.t[p.t.length - 1] - at(fromM) + at(toM) - p.t[0]
}

export function makePlan(lap: LapProfile, ref: LapProfile, rows: Row[], at: number): Plan | undefined {
  const goal = (f: Fault, straight: boolean, lossMs: number, fromM: number, toM: number): Goal => ({ n: f.n, straight, type: f.type, fix: f.fix, fromM, toM, baseMs: spanMs(lap, fromM, toM), lossMs })
  const goals = rows.flatMap((r) => {
    const i = r.insight, f = byWeight(r).find((x) => x.phase !== 'straight' && !NOT_YOURS.has(x.type)), s = r.straight
    const own = f && !r.faults.some((x) => x.type === 'trompo o parada') ? [goal(f, false, i.lossMs, i.startM, i.endM)] : []
    const after = s?.fault && !NOT_YOURS.has(s.fault.type) ? [goal(s.fault, true, s.lossMs, s.fromM, s.toM)] : []
    // una por curva: la recta casi siempre arrastra lo de la curva de antes
    return [...own, ...after].filter((g) => g.lossMs >= WORTH_MS).sort((a, b) => b.lossMs - a.lossMs).slice(0, 1)
  }).sort((a, b) => b.lossMs - a.lossMs).slice(0, GOALS)
  return goals.length ? { at, length: ref.length, goals, laps: [] } : undefined
}

/** Apunta una vuelta nueva. Devuelve el mismo plan si no le toca: de antes, repetida o de otro trazado. */
export function scoreLap(plan: Plan, p: LapProfile, at: number): Plan {
  if (at <= plan.at || plan.laps.some((l) => l.at === at) || Math.abs(p.length - plan.length) > plan.length * MAX_LENGTH_GAP) return plan
  return { ...plan, laps: [...plan.laps, { at, ms: plan.goals.map((g) => spanMs(p, g.fromM, g.toM)) }].slice(-KEEP_LAPS) }
}

/** Cómo va un objetivo y lo más que se ha recuperado en él. Vale recuperar la mitad, y en dos vueltas: una puede ser suerte. */
export function goalState(plan: Plan, i: number): { state: GoalState; gotMs: number } {
  const g = plan.goals[i], got = plan.laps.map((l) => g.baseMs - l.ms[i]), met = got.filter((v) => v >= g.lossMs / 2).length
  return { state: !got.length ? 'waiting' : met > 1 ? 'done' : met ? 'once' : 'trying', gotMs: Math.max(0, ...got) }
}

/* Guardado en este equipo, uno por circuito y coche. shortcut: no viaja al móvil ni a la copia de seguridad, hasta que se eche en falta. */
const KEY = 'racelife-plans', MAX_PLANS = 40
const name = (circuitId: string, vehicleId: string) => `${circuitId}|${vehicleId}`
export const planOf = (circuitId: string, vehicleId: string): Plan | undefined => {
  const plan = readRecord<Plan | null>(KEY)[name(circuitId, vehicleId)]
  // hasta la 0.8.2 los planes se guardaban con «frena en el metro 4465 de la vuelta», que en pista no dice nada
  return plan ? { ...plan, goals: plan.goals.map((g) => ({ ...g, fix: g.fix.replace(/; la referencia frena en el metro \d+ de la vuelta/, '') })) } : undefined
}
export const savePlan = (circuitId: string, vehicleId: string, plan: Plan | null): void => putRecord(KEY, name(circuitId, vehicleId), plan, MAX_PLANS)
/** Al guardar una vuelta: si hay plan en ese circuito con ese coche, cuenta. */
export function trainLap(t: { circuitId: string; vehicleId: string; at: number; profile: LapProfile }): void {
  const plan = planOf(t.circuitId, t.vehicleId)
  if (!plan) return
  const next = scoreLap(plan, t.profile, t.at)
  if (next !== plan) savePlan(t.circuitId, t.vehicleId, next)
}
