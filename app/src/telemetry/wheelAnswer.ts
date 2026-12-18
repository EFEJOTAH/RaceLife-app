// «¿Qué temperatura tiene el neumático trasero izquierdo?»: un dato de unas ruedas concretas, tal cual lo manda el juego. Nada se inventa:
// si el juego no manda ese dato, se dice cuál es el que falta.
import type { CarData } from './carInfo'
import { heatOf, pressureLevel, TEMP_WINDOW, PRESSURE_WINDOW } from './tyreWindow'

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const NAMES = ['delantera izquierda', 'delantera derecha', 'trasera izquierda', 'trasera derecha']
const fits = (v: number[] | undefined, min: number, max: number): v is number[] => v?.length === 4 && v.every((n) => Number.isFinite(n) && n >= min && n <= max)
const num = (n: number, d: number) => n.toFixed(d).replace('.', ',')

type Measure = 'temp' | 'press' | 'wear'
const WHAT: Record<Measure, string> = { temp: 'la temperatura', press: 'la presión', wear: 'el desgaste' }

/** Contesta si se pregunta por la temperatura, presión o desgaste de unas ruedas o frenos concretos (delanteras, traseras, izquierdas, derechas). Si no hay ninguna posición, lo dejan a otros. */
export function wheelAnswer(question: string, c: CarData | undefined): string | undefined {
  const q = plain(question)
  const brakes = /freno|disco/.test(q)
  if (!brakes && !/neumatic|rueda|goma|llanta/.test(q)) return undefined
  if (/por que|porque|como (bajo|subo|mejoro|arreglo|consigo)|que (hago|toco|cambio)|deberia|ideal|se me/.test(q)) return undefined
  const front = /delanter|delante/.test(q), rear = /traser|detras|atras/.test(q)
  const left = /izquierd/.test(q), right = /derech/.test(q)
  if (!front && !rear && !left && !right) return undefined
  const asked: Measure | undefined = /presion|psi/.test(q) ? 'press' : /desgast|gastad|vida/.test(q) ? 'wear' : /temperatura|grados|calor|calient|fri[oa]/.test(q) ? 'temp' : undefined
  if (brakes && asked && asked !== 'temp') return undefined
  if (!c) return 'No me llegan datos del coche: el juego está en un menú o cerrado.'
  const idx = [0, 1, 2, 3].filter((i) => (!front && !rear ? true : (front && i < 2) || (rear && i >= 2)) && (!left && !right ? true : (left && i % 2 === 0) || (right && i % 2 === 1)))
  // sin decir qué medida: un resumen de lo que el juego sí manda de esas ruedas
  if (!asked) {
    const parts = (brakes ? ['temp'] : ['temp', 'press', 'wear']).map((m) => one(m as Measure, c, idx, brakes, true)).filter((p): p is string => !!p)
    return parts.length ? parts.join(' ') : `${c.game ?? 'El juego'} no me manda datos de ${brakes ? 'los frenos' : 'los neumáticos'}.`
  }
  return one(asked, c, idx, brakes, false)
}

/** Una medida de unas ruedas. En el resumen, lo que el juego no manda se calla; si se pregunta por ello, se dice. */
function one(measure: Measure, c: CarData, idx: number[], brakes: boolean, summary: boolean): string | undefined {
  const [values, min, max, unit, digits] =
    measure === 'temp' ? (brakes ? [c.brakes, 5, 1500, 'grados', 0] as const : [c.core, 5, 250, 'grados', 0] as const)
      : measure === 'press' ? [c.press, 5, 80, 'psi', 1] as const
        : [c.wear, 1, 100, '% de vida', 0] as const
  const what = brakes ? 'la temperatura de los frenos' : `${WHAT[measure]} de los neumáticos`
  if (!fits(values, min, max)) return summary ? undefined : `${c.game ?? 'El juego'} no me manda ${what}.`

  const part = (i: number) => `${num(values[i], digits)}`
  let said: string
  if (idx.length === 1) said = `${brakes ? 'Freno' : 'Neumático'} ${NAMES[idx[0]]}: ${part(idx[0])} ${unit}.`
  else if (idx.length === 2 && idx[0] < 2 === idx[1] < 2) said = `${idx[0] < 2 ? 'Delante' : 'Detrás'}: la izquierda ${part(idx[0])} y la derecha ${part(idx[1])} ${unit}.`
  else if (idx.length === 2) said = `${idx[0] % 2 === 0 ? 'Lado izquierdo' : 'Lado derecho'}: delante ${part(idx[0])} y detrás ${part(idx[1])} ${unit}.`
  else said = `Delante, ${part(0)} la izquierda y ${part(1)} la derecha. Detrás, ${part(2)} la izquierda y ${part(3)} la derecha, en ${unit}.`

  if (measure === 'temp' && !brakes) {
    const hot = Math.max(...idx.map((i) => values[i])), cold = Math.min(...idx.map((i) => values[i]))
    const h = heatOf(hot), k = heatOf(cold)
    said += k === 'cold' ? ` Fría: por debajo de ${TEMP_WINDOW.lowC}, aún sin agarre completo.` : h === 'hot' ? ' Sobrecalentada: baja el ritmo o se degrada.' : h === 'warm' ? ' Algo caliente, en el límite alto.' : ` En su ventana de trabajo, de ${TEMP_WINDOW.lowC} a ${TEMP_WINDOW.highC}.`
  }
  if (measure === 'press') {
    const lv = idx.map((i) => pressureLevel(values[i]))
    said += lv.includes('low') ? ` Baja: la referencia en caliente es de ${PRESSURE_WINDOW.lowPsi} a ${PRESSURE_WINDOW.highPsi} psi.` : lv.includes('high') ? ` Alta: la referencia en caliente es de ${PRESSURE_WINDOW.lowPsi} a ${PRESSURE_WINDOW.highPsi} psi.` : ' En su ventana.'
  }
  return said
}
