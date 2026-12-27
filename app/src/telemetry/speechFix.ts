// Entre lo que dices y lo que el ingeniero entiende: arregla los fallos típicos del dictado, acerca palabras mal oídas al vocabulario
// de carreras y, si la frase no encaja con nada, busca la pregunta conocida que más se le parece. Todo en local, y se acuerda de lo que acierta.
import { plain } from '../lib/text'
import { putRecord, readRecord } from '../lib/store'

const UNITS: Record<string, number> = { cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiuno: 21, veintiun: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29 }
const TENS: Record<string, number> = { treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100 }
const NUM = new RegExp(`\\b(?:(${Object.keys(TENS).join('|')})(?: y (un|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve))?|(${Object.keys(UNITS).join('|')}))\\b`, 'g')

/** «veinte vueltas» → «20 vueltas». Con una sola palabra suelta como «un» se deja en paz si no va con otra cosa. */
export function numbersToDigits(text: string): string {
  return plain(text).replace(NUM, (_m, ten: string | undefined, unit: string | undefined, small: string | undefined) => ten ? String(TENS[ten] + (unit ? UNITS[unit] : 0)) : /^un[oa]?$/.test(small as string) ? (small as string) : String(UNITS[small as string]))
}

/** Fallos conocidos del dictado, ya sin tildes. */
const FIXES: [RegExp, string][] = [
  [/\borquilla/g, 'horquilla'],
  [/\bde lanteras?\b/g, 'delanteras'],
  [/\bde traseras?\b/g, 'traseras'],
  [/\b(?:numaticos?|neumaticos?s)\b/g, 'neumaticos'],
  [/\b(?:tromp[ao]s?|trampo|trompe|trompeado|trompear)\b/g, (m: string) => (m.startsWith('tromp') && /s$/.test(m) ? 'trompos' : 'trompo')] as unknown as [RegExp, string],
  [/\b(?:gasolin[ao]|gasolinera)\b/g, 'gasolina'],
  [/\bporque (?=(?:me|he|hice|hago|trompe|bloquee|choque|derrape|se|el|la|mi|no|sali|fui|voy|pierdo|estoy)\b)/g, 'por que '],
  [/\bpor que que\b/g, 'por que'],
  // con el motor de fondo, el reconocimiento las escribe así
  [/\bpara ahora (?:os|o) espero\b/g, 'paro ahora o espero'],
  [/\b(gasolina|combustible|litros|energia) (?:ha )?hecho\b/g, '$1 echo'],
  [/\bponme al(?:ia| dia| lia)\b/g, 'ponme al dia'],
  [/\b(?:y |e |he )?bien chado\b/g, 'he pinchado'],
  [/\bkm\b|\bkilometros por hora\b/g, 'kmh'],
]

/** Palabras del vocabulario de carreras: sirven para acercar a ellas lo que se haya oído casi igual. */
const VOCAB = 'gasolina combustible neumaticos neumatico ruedas delanteras traseras delanteros traseros izquierdo izquierda derecho derecha desgaste temperatura presion frenos frenada frenar horquilla chicane trompo trompos bloqueo bloqueos derrape salido salgo vueltas vuelta curva curvas sector sectores rivales delante detras compuesto clima asfalto daños reparto velocidad marcha revoluciones tiempo mejorar errores salida entrada vertice trazada subviraje sobreviraje referencia posicion bandera sancion limites lloviendo trafico estrategia'.split(' ')
/** Bien oídas aunque se parezcan a otra de arriba: ni se cambian ni atraen a nadie. */
const KEEP = new Set('cuanto cuanta cuantos cuantas cuando quedan carrera primero primera primeros segundo segundos tercero cuarto quinto sexto ultimo ultima ultimos ultimas puesto puestos posiciones parada paradas parado entrado entrar entramos ventaja ventana lluvia llueve energia general coches distancia recorto alcanzo adelantar acabar aguantan cambiar dorsal ferrari porsche toyota mejora mejore mejores tiempos marchas rueda rival salida sales salgas pierdo pierde diferencia diferencias banderas frenado frenos conduce conducir'.split(' '))

export function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = row
  }
  return prev[b.length]
}

function nearVocab(word: string): string {
  if (word.length < 6 || VOCAB.includes(word) || KEEP.has(word)) return word
  const max = word.length >= 9 ? 2 : 1
  let best = word, bestD = max + 1
  for (const v of VOCAB) {
    const d = distance(word, v, max)
    if (d < bestD) [best, bestD] = [v, d]
  }
  return best
}

/** Lo dicho, arreglado: números en cifras, fallos conocidos corregidos y palabras casi iguales al vocabulario cambiadas por él. */
export function fixSpeech(text: string): string {
  let t = numbersToDigits(text).replace(/[¿?¡!.,;:]/g, ' ')
  for (const [re, to] of FIXES) t = t.replace(re, to as string)
  return t.split(/\s+/).filter(Boolean).map(nearVocab).join(' ')
}

/** Con silencio o con ruido de motor, Whisper escribe frases de los vídeos con los que aprendió: eso no lo has dicho tú. */
export const isGhost = (text: string): boolean => !/[a-z0-9]{2}/.test(plain(text)) || /subtitul|amara\.org|gracias por ver|suscrib|^\W*(musica|aplausos|risas|motor)\W*$/.test(plain(text))

/** Las preguntas que el ingeniero sabe contestar, tal cual: contra ellas se compara lo que no encaja. */
export const QUESTIONS = [
  'que compuesto llevo', 'cuanta gasolina me queda', 'para cuantas vueltas me llega la gasolina', 'cuanta gasolina necesito para 20 vueltas', 'cuanto consumo por vuelta',
  'como esta el desgaste de las ruedas', 'que temperatura tienen las ruedas', 'que presion tienen las ruedas', 'que temperatura tienen los frenos', 'como esta el clima', 'que temperatura hace en la pista',
  'a cuanto esta el de delante', 'a cuanto esta el de detras', 'quien tengo al lado', 'que hago mal', 'donde pierdo tiempo', 'que debo mejorar', 'como puedo mejorar',
  'cual fue mi ultima vuelta', 'cual es mi mejor vuelta', 'cuantas vueltas llevo', 'como voy respecto a la referencia', 'cuales son mis sectores',
  'cuantos trompos llevo', 'cuantos bloqueos llevo', 'cuantas veces me he salido', 'por que trompe', 'por que bloquee', 'por que me he salido', 'donde me salgo mas', 'tengo que frenar antes',
  'tengo danos', 'cual es el reparto de frenada', 'a que velocidad voy', 'que marcha llevo', 'como voy en la curva 1', 'como esta la curva 5',
]

const STOP = new Set(['de', 'la', 'el', 'los', 'las', 'en', 'me', 'mi', 'un', 'una', 'que', 'por', 'es', 'a', 'y', 'lo', 'se', 'te'])
const words = (s: string) => fixSpeech(s).split(' ').filter((w) => w && !STOP.has(w))

/** La pregunta conocida que más se parece a lo que se ha oído, si se parece lo bastante. */
export function closestQuestion(heard: string, min = 0.5): string | undefined {
  const h = words(heard)
  if (h.length < 2) return undefined
  let best: string | undefined, bestScore = 0
  for (const q of QUESTIONS) {
    const w = words(q)
    const hit = w.filter((x) => h.some((y) => y === x || (x.length >= 5 && y.length >= 5 && distance(x, y, 1) <= 1))).length
    const score = hit / Math.max(w.length, h.length)
    if (score > bestScore) [best, bestScore] = [q, score]
  }
  return bestScore >= min ? best : undefined
}

const KEY = 'racelife.engineer.heard'
const MAX = 300
/** Lo que ya se ha resuelto antes: esa forma de decirlo ya la entiende. */
export const recall = (heard: string): string | undefined => readRecord<string>(KEY)[fixSpeech(heard)]
export const remember = (heard: string, question: string): void => putRecord(KEY, fixSpeech(heard), question, MAX)
