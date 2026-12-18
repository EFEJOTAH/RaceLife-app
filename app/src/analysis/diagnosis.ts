// Los errores de tu vuelta, medidos y ordenados por lo que cuestan: cada pérdida de tiempo se clasifica (frenada tardía que no compensa,
// freno soltado de golpe, tramo sin pedales, gas tarde, correcciones de volante…) con sus números y su arreglo. Así el ingeniero
// no tiene que adivinar el error: lo recibe calculado y solo lo explica.
import { analyzeLap, detectCorners, type Corner, type CornerInsight, type PhaseName } from './corners'
import { balance } from './handling'
import type { LapProfile } from './profile'

const MATCH_M = 100
const MIN_LOSS_MS = 40
const MAX_LENGTH_GAP = 0.04 // dos vueltas con más diferencia de longitud no son el mismo trazado
const MAX_CORNER_MS = 4000 // una curva no pierde ni gana tanto: es un salto de tiempo en los datos
const m0 = (n: number) => Math.round(n)
const sec = (ms: number) => (Math.abs(ms) / 1000).toFixed(2).replace('.', ',')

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

  if (brakeDiff >= 4 && apexDiff <= -3) add('frenada tardía que no compensa', 'braking', `frenaste ${m0(brakeDiff)} m más tarde que en tu mejor vuelta y llegaste al vértice a ${m0(i.lap.apexSpeed)} km/h en vez de ${m0(i.ref.apexSpeed)}`, `frena ${m0(Math.max(4, brakeDiff - 2))} m antes y suelta el freno más progresivo: lo que ganas frenando tarde se pierde en el vértice`)
  else if (brakeDiff <= -8 && p.braking >= 30) add('frenada demasiado pronto', 'braking', `frenaste ${m0(-brakeDiff)} m antes que en tu mejor vuelta y perdiste ${sec(p.braking)} s solo en la frenada`, `retrasa el punto de frenada ${m0(Math.min(-brakeDiff, 10))} m, tantea de poco en poco`)
  if (peakDiff <= -10 && p.braking >= 30) add('frenada tímida', 'braking', `el pico de freno fue un ${Math.abs(peakDiff)} % menor que en tu mejor vuelta`, 'pisa el freno más fuerte al principio y suéltalo según pierdes velocidad')
  if (lap.releaseM <= ref.releaseM - 20 && apexDiff <= -2 && p.braking + p.entry + p.apex >= 25) add('freno soltado de golpe', 'entry', `sueltas el freno ${m0(-lap.releaseM)} m antes del vértice; en tu mejor vuelta lo arrastras hasta ${ref.releaseM >= 0 ? 'pasado el vértice' : `${m0(-ref.releaseM)} m antes`}`, 'arrastra el freno hasta el giro y suéltalo poco a poco: así el morro sigue cargado y el coche gira')
  if (lap.coastM - ref.coastM >= 15 && p.entry + p.apex >= 20) add('tramo sin pedales', 'entry', `vas ${m0(lap.coastM)} m sin gas ni freno entre soltar el freno y volver al gas (${m0(ref.coastM)} m en tu mejor vuelta)`, 'pasa del freno al gas sin hueco: aunque sea un hilo de gas, el coche no debe ir «a rueda libre»')
  if (entryDiff >= 8 && apexDiff <= -3) add('entrada pasada de velocidad', 'entry', `entraste ${m0(entryDiff)} km/h más rápido y llegaste al vértice ${m0(-apexDiff)} km/h más lento`, 'baja la velocidad de entrada: lo que sobra al entrar se paga en el vértice y en la salida')
  else if (apexDiff <= -4 && entryDiff <= 0 && p.apex + p.entry >= 25) add('vértice demasiado prudente', 'apex', `ibas ${m0(-apexDiff)} km/h más lento en el vértice sin haber entrado más rápido`, 'confía más en el agarre: suelta el freno antes si hace falta, pero mantén más velocidad en el giro')
  if (lap.balance >= 40 && lap.balance - ref.balance >= 20) add('subviraje', 'apex', 'en el vértice necesitas bastante más volante del que usa el coche normalmente: las delanteras patinan', 'menos entrada de velocidad o menos freno al girar; si pasa en muchas curvas, reglaje (más ala delantera, barra delantera más blanda)')
  else if (lap.balance <= -40 && lap.balance - ref.balance <= -20) add('sobreviraje', 'apex', 'en el vértice haces la curva con mucho menos volante del normal: la trasera se va', 'menos gas en el vértice y más progresivo; si se repite, reglaje (barra trasera más blanda, más ala trasera)')
  if (lap.fullGasM !== undefined && ref.fullGasM !== undefined && lap.fullGasM - ref.fullGasM >= 10 && p.exit >= 30) add('gas a fondo tarde', 'exit', `llegas al gas a fondo ${m0(lap.fullGasM)} m después del vértice; en tu mejor vuelta, a ${m0(ref.fullGasM)} m`, 'abre el gas antes, aunque sea progresivo: la salida es lo que más arrastras a la recta')
  if (lap.gasDips >= ref.gasDips + 1 && p.exit >= 20) add('gas a trompicones', 'exit', `sueltas el gas ${lap.gasDips} ${lap.gasDips === 1 ? 'vez' : 'veces'} en la salida y lo vuelves a pisar`, 'sube el gas de forma continua; si lo sueltas es que el coche patina o llegaste pasado')
  if (lap.steerFixes >= ref.steerFixes + 2) add('correcciones de volante', 'exit', `corriges el volante ${lap.steerFixes} veces después del vértice (${ref.steerFixes} en tu mejor vuelta)`, 'el coche se te mueve: menos gas al abrir el volante y un solo gesto suave de apertura')
  if (exitDiff <= -3 && p.exit >= 30 && !out.some((f) => f.phase === 'exit')) add('salida lenta', 'exit', `saliste ${m0(-exitDiff)} km/h más lento`, 'prioriza la salida: entra un poco más despacio si hace falta, para acelerar antes')
  return out
}

function allFaults(lap: LapProfile, ref: LapProfile): { insight: CornerInsight; faults: Fault[] }[] {
  if (lap.origin || ref.origin) return []
  if (Math.abs(lap.length - ref.length) > ref.length * MAX_LENGTH_GAP) return []
  const refCorners = detectCorners(ref)
  const lapCorners = detectCorners(lap)
  const lb = balance(lap), rb = balance(ref)
  const maxDist = Math.round(MATCH_M / lap.step)
  const { corners } = analyzeLap(lap, ref)
  return corners.filter((c) => Math.abs(c.lossMs) <= MAX_CORNER_MS).map((insight) => {
    const lc = lapCorners.find((c) => c.n === insight.n)
    const rc = refCorners.filter((r) => lc && Math.abs(r.apex - lc.apex) <= maxDist).sort((a, b) => Math.abs(a.apex - (lc as Corner).apex) - Math.abs(b.apex - (lc as Corner).apex))[0]
    if (!lc || !rc) return { insight, faults: [] }
    return { insight, faults: faults(insight, shape(lap, lc, lb), shape(ref, rc, rb)) }
  })
}

/** Los errores de la vuelta, de mayor a menor coste, con la causa medida y el arreglo; marca los que se repiten en las vueltas anteriores. */
export function diagnosis(lap: LapProfile, ref: LapProfile, before: LapProfile[] = []): string {
  const rows = allFaults(lap, ref)
  const losing = rows.filter((r) => r.insight.lossMs >= MIN_LOSS_MS && r.faults.length).sort((a, b) => b.insight.lossMs - a.insight.lossMs).slice(0, 4)
  if (!rows.length) return ''
  const seen = before.flatMap((b) => allFaults(b, ref).flatMap((r) => r.faults.map((f) => `${f.n}|${f.type}`)))
  const repeated = (f: Fault) => seen.filter((k) => k === `${f.n}|${f.type}`).length
  const lines = losing.map((r, k) => {
    const mine = [...r.faults].sort((a, b) => Math.abs(r.insight.phases[b.phase]) - Math.abs(r.insight.phases[a.phase])).slice(0, 2)
    return `${k + 1}) Curva ${r.insight.n} (en el metro ${m0(r.insight.apexM)}): pierde ${sec(r.insight.lossMs)} s. ${mine
      .map((f) => `${f.type.toUpperCase()}: ${f.said}${repeated(f) ? ` (ya te pasó en ${repeated(f)} de las ${before.length} vueltas anteriores)` : ''}. Arreglo: ${f.fix}`)
      .join('. Además, ')}.`
  })
  const count = new Map<string, number[]>()
  for (const r of losing) for (const f of r.faults) count.set(f.type, [...(count.get(f.type) ?? []), f.n])
  const top = [...count].filter(([, ns]) => ns.length >= 2).sort((a, b) => b[1].length - a[1].length)[0]
  const good = rows.filter((r) => r.insight.lossMs <= -40).sort((a, b) => a.insight.lossMs - b.insight.lossMs).slice(0, 2)
  const out: string[] = []
  if (lines.length) out.push(`DIAGNÓSTICO CALCULADO de tu última vuelta frente a tu mejor, de mayor a menor pérdida (son medidas, no suposiciones):\n${lines.join('\n')}`)
  else out.push('DIAGNÓSTICO CALCULADO: en tu última vuelta no hay ninguna curva que pierda más de 0,04 s frente a tu mejor vuelta con un error claro.')
  if (top) out.push(`El error que más repites: ${top[0]}, en las curvas ${top[1].join(', ')}. Es lo primero que hay que trabajar.`)
  if (good.length) out.push(`Lo que haces bien: ${good.map((r) => `curva ${r.insight.n} (gana ${sec(r.insight.lossMs)} s)`).join(' y ')}.`)
  return out.join('\n')
}

/** Lo mismo, en dos frases cortas para decirlo por la radio sin pasar por la IA: las dos curvas que más cuestan, con su error y su arreglo. */
export function spokenDiagnosis(lap: LapProfile, ref: LapProfile): string | undefined {
  const rows = allFaults(lap, ref).filter((r) => r.insight.lossMs >= MIN_LOSS_MS && r.faults.length).sort((a, b) => b.insight.lossMs - a.insight.lossMs).slice(0, 2)
  if (!rows.length) return undefined
  return rows
    .map((r) => {
      const f = [...r.faults].sort((a, b) => Math.abs(r.insight.phases[b.phase]) - Math.abs(r.insight.phases[a.phase]))[0]
      return `Curva ${r.insight.n}, pierdes ${sec(r.insight.lossMs)} segundos: ${f.said}. ${f.fix[0].toUpperCase()}${f.fix.slice(1)}.`
    })
    .join(' ')
}
