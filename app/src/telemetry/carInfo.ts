// Lo que el coche está diciendo ahora mismo (ruedas, frenos, combustible…), en frases para que la radio pueda contestar.
import { wheelAnswer } from './wheelAnswer'

/** Ruedas siempre en orden: delantera izquierda, delantera derecha, trasera izquierda, trasera derecha. */
export interface CarData {
  game?: string
  car?: string | null
  track?: string | null
  /** compuesto de neumático que da el juego, p. ej. «Slick (S)» */
  compound?: string | null
  fuel: number
  rpm: number
  press: number[]
  wear: number[]
  core: number[]
  brakes: number[]
  inner: number[]
  middle: number[]
  outer: number[]
  damage: number[]
  air: number
  road: number
  bias: number
}

const fits = (v: number[] | undefined, min: number, max: number): v is number[] => v?.length === 4 && v.every((n) => Number.isFinite(n) && n >= min && n <= max)
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** «¿Qué temperatura tienen las ruedas?» y parecidas se contestan con el dato tal cual, al momento y sin pasar por la IA. */
export function quickAnswer(question: string, c: CarData | undefined): string | undefined {
  const q = plain(question)
  const wheel = c && wheelAnswer(question, c)
  if (wheel) return wheel
  // si pide consejo o explicación, contesta la IA
  if (!c || /se me|tengo|pongo|meto|necesit|para |hace falta|gast|consum|mucho|poco|por que|porque|como (bajo|subo|mejoro|arreglo|consigo)|que (hago|toco|le toco|cambio)|deberia|ideal|correct|bien|mal\b|normal|curva|vuelta/.test(q)) return undefined
  if (q.split(/\s+/).length > 12) return undefined
  const say = (v: number[], digits: number, unit: string) => {
    const n = v.map((x) => x.toFixed(digits).replace('.', ','))
    return `Delante, ${n[0]} la izquierda y ${n[1]} la derecha. Detrás, ${n[2]} la izquierda y ${n[3]} la derecha${unit}.`
  }
  if (/presion/.test(q)) return fits(c.press, 5, 80) ? say(c.press, 1, ', en psi') : undefined
  if (/temperatura|grados|calor|calient|fri[oa]/.test(q)) {
    if (/freno|disco/.test(q)) return fits(c.brakes, 5, 1500) ? say(c.brakes, 0, ', en grados') : undefined
    if (/asfalto|pista/.test(q)) return c.road > 0 ? `El asfalto está a ${Math.round(c.road)} grados.` : undefined
    if (/aire|ambiente|fuera/.test(q)) return c.air > 0 ? `El aire está a ${Math.round(c.air)} grados.` : undefined
    if (/rueda|neumatic|goma/.test(q)) return fits(c.core, 5, 250) ? say(c.core, 0, ', en grados') : undefined
  }
  if (/(cuant[ao]|que) (gasolina|combustible)|litros/.test(q)) return c.fuel > 0.05 && c.fuel < 500 ? `Llevas ${c.fuel.toFixed(1).replace('.', ',')} litros.` : undefined
  return undefined
}

const avg = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length

/** Lo que dicen las ruedas, ya cruzado: banda dentro-fuera, centro frente a bordes, delante-detrás e izquierda-derecha. */
export function readTyres(c: CarData): string | undefined {
  const out: string[] = []
  if (fits(c.inner, 5, 300) && fits(c.middle, 5, 300) && fits(c.outer, 5, 300)) {
    const worn = WHEELS.flatMap((w, i) => {
      const edges = (c.inner[i] + c.outer[i]) / 2, centre = c.middle[i] - edges, camber = c.inner[i] - c.outer[i]
      const say: string[] = []
      if (centre >= 4) say.push(`centro ${Math.round(centre)} grados más caliente que los bordes: sobra presión`)
      else if (centre <= -4) say.push(`centro ${Math.round(-centre)} grados más frío que los bordes: falta presión`)
      if (camber > 12) say.push(`dentro ${Math.round(camber)} grados más que fuera: mucha caída negativa`)
      else if (camber < 2) say.push(`dentro solo ${Math.round(camber)} grados más que fuera: poca caída negativa`)
      return say.length ? [`${w}: ${say.join(' y ')}`] : []
    })
    out.push(worn.length ? worn.join('; ') : 'bandas equilibradas: presión y caída correctas')
  }
  if (fits(c.core, 5, 250)) {
    const front = avg(c.core.slice(0, 2)), rear = avg(c.core.slice(2)), left = (c.core[0] + c.core[2]) / 2, right = (c.core[1] + c.core[3]) / 2
    if (Math.abs(front - rear) >= 8) out.push(`el eje ${front > rear ? 'delantero' : 'trasero'} va ${Math.round(Math.abs(front - rear))} grados más caliente`)
    if (Math.abs(left - right) >= 8) out.push(`el lado ${left > right ? 'izquierdo' : 'derecho'} va ${Math.round(Math.abs(left - right))} grados más caliente`)
  }
  return out.length ? `Lectura de las ruedas: ${out.join('. ')}.` : undefined
}

const WHEELS = ['delantera izquierda', 'delantera derecha', 'trasera izquierda', 'trasera derecha']

/** Solo cuenta lo que tiene sentido: un juego que no rellena un dato lo deja a cero o con basura, y eso no se le dice al piloto. */
const ZONES = ['delante', 'detrás', 'lado izquierdo', 'lado derecho', 'centro']

/** Escala de daño de AiMotor (CarDamageReadouts.LevelOf) sobre 0–100 por zona: por debajo de 3 no cuenta; de peor a menos mala. */
export function damageReport(damage: number[]): string {
  const hurt = damage
    .map((v, i) => ({ zone: ZONES[i], grade: Math.min(1, Math.max(0, v / 100)) }))
    .filter((p) => p.grade >= 0.03)
    .sort((a, b) => b.grade - a.grade)
    .map((p) => `${p.zone} ${p.grade < 0.15 ? 'leve' : p.grade < 0.4 ? 'moderado' : p.grade < 0.7 ? 'importante' : 'severo'} (${Math.round(p.grade * 100)} %)`)
  return hurt.length ? `Daños en la carrocería: ${hurt.join(', ')}.` : 'Sin daños en la carrocería.'
}

export function describeCar(c: CarData, fuelLaps?: number): string {
  const lines: string[] = []
  const who = [c.game && `Juego: ${c.game}.`, c.car && `Coche: ${c.car}.`, c.track && `Circuito o tramo: ${c.track}.`].filter(Boolean).join(' ')
  const wheels = (label: string, v: number[] | undefined, unit: string, min: number, max: number, digits = 0) => {
    if (!fits(v, min, max)) return
    lines.push(`${label}: ${v.map((n, i) => `${WHEELS[i]} ${n.toFixed(digits)} ${unit}`).join(', ')}.`)
  }
  wheels('Temperatura de las ruedas (núcleo)', c.core, 'grados', 5, 250)
  wheels('Temperatura de la banda por dentro', c.inner, 'grados', 5, 300)
  wheels('Temperatura de la banda por el centro', c.middle, 'grados', 5, 300)
  wheels('Temperatura de la banda por fuera', c.outer, 'grados', 5, 300)
  wheels('Presión de las ruedas', c.press, 'psi', 5, 80, 1)
  wheels('Temperatura de los frenos', c.brakes, 'grados', 5, 1500)
  const read = readTyres(c)
  if (read) lines.push(read)
  if (c.compound) lines.push(`Compuesto de neumático: ${c.compound}.`)
  wheels('Estado de la goma según el juego (100 es nueva)', c.wear, '', 1, 100)
  if (c.fuel > 0.05 && c.fuel < 500) lines.push(`Combustible: ${c.fuel.toFixed(1)} litros${fuelLaps !== undefined ? `, para unas ${Math.floor(fuelLaps)} vueltas` : ''}.`)
  if (c.rpm > 0 && c.rpm < 25_000) lines.push(`Motor a ${Math.round(c.rpm)} revoluciones.`)
  if (c.air > -40 && c.air < 70 && c.air !== 0) lines.push(`Aire a ${Math.round(c.air)} grados.`)
  if (c.road > -40 && c.road < 90 && c.road !== 0) lines.push(`Asfalto a ${Math.round(c.road)} grados.`)
  if (c.bias > 0.2 && c.bias < 0.9) lines.push(`Reparto de frenada: ${Math.round(c.bias * 100)} % delante.`)
  if (c.damage?.length === 5 && c.damage.every((n) => Number.isFinite(n) && n >= 0 && n < 1000) && lines.length) {
    lines.push(damageReport(c.damage))
  }
  const data = lines.length ? `Datos del coche ahora mismo:\n${lines.join('\n')}` : 'El juego no está mandando datos del coche ahora mismo (puede que esté en un menú).'
  return who ? `${who}\n${data}` : data
}
