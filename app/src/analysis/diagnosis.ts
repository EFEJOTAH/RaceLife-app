// Los errores de tu vuelta, medidos y ordenados por lo que cuestan: cada pérdida de tiempo se clasifica (frenada tardía que no compensa,
// freno soltado de golpe, tramo sin pedales, gas tarde, correcciones de volante…) con sus números y su arreglo. Así el ingeniero
// no tiene que adivinar el error: lo recibe calculado y solo lo explica.
import { fmtSec } from '../lib/format'
import { insightOf, pairCorners, type Corner, type CornerInsight, type PhaseName } from './corners'
import { balance } from './handling'
import type { LapProfile } from './profile'

const MIN_LOSS_MS = 40
const MAX_LENGTH_GAP = 0.04 // dos vueltas con más diferencia de longitud no son el mismo trazado
const MAX_CORNER_MS = 4000 // una curva no pierde ni gana tanto: es un salto de tiempo en los datos

interface Shape {
  /** metros entre el vértice y donde sueltas el freno: positivo, sigues frenando pasado el vértice */
  releaseM: number
  /** metros sin gas ni freno entre soltar el freno y volver a pisar el gas */
  coastM: number
  /** metros desde el vértice hasta el gas a fondo */
  fullGasM?: number
  /** veces que sueltas el gas en la salida y vuelves a pisarlo */
  gasDips: number
  /** veces que cambias de sentido el volante después del vértice */
  steerFixes: number
  gear: number
  /** de −100 (sobrevira) a +100 (subvira) en el vértice */
  balance: number
}

function shape(p: LapProfile, c: Corner, bal?: number[]): Shape {
  const n = p.speed.length
  let last = -1
  for (let i = c.brakeStart; i <= Math.min(n - 1, c.apex + 8); i++) if (p.brake[i] >= 0.1) last = i
  let coast = 0
  for (let i = Math.max(c.brakeStart, last); i <= Math.min(n - 1, c.end); i++) if (p.brake[i] < 0.1 && p.gas[i] < 0.2) coast++
  const full = p.gas.findIndex((g, i) => i >= c.apex && g >= 0.95)
  let dips = 0, hi = p.gas[c.apex] ?? 0, lo = 1, dipped = false
  for (let i = c.apex; i <= Math.min(n - 1, c.end + 4); i++) {
    const g = p.gas[i]
    if (!dipped) {
      hi = Math.max(hi, g)
      if (hi - g >= 0.25) { dipped = true; lo = g }
    } else {
      lo = Math.min(lo, g)
      if (g - lo >= 0.25) { dips++; dipped = false; hi = g }
    }
  }
  const maxSteer = Math.max(0.01, ...p.steer.slice(c.brakeStart, c.end + 1).map(Math.abs))
  const thr = maxSteer * 0.1
  let dir = 0, ext = p.steer[c.apex], fixes = 0
  for (let i = c.apex + 1; i < Math.min(n, c.end + 4); i++) {
    const v = p.steer[i]
    if (dir === 0) { if (v - ext >= thr) { dir = 1; ext = v } else if (ext - v >= thr) { dir = -1; ext = v } }
    else if (dir === 1) { if (v > ext) ext = v; else if (ext - v >= thr) { dir = -1; ext = v; fixes++ } }
    else if (v < ext) ext = v
    else if (v - ext >= thr) { dir = 1; ext = v; fixes++ }
  }
  const near = bal ? bal.slice(Math.max(0, c.apex - 4), c.apex + 9) : []
  return {
    releaseM: last < 0 ? 0 : (last - c.apex) * p.step,
    coastM: coast * p.step,
    fullGasM: full >= 0 && full <= c.end + 40 ? (full - c.apex) * p.step : undefined,
    gasDips: dips,
    steerFixes: fixes,
    gear: p.gear[c.apex],
    balance: near.length ? near.reduce((a, b) => a + b, 0) / near.length : 0,
  }
}

export interface Fault {
  /** curva donde ocurre */
  n: number
  type: string
  phase: PhaseName
  /** lo que has hecho, con números */
  said: string
  /** qué hacer */
  fix: string
}

/** Los errores concretos de una curva frente a la referencia. */
function faults(i: CornerInsight, lap: Shape, ref: Shape): Fault[] {
  if (!i.ref) return []
  const out: Fault[] = []
  const add = (type: string, phase: PhaseName, said: string, fix: string) => out.push({ n: i.n, type, phase, said, fix })
  const brakeDiff = i.lap.brakeStartM - i.ref.brakeStartM // + = frenas más tarde
  const peakDiff = Math.round((i.lap.brakePeak - i.ref.brakePeak) * 100)
  const entryDiff = i.lap.entrySpeed - i.ref.entrySpeed
  const apexDiff = i.lap.apexSpeed - i.ref.apexSpeed
  const exitDiff = i.lap.exitSpeed - i.ref.exitSpeed
  const p = i.phases

  if (brakeDiff >= 4 && apexDiff <= -3) add('frenada tardía que no compensa', 'braking', `frenaste ${Math.round(brakeDiff)} m más tarde que en tu mejor vuelta y llegaste al vértice a ${Math.round(i.lap.apexSpeed)} km/h en vez de ${Math.round(i.ref.apexSpeed)}`, `frena ${Math.round(Math.max(4, brakeDiff - 2))} m antes y suelta el freno más progresivo: lo que ganas frenando tarde se pierde en el vértice`)
  else if (brakeDiff <= -8 && p.braking >= 30) add('frenada demasiado pronto', 'braking', `frenaste ${Math.round(-brakeDiff)} m antes que en tu mejor vuelta y perdiste ${fmtSec(p.braking)} s solo en la frenada`, `retrasa el punto de frenada ${Math.round(Math.min(-brakeDiff, 10))} m, tantea de poco en poco`)
  if (peakDiff <= -10 && p.braking >= 30) add('frenada tímida', 'braking', `el pico de freno fue un ${Math.abs(peakDiff)} % menor que en tu mejor vuelta`, 'pisa el freno más fuerte al principio y suéltalo según pierdes velocidad')
  if (lap.releaseM <= ref.releaseM - 20 && apexDiff <= -2 && p.braking + p.entry + p.apex >= 25) add('freno soltado de golpe', 'entry', `sueltas el freno ${Math.round(-lap.releaseM)} m antes del vértice; en tu mejor vuelta lo arrastras hasta ${ref.releaseM >= 0 ? 'pasado el vértice' : `${Math.round(-ref.releaseM)} m antes`}`, 'arrastra el freno hasta el giro y suéltalo poco a poco: así el morro sigue cargado y el coche gira')
  if (lap.coastM - ref.coastM >= 15 && p.entry + p.apex >= 20) add('tramo sin pedales', 'entry', `vas ${Math.round(lap.coastM)} m sin gas ni freno entre soltar el freno y volver al gas (${Math.round(ref.coastM)} m en tu mejor vuelta)`, 'pasa del freno al gas sin hueco: aunque sea un hilo de gas, el coche no debe ir «a rueda libre»')
  if (entryDiff >= 8 && apexDiff <= -3) add('entrada pasada de velocidad', 'entry', `entraste ${Math.round(entryDiff)} km/h más rápido y llegaste al vértice ${Math.round(-apexDiff)} km/h más lento`, 'baja la velocidad de entrada: lo que sobra al entrar se paga en el vértice y en la salida')
  else if (apexDiff <= -4 && entryDiff <= 0 && p.apex + p.entry >= 25) add('vértice demasiado prudente', 'apex', `ibas ${Math.round(-apexDiff)} km/h más lento en el vértice sin haber entrado más rápido`, 'confía más en el agarre: suelta el freno antes si hace falta, pero mantén más velocidad en el giro')
  if (lap.balance >= 40 && lap.balance - ref.balance >= 20) add('subviraje', 'apex', 'en el vértice necesitas bastante más volante del que usa el coche normalmente: las delanteras patinan', 'menos entrada de velocidad o menos freno al girar; si pasa en muchas curvas, reglaje (más ala delantera, barra delantera más blanda)')
  else if (lap.balance <= -40 && lap.balance - ref.balance <= -20) add('sobreviraje', 'apex', 'en el vértice haces la curva con mucho menos volante del normal: la trasera se va', 'menos gas en el vértice y más progresivo; si se repite, reglaje (barra trasera más blanda, más ala trasera)')
  if (lap.fullGasM !== undefined && ref.fullGasM !== undefined && lap.fullGasM - ref.fullGasM >= 10 && p.exit >= 30) add('gas a fondo tarde', 'exit', `llegas al gas a fondo ${Math.round(lap.fullGasM)} m después del vértice; en tu mejor vuelta, a ${Math.round(ref.fullGasM)} m`, 'abre el gas antes, aunque sea progresivo: la salida es lo que más arrastras a la recta')
  if (lap.gasDips >= ref.gasDips + 1 && p.exit >= 20) add('gas a trompicones', 'exit', `sueltas el gas ${lap.gasDips} ${lap.gasDips === 1 ? 'vez' : 'veces'} en la salida y lo vuelves a pisar`, 'sube el gas de forma continua; si lo sueltas es que el coche patina o llegaste pasado')
  if (lap.steerFixes >= ref.steerFixes + 2) add('correcciones de volante', 'exit', `corriges el volante ${lap.steerFixes} veces después del vértice (${ref.steerFixes} en tu mejor vuelta)`, 'el coche se te mueve: menos gas al abrir el volante y un solo gesto suave de apertura')
  if (exitDiff <= -3 && p.exit >= 30 && !out.some((f) => f.phase === 'exit')) add('salida lenta', 'exit', `saliste ${Math.round(-exitDiff)} km/h más lento`, 'prioriza la salida: entra un poco más despacio si hace falta, para acelerar antes')
  return out
}

type Row = { insight: CornerInsight; faults: Fault[] }

function allFaults(lap: LapProfile, ref: LapProfile): Row[] {
  if (lap.origin || ref.origin) return []
  if (Math.abs(lap.length - ref.length) > ref.length * MAX_LENGTH_GAP) return []
  const lapBalance = balance(lap), refBalance = balance(ref)
  return pairCorners(lap, ref)
    .map((p): Row => {
      const insight = insightOf(lap, ref, p.lap, p.ref)
      return { insight, faults: p.ref ? faults(insight, shape(lap, p.lap, lapBalance), shape(ref, p.ref, refBalance)) : [] }
    })
    .filter((r) => Math.abs(r.insight.lossMs) <= MAX_CORNER_MS)
}

/** Las curvas que pierden tiempo con un error claro, de la que más cuesta a la que menos. */
const costly = (rows: Row[], max: number) => rows.filter((r) => r.insight.lossMs >= MIN_LOSS_MS && r.faults.length).sort((a, b) => b.insight.lossMs - a.insight.lossMs).slice(0, max)
/** Los errores de una curva, primero el de la parte donde más tiempo se va. */
const byWeight = (r: Row) => [...r.faults].sort((a, b) => Math.abs(r.insight.phases[b.phase]) - Math.abs(r.insight.phases[a.phase]))

/** Los errores de la vuelta, de mayor a menor coste, con la causa medida y el arreglo; marca los que se repiten en las vueltas anteriores. */
export function diagnosis(lap: LapProfile, ref: LapProfile, before: LapProfile[] = []): string {
  const rows = allFaults(lap, ref)
  if (!rows.length) return ''
  const losing = costly(rows, 4)
  const id = (f: Fault) => `${f.n}|${f.type}`
  const times = new Map<string, number>()
  for (const b of before) for (const r of allFaults(b, ref)) for (const f of r.faults) times.set(id(f), (times.get(id(f)) ?? 0) + 1)
  const again = (f: Fault) => (times.has(id(f)) ? ` (ya te pasó en ${times.get(id(f))} de las ${before.length} vueltas anteriores)` : '')
  const lines = losing.map((r, k) => {
    const mine = byWeight(r).slice(0, 2).map((f) => `${f.type.toUpperCase()}: ${f.said}${again(f)}. Arreglo: ${f.fix}`)
    return `${k + 1}) Curva ${r.insight.n} (en el metro ${Math.round(r.insight.apexM)}): pierde ${fmtSec(r.insight.lossMs)} s. ${mine.join('. Además, ')}.`
  })
  const where = new Map<string, number[]>()
  for (const f of losing.flatMap((r) => r.faults)) where.set(f.type, [...(where.get(f.type) ?? []), f.n])
  const top = [...where].filter(([, ns]) => ns.length >= 2).sort((a, b) => b[1].length - a[1].length)[0]
  const good = rows.filter((r) => r.insight.lossMs <= -MIN_LOSS_MS).sort((a, b) => a.insight.lossMs - b.insight.lossMs).slice(0, 2)
  return [
    lines.length
      ? `DIAGNÓSTICO CALCULADO de tu última vuelta frente a tu mejor, de mayor a menor pérdida (son medidas, no suposiciones):\n${lines.join('\n')}`
      : 'DIAGNÓSTICO CALCULADO: en tu última vuelta no hay ninguna curva que pierda más de 0,04 s frente a tu mejor vuelta con un error claro.',
    top && `El error que más repites: ${top[0]}, en las curvas ${top[1].join(', ')}. Es lo primero que hay que trabajar.`,
    good.length && `Lo que haces bien: ${good.map((r) => `curva ${r.insight.n} (gana ${fmtSec(r.insight.lossMs)} s)`).join(' y ')}.`,
  ].filter(Boolean).join('\n')
}

/** Lo mismo, en dos frases cortas para decirlo por la radio sin pasar por la IA: las dos curvas que más cuestan, con su error y su arreglo. */
export function spokenDiagnosis(lap: LapProfile, ref: LapProfile): string | undefined {
  const said = costly(allFaults(lap, ref), 2).map((r) => {
    const [f] = byWeight(r)
    return `Curva ${r.insight.n}, pierdes ${fmtSec(r.insight.lossMs)} segundos: ${f.said}. ${f.fix[0].toUpperCase()}${f.fix.slice(1)}.`
  })
  return said.length ? said.join(' ') : undefined
}
