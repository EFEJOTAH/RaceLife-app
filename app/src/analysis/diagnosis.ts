// Los errores de tu vuelta, medidos y ordenados por lo que cuestan: cada pérdida de tiempo se clasifica (frenada tardía que no compensa,
// freno soltado de golpe, tramo sin pedales, gas tarde, correcciones de volante…) con sus números y su arreglo. Así el ingeniero
// no tiene que adivinar el error: lo recibe calculado y solo lo explica.
import { fmtSec } from '../lib/format'
import { causes, type Fault, type Row } from './causes'
import type { LapProfile } from './profile'

const MIN_LOSS_MS = 40
const SAME = { sameCar: true } // el ingeniero siempre compara con tu mejor vuelta de este coche

/** Las curvas que pierden tiempo con un error claro, de la que más cuesta a la que menos. */
const costly = (rows: Row[], max: number) => rows.filter((r) => r.insight.lossMs >= MIN_LOSS_MS && r.faults.length).sort((a, b) => b.insight.lossMs - a.insight.lossMs).slice(0, max)
/** Los errores de una curva, primero el de la parte donde más tiempo se va. */
export const byWeight = (r: Row) => {
  const cost = (f: Fault) => (f.phase === 'straight' ? 0 : Math.abs(r.insight.phases[f.phase]))
  return [...r.faults].sort((a, b) => cost(b) - cost(a))
}

/** Los errores de la vuelta, de mayor a menor coste, con la causa medida y el arreglo; marca los que se repiten en las vueltas anteriores. */
export function diagnosis(lap: LapProfile, ref: LapProfile, before: LapProfile[] = []): string {
  const rows = causes(lap, ref, SAME)
  if (!rows.length) return ''
  const losing = costly(rows, 4)
  const id = (f: Fault) => `${f.n}|${f.type}`
  const times = new Map<string, number>()
  for (const b of before) for (const r of causes(b, ref, SAME)) for (const f of r.faults) times.set(id(f), (times.get(id(f)) ?? 0) + 1)
  const again = (f: Fault) => (times.has(id(f)) ? ` (ya te pasó en ${times.get(id(f))} de las ${before.length} vueltas anteriores)` : '')
  const lines = losing.map((r, k) => {
    const mine = byWeight(r).slice(0, 2).map((f) => `${f.type.toUpperCase()}: ${f.said}${again(f)}. Por qué cuesta: ${f.why}. Arreglo: ${f.fix}`)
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
  const said = costly(causes(lap, ref, SAME), 2).map((r) => {
    const [f] = byWeight(r)
    return `Curva ${r.insight.n}, pierdes ${fmtSec(r.insight.lossMs)} segundos: ${f.said}. ${f.fix[0].toUpperCase()}${f.fix.slice(1)}.`
  })
  return said.length ? said.join(' ') : undefined
}
