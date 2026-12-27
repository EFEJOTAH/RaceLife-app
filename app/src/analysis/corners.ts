import { fmtSec } from '../lib/format'
import type { LapProfile } from './profile'

/** Una curva de una vuelta; todo son índices de muestra (la distancia en metros es índice × step). */
export interface Corner {
  n: number
  /** inicio de la frenada (o de la bajada de velocidad si no se frena) */
  brakeStart: number
  /** fin de la frenada */
  brakeEnd: number
  /** punto de velocidad mínima */
  apex: number
  /** fin de la curva: la velocidad ha recuperado casi todo lo perdido */
  end: number
}

export interface CornerMetrics {
  apexM: number
  brakeStartM: number
  brakePeak: number
  entrySpeed: number
  apexSpeed: number
  exitSpeed: number
}

export type PhaseName = 'braking' | 'entry' | 'apex' | 'exit'

export interface CornerInsight {
  n: number
  startM: number
  apexM: number
  endM: number
  /** Tiempo perdido (+) o ganado (−) en toda la curva frente a la referencia. */
  lossMs: number
  phases: Record<PhaseName, number>
  lap: CornerMetrics
  /** sin ella, la curva no aparece en la vuelta de referencia */
  ref?: CornerMetrics
  tips: string[]
}

const LOOK_M = 300 // hasta dónde se mira atrás y adelante de una curva
const MIN_DROP = 15 // km/h que tiene que bajar la velocidad para contar como curva
const MIN_RECOVER = 8 // km/h que tiene que recuperar después
const MERGE_M = 60 // dos mínimos más cerca que esto son la misma curva
const MATCH_M = 100 // una curva de la vuelta y otra de la referencia son la misma si sus vértices están más cerca que esto
const BRAKE_ON = 0.1

const smooth = (a: number[]) => a.map((_, i) => (a[Math.max(0, i - 1)] + a[i] + a[Math.min(a.length - 1, i + 1)]) / 3)
const maxOf = (a: number[], from: number, to: number) => Math.max(...a.slice(Math.max(0, from), Math.min(a.length, to + 1)))

/** Curvas de una vuelta: cada bajada clara de velocidad que luego se recupera. */
export function detectCorners(p: LapProfile): Corner[] {
  const n = p.speed.length
  if (n < 10) return []
  const sp = smooth(p.speed)
  const look = Math.round(LOOK_M / p.step)
  const w = Math.max(1, Math.round(30 / p.step))

  const mins: number[] = []
  for (let i = 1; i < n - 1; i++) {
    let isMin = true
    for (let j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) {
      if (sp[j] < sp[i]) {
        isMin = false
        break
      }
    }
    if (!isMin) continue
    if (maxOf(sp, i - look, i) - sp[i] >= MIN_DROP && maxOf(sp, i, i + look) - sp[i] >= MIN_RECOVER) mins.push(i)
  }

  // un mismo vértice puede dar varios mínimos seguidos (meseta): se queda con el más bajo de cada grupo
  const apexes: number[] = []
  const mergeN = Math.round(MERGE_M / p.step)
  for (const i of mins) {
    const last = apexes[apexes.length - 1]
    if (last !== undefined && i - last < mergeN) {
      if (sp[i] < sp[last]) apexes[apexes.length - 1] = i
    } else apexes.push(i)
  }

  const found = apexes.map((a, k) => {
    // en curvas enlazadas no se mira más atrás del vértice anterior: esa frenada es de la otra curva
    let pk = Math.max(0, a - look, k ? apexes[k - 1] : 0)
    for (let i = pk; i <= a; i++) if (sp[i] > sp[pk]) pk = i
    let bs = pk
    for (let i = pk; i <= a; i++) {
      if (p.brake[i] >= BRAKE_ON) {
        bs = i
        break
      }
    }
    const apexA = Math.max(bs, a - 2)
    let be = apexA
    for (let i = bs + 1; i <= apexA; i++) {
      if (p.brake[i] < BRAKE_ON) {
        be = i
        break
      }
    }
    const target = sp[a] + 0.8 * (sp[pk] - sp[a])
    let end = Math.min(n - 1, a + 40)
    for (let i = a; i <= Math.min(n - 1, a + look); i++) {
      if (sp[i] >= target) {
        end = i
        break
      }
    }
    return { n: k + 1, brakeStart: bs, brakeEnd: Math.min(be, apexA), apex: a, end: Math.max(end, Math.min(n - 1, a + 2)) }
  })
  // donde empieza la frenada siguiente se acaba esta curva: sin eso, el mismo tiempo contaría en las dos
  return found.map((c, k) => ({ ...c, end: Math.max(c.apex, Math.min(c.end, found[k + 1]?.brakeStart ?? c.end)) }))
}

function metrics(p: LapProfile, c: Corner): CornerMetrics {
  return {
    apexM: c.apex * p.step,
    brakeStartM: c.brakeStart * p.step,
    brakePeak: Math.max(0, ...p.brake.slice(c.brakeStart, c.brakeEnd + 1)),
    entrySpeed: p.speed[c.brakeStart],
    apexSpeed: Math.min(...p.speed.slice(Math.max(0, c.apex - 2), c.apex + 3)),
    exitSpeed: p.speed[c.end],
  }
}

/** Tiempo extra (+) o ganado (−) entre dos puntos de la pista, frente a la referencia. */
export const lossBetween = (lap: LapProfile, ref: LapProfile, from: number, to: number) => {
  const last = Math.min(lap.t.length, ref.t.length) - 1
  const a = Math.min(from, last)
  const b = Math.min(to, last)
  return lap.t[b] - lap.t[a] - (ref.t[b] - ref.t[a])
}

export const PHASE_NAME: Record<PhaseName, string> = { braking: 'la frenada', entry: 'la entrada', apex: 'el vértice', exit: 'la salida' }

function tips(lap: CornerMetrics, ref: CornerMetrics, phases: Record<PhaseName, number>): string[] {
  const out: string[] = []
  const brakeDiff = lap.brakeStartM - ref.brakeStartM // + = frenas más tarde en la pista
  const peakDiff = Math.round((lap.brakePeak - ref.brakePeak) * 100)
  const entryDiff = lap.entrySpeed - ref.entrySpeed
  const apexDiff = lap.apexSpeed - ref.apexSpeed
  const exitDiff = lap.exitSpeed - ref.exitSpeed
  if (Math.abs(brakeDiff) >= 4) out.push(`Frenaste ${Math.round(Math.abs(brakeDiff))} m ${brakeDiff > 0 ? 'más tarde' : 'antes'} que en la vuelta de referencia.`)
  if (Math.abs(peakDiff) >= 5) out.push(`La fuerza máxima de freno fue un ${Math.abs(peakDiff)} % ${peakDiff > 0 ? 'mayor' : 'menor'}.`)
  if (Math.abs(entryDiff) >= 5) out.push(`Entraste ${Math.round(Math.abs(entryDiff))} km/h más ${entryDiff > 0 ? 'rápido' : 'lento'}.`)
  if (Math.abs(apexDiff) >= 3) out.push(`En el vértice ibas ${Math.round(Math.abs(apexDiff))} km/h más ${apexDiff > 0 ? 'rápido' : 'lento'}.`)
  if (Math.abs(exitDiff) >= 3) out.push(`Saliste ${Math.round(Math.abs(exitDiff))} km/h más ${exitDiff > 0 ? 'rápido' : 'lento'}.`)
  for (const k of ['braking', 'entry', 'apex', 'exit'] as const) {
    if (Math.abs(phases[k]) >= 30) out.push(`${phases[k] > 0 ? 'Perdiste' : 'Ganaste'} ${fmtSec(phases[k])} s en ${PHASE_NAME[k]}.`)
  }
  if (brakeDiff >= 4 && apexDiff <= -3) out.push('Frenar más tarde no te dio nada: llegaste al vértice más lento. Prueba a frenar antes y soltar el freno con más suavidad.')
  else if (entryDiff >= 10 && apexDiff <= -3) out.push('Entrar tan rápido te cuesta velocidad en el vértice y en la salida.')
  if (exitDiff <= -3 && phases.exit >= 30) out.push('Intenta acelerar antes y de forma más progresiva a la salida.')
  return out
}

/** La curva en una frase corta: lo primero que habría que cambiar en ella. */
export function headline(c: CornerInsight): string {
  if (!c.ref) return ''
  const early = Math.round(c.ref.brakeStartM - c.lap.brakeStartM) // + = frenas antes que la referencia
  const exit = Math.round(c.ref.exitSpeed - c.lap.exitSpeed)
  const apex = Math.round(c.ref.apexSpeed - c.lap.apexSpeed)
  const entry = Math.round(c.ref.entrySpeed - c.lap.entrySpeed)
  if (early >= 5 && c.phases.braking > 0) return `Frena ${early} m más tarde`
  if (early <= -5 && apex >= 3) return `Frena ${-early} m antes`
  if (apex >= 3 && apex >= exit) return `Lleva ${apex} km/h más en el vértice`
  if (exit >= 3) return `Sales ${exit} km/h más lento: da gas antes`
  if (entry >= 5) return `Entra ${entry} km/h más rápido`
  const worst = (Object.keys(c.phases) as PhaseName[]).reduce((a, b) => (c.phases[b] > c.phases[a] ? b : a))
  return `El tiempo se va en ${PHASE_NAME[worst]}`
}

/** Cada curva de la vuelta con la suya de la referencia: la del vértice más cercano que no tenga ya otra. */
export function pairCorners(lap: LapProfile, ref: LapProfile): { lap: Corner; ref?: Corner }[] {
  const free = detectCorners(ref)
  const maxDist = Math.round(MATCH_M / lap.step)
  return detectCorners(lap).map((c) => {
    const gap = (r: Corner) => Math.abs(r.apex - c.apex)
    const near = free.reduce<Corner | undefined>((best, r) => (gap(r) <= maxDist && (!best || gap(r) < gap(best)) ? r : best), undefined)
    if (near) free.splice(free.indexOf(near), 1)
    return { lap: c, ref: near }
  })
}

const NO_LOSS: Record<PhaseName, number> = { braking: 0, entry: 0, apex: 0, exit: 0 }

/** Lo que cuesta una curva frente a la de referencia, y en qué parte de ella. */
export function insightOf(lap: LapProfile, ref: LapProfile, c: Corner, r?: Corner): CornerInsight {
  const base = { n: c.n, startM: c.brakeStart * lap.step, apexM: c.apex * lap.step, endM: c.end * lap.step, lap: metrics(lap, c) }
  if (!r) return { ...base, lossMs: lossBetween(lap, ref, c.brakeStart, c.end), phases: NO_LOSS, tips: ['Esta curva no aparece en la vuelta de referencia.'] }
  const apexA = Math.max(c.brakeStart, c.apex - 2)
  const apexB = Math.min(lap.speed.length - 1, c.apex + 2)
  const phases = {
    braking: lossBetween(lap, ref, c.brakeStart, c.brakeEnd),
    entry: lossBetween(lap, ref, c.brakeEnd, apexA),
    apex: lossBetween(lap, ref, apexA, apexB),
    exit: lossBetween(lap, ref, apexB, c.end),
  }
  // la salida se compara en el mismo punto de la pista: cada vuelta acaba la curva en un sitio, y al final de la suya todas van parecido
  const out = Math.max(Math.min(c.end, r.end), c.apex, r.apex)
  base.lap.exitSpeed = lap.speed[Math.min(out, lap.speed.length - 1)]
  const refMetrics = { ...metrics(ref, r), exitSpeed: ref.speed[Math.min(out, ref.speed.length - 1)] }
  return { ...base, ref: refMetrics, lossMs: lossBetween(lap, ref, c.brakeStart, c.end), phases, tips: tips(base.lap, refMetrics, phases) }
}

/** Compara una vuelta con la de referencia curva a curva: dónde se pierde el tiempo y por qué. */
export function analyzeLap(lap: LapProfile, ref: LapProfile): { totalLossMs: number; corners: CornerInsight[] } {
  const last = Math.min(lap.t.length, ref.t.length) - 1
  return { totalLossMs: last > 0 ? lap.t[last] - ref.t[last] : 0, corners: pairCorners(lap, ref).map((p) => insightOf(lap, ref, p.lap, p.ref)) }
}
