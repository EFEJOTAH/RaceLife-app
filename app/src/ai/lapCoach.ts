// La vuelta explicada de viva voz: los fallos ya están medidos (causes); la IA los ordena y los cuenta como un instructor, curva a curva.
import type { Row } from '../analysis/causes'
import { byWeight } from '../analysis/diagnosis'
import { fmtSec } from '../lib/format'
import { chat, GroqError, isRec, lines, MSG, readJson, type GroqDeps } from './groq'

/** Un trozo de la explicación; con `n`, la curva de la que habla. */
export interface Step { n?: number; text: string }
export interface Lesson { gapMs: number; circuit: string; car: string; rows: Row[]; /** lo que hace que las dos vueltas no se puedan comparar tal cual */ unlike: string[] }

const MIN_LOSS_MS = 40
const MODELS = ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b']
const SYSTEM = [
  'Eres instructor de pilotaje de carreras. Le explicas de viva voz a tu alumno, ya fuera del coche, cómo mejorar la vuelta que acaba de dar en el simulador.',
  'Recibes los fallos YA MEDIDOS de su vuelta, curva a curva, con su causa y su arreglo. Son la verdad: no los cambies, no inventes otros y no des ningún número que no aparezca en los datos.',
  'CÓMO HABLAS: español de España, de tú, cercano y claro, sin reproches. Se va a leer en voz alta: frases cortas y habladas, sin markdown, listas, paréntesis, emojis ni siglas raras. Explica con palabras sencillas por qué ese fallo cuesta tiempo y qué tiene que hacer con los pies y con las manos, y qué va a notar cuando le salga bien.',
  'ORDEN: 1) un paso sin curva: cómo ha ido la vuelta y el hábito que más se repite, si lo hay. 2) entre una y cuatro curvas, primero la que más tiempo cuesta, un paso por curva de tres a cinco frases, y di su número. 3) si hay algo que hace bien, una frase. 4) un paso final sin curva: una sola cosa concreta en la que pensar en la próxima salida.',
  'Contesta solo con JSON: {"pasos":[{"curva":4,"texto":"…"},{"texto":"…"}]}. Pon "curva" solo cuando el paso hable de esa curva.',
].join('\n')

const up = (s: string) => s[0].toUpperCase() + s.slice(1)
const costly = (rows: Row[]) => rows.filter((r) => r.insight.lossMs >= MIN_LOSS_MS || r.straight?.fault).sort((a, b) => cost(b) - cost(a)).slice(0, 5)
const cost = (r: Row) => r.insight.lossMs + (r.straight?.fault ? r.straight.lossMs : 0)
const faultsOf = (r: Row) => [...byWeight(r).slice(0, 2), ...(r.straight?.fault ? [r.straight.fault] : [])]

export function lessonData({ gapMs, circuit, car, rows, unlike }: Lesson): string {
  const good = rows.filter((r) => r.insight.lossMs <= -MIN_LOSS_MS).sort((a, b) => a.insight.lossMs - b.insight.lossMs).slice(0, 2)
  return lines(
    `Circuito: ${circuit}. Coche: ${car}.`,
    `Vuelta entera frente a la de referencia: ${gapMs > 0 ? 'pierde' : 'gana'} ${fmtSec(gapMs)} s.`,
    unlike.length > 0 && `No es del todo comparable: ${unlike.join(', ')}.`,
    ...costly(rows).map((r) => `Curva ${r.insight.n}: pierde ${fmtSec(cost(r))} s. ${faultsOf(r).map((f) => `${up(f.type)}: ${f.said}. Por qué cuesta: ${f.why}. Arreglo: ${f.fix}.`).join(' Además, ') || 'Repartido por toda la curva, sin un fallo claro.'}`),
    good.length > 0 && `Lo que hace bien: ${good.map((r) => `en la curva ${r.insight.n} gana ${fmtSec(r.insight.lossMs)} s`).join(' y ')}.`,
  )
}

/** La misma explicación sin IA, con las frases medidas. */
export function plainLesson({ gapMs, rows }: Lesson): Step[] {
  const bad = costly(rows).filter((r) => faultsOf(r).length).slice(0, 3)
  if (!bad.length) return [{ text: gapMs > 0 ? `Pierdes ${fmtSec(gapMs)} s, repartidos por toda la vuelta y sin un fallo claro. Sigue sumando vueltas iguales.` : 'Vas igual o mejor que la referencia en todas las curvas. Repítelo.' }]
  return [
    { text: `${gapMs > 0 ? `Pierdes ${fmtSec(gapMs)} s frente a la referencia` : 'Vas más rápido que la referencia, pero aún queda tiempo'}. Vamos con lo que más cuesta.` },
    ...bad.map((r) => { const [f] = faultsOf(r); return { n: r.insight.n, text: `Curva ${r.insight.n}. Pierdes ${fmtSec(cost(r))} s: ${f.said}. Cuesta tiempo porque ${f.why}. ${up(f.fix)}.` } }),
    { text: `En la próxima salida piensa solo en la curva ${bad[0].insight.n}.` },
  ]
}

export function readLesson(content: unknown, corners: number[]): Step[] {
  const { pasos } = readJson(content)
  const steps = (Array.isArray(pasos) ? pasos : []).filter(isRec).flatMap((p): Step[] => {
    const text = typeof p.texto === 'string' ? p.texto.replace(/[*_#`]/g, '').trim() : ''
    return text ? [{ ...(corners.includes(Number(p.curva)) && { n: Number(p.curva) }), text }] : []
  })
  if (!steps.length) throw new GroqError(MSG.nothing)
  return steps.slice(0, 8)
}

/** `note`: por qué no lo cuenta la IA, si no lo cuenta. */
export async function explainLap(lesson: Lesson, key: string | undefined, deps: GroqDeps = {}): Promise<{ steps: Step[]; note?: string }> {
  if (!key) return { steps: plainLesson(lesson), note: 'Te lo cuento con lo medido. Con una clave de Groq en Ajustes te lo explica la IA.' }
  let last = MSG.nothing
  for (const model of MODELS) {
    try {
      const extra = model.startsWith('openai/') ? { reasoning_effort: 'medium', include_reasoning: false } : { reasoning_format: 'hidden' }
      return { steps: readLesson(await chat({ system: SYSTEM, user: lessonData(lesson), model, as: 'json', temperature: 0.4, extra }, key, deps), lesson.rows.map((r) => r.insight.n)) }
    } catch (e) {
      if (!(e instanceof GroqError)) throw e
      last = e.message
      if (last === MSG.badKey || last === MSG.offline) break
    }
  }
  return { steps: plainLesson(lesson), note: `${last} Te lo cuento con lo medido.` }
}
