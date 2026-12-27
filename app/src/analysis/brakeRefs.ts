// Las referencias de frenada que recomiendan las guías de cada circuito, unidas a las curvas que detecta la telemetría.
import { SRC, type SourceId } from '../ai/sources'
import { realTrackKey } from '../circuits/realTracks'
import { plain } from '../lib/text'
import { detectCorners } from './corners'
import type { LapProfile } from './profile'

/** En qué parte de la vuelta está el vértice (0 a 1), cómo se llama y dónde se frena. Sin referencia, solo sirve para encajar la vuelta. */
type Spot = [at: number, name?: string, brake?: string]
interface Track {
  key: string
  name: string
  /** metros, para no usarla en otra variante del trazado */
  length: number
  src: SourceId
  /** con qué coche está hecha la guía */
  car: string
  /** dónde puede estar la meta, si no es donde empieza la tabla */
  starts?: number[]
  spots: Spot[]
}
const GT = 'un GT3 o un GTE'

const TRACKS: Track[] = [
  { key: 'spawec', name: 'Spa', length: 7004, src: 'brakeSpa', car: GT, spots: [
    [0.055, 'La Source', 'a la altura del cartel de 100, a la izquierda'],
    [0.346, 'Les Combes', 'a la altura del cartel de 100'],
    [0.437, 'Bruxelles', 'donde empieza el piano de la izquierda'],
    [0.546, 'Pouhon', 'a mitad del piano de entrada, a la derecha, girando a la vez'],
    [0.642, 'Fagnes', 'donde empieza el piano de entrada, a la izquierda'],
    [0.707, 'Campus', 'donde empieza el piano de la izquierda'],
    [0.963, 'Chicane Bus Stop', 'justo después de la línea blanca que cruza la pista, bajo el puente de publicidad'],
  ] },
  { key: 'monzawec', name: 'Monza', length: 5793, src: 'brakeMonza', car: GT, spots: [
    [0.166, 'Variante del Rettifilo', 'justo antes del cartel de 150'],
    [0.375, 'Variante della Roggia', 'justo después del cartel de 150, junto al bloque naranja del guardarraíl'],
    [0.443, 'Primera de Lesmo', 'sobre los 50 metros, justo antes del puesto naranja de comisarios del interior'],
    [0.498, 'Segunda de Lesmo', 'en el cartel de 50'],
    [0.685, 'Variante Ascari', 'en el cuadrado naranja pintado en el guardarraíl'],
    [0.896, 'Parabólica', 'en el cartel de 100, a la izquierda'],
  ] },
  { key: 'imolawec', name: 'Imola', length: 4909, src: 'brakeImola', car: GT, spots: [
    [0.182, 'Tamburello', 'justo después del puesto de comisarios, donde está el camino de acceso'],
    [0.332, 'Variante Villeneuve', 'a medio camino entre los carteles de 100 y 50'],
    [0.389, 'Tosa', 'justo después del cartel de 50'],
    [0.522, 'Piratella', 'justo después del cartel de 50'],
    [0.62, 'Acque Minerali', 'al dejar el piano de entrada, justo antes del cartel de 50'],
    [0.732, 'Variante Alta', 'donde empieza el piano de la izquierda'],
    [0.885, 'Primera de Rivazza', 'justo antes del cartel de 100'],
    [0.914, 'Segunda de Rivazza', 'donde acaba el piano de salida de la primera'],
  ] },
  { key: 'barcelonaelms', name: 'Barcelona', length: 4657, src: 'brakeBarcelona', car: GT, spots: [
    [0.176, 'Curva 1, Elf', 'justo antes del cartel de 100'],
    [0.371, 'Curva 4, Repsol', 'justo antes de la línea blanca que cruza la escapatoria, bajo el puente'],
    [0.466, 'Curva 5, Seat', 'cuando deja de verse el final del muro de neumáticos blanco del interior'],
    [0.543, 'Curva 7', 'donde empieza el piano rojo y blanco de fuera'],
    [0.75, 'Curva 10, La Caixa', 'en el cartel de 100'],
    [0.805, 'Curva 12, Banc Sabadell', 'en cuanto el coche se pone recto al salir de la 11'],
  ] },
  { key: 'silverstoneelms', name: 'Silverstone', length: 5891, src: 'brakeSilverstone', car: GT, starts: [0, 0.46], spots: [
    [0.148, 'Village', 'en el cartel de 100'],
    [0.178, 'The Loop', 'en la mancha de césped artificial verde del interior'],
    [0.336, 'Brooklands', 'pasado el cartel de 100, sobre los 75 metros'],
    [0.373, 'Luffield', 'donde el asfalto del interior pasa a ser hierba'],
    [0.522, 'Copse', 'justo después del cartel de 100, donde la hierba es más clara'],
    [0.854, 'Stowe', 'después del cartel de 100'],
    [0.931, 'Vale', 'justo antes del cartel de 100'],
  ] },
  { key: 'bahrainwec', name: 'Baréin', length: 5412, src: 'brakeBahrain', car: GT, spots: [
    [0.132, 'Curva 1', 'justo después del cartel de 150, donde acaba la hierba y empieza el camino de acceso'],
    [0.28, 'Curva 4', 'a medio camino entre la vía de acceso y el cartel de 100'],
    [0.347, 'Curva 6', 'en el bolardo de la izquierda'],
    [0.412, 'Curva 8', 'donde empieza el piano rojo y blanco de la izquierda'],
    [0.497, 'Curva 10', 'donde empieza el piano del interior'],
    [0.642, 'Curva 11', 'a la altura del puesto de comisarios'],
    [0.757, 'Curva 13', 'unos cuatro largos de coche antes del cartel de Avis del interior'],
    [0.907, 'Curva 14', 'justo antes del cartel de 100 y de la línea blanca'],
  ] },
  { key: 'cotawec', name: 'Austin', length: 5513, src: 'brakeCota', car: GT, spots: [
    [0.118, 'Curva 1', 'en el cartel de 100: la cuesta arriba te ayuda a parar'],
    [0.312, 'Curva 7', 'en los neumáticos naranjas junto al guardarraíl de la derecha'],
    [0.34, 'Curva 8', 'donde acaba el piano rojo y blanco de la derecha'],
    [0.466, 'Curva 11', 'en el segundo cartel de Motul, a la derecha'],
    [0.686, 'Curva 12', 'en el tercer cartel de Michelin, a la derecha'],
    [0.729, 'Curva 13', 'donde la última línea blanca que cruza la pista toca el piano de fuera'],
    [0.779, 'Curva 15', 'un largo de coche antes de que la hierba de la derecha pase a grava'],
    [0.972, 'Curva 20', 'justo antes de la línea blanca que cruza la pista'],
  ] },
  { key: 'interlagoswec', name: 'Interlagos', length: 4309, src: 'brakeInterlagos', car: GT, spots: [
    [0.082, 'S de Senna', 'dos largos de coche antes de que acabe el muro verde de la derecha'],
    [0.327, 'Descida do Lago', 'justo después del puesto de comisarios de la derecha, donde un camino corta la hierba'],
    [0.469, 'Ferradura', 'al pasar el último cartel de Goodyear del interior, girando a la vez'],
    [0.54, 'Curva 8', 'justo después del cartel de DHL del interior'],
    [0.639, 'Bico de Pato', 'justo antes de que el césped artificial de fuera pase a hierba'],
    [0.757, 'Junção', 'donde acaba la hierba de la derecha'],
  ] },
  { key: 'qatarwec', name: 'Losail', length: 5419, src: 'brakeLusail', car: GT, spots: [
    [0.148, 'Curva 1', 'sobre el cartel de 100; si el agarre lo permite, entre el de 100 y el de 50'],
    [0.202, 'Curva 2', 'medio largo de coche después de llegar al piano rojo y blanco de la derecha'],
    [0.321],
    [0.408, 'Curva 6', 'en el cartel azul de Goodyear de la derecha o justo después'],
    [0.482, 'Curva 7', 'al pasar el segundo cartel de Bosch de la izquierda'],
    [0.583, 'Curva 10', 'a mitad del camino de acceso de la derecha'],
    [0.828, 'Curva 15', 'en el cartel de Michelin de la derecha o justo después'],
    [0.916, 'Curva 16', 'justo antes del último cartel de Michelin de la izquierda'],
  ] },
  { key: 'paulricardelms', name: 'Paul Ricard', length: 5842, src: 'brakeRicard', car: 'un GT3', spots: [
    [0.074, 'S de la Verrerie', 'justo antes del cartel de 100, donde acaba el piano de la derecha'],
    [0.191, 'Curva 3', 'justo después del cartel de 100, a la izquierda'],
    [0.227, 'Curva 5', 'justo después de que acabe el piano de la izquierda'],
    [0.25, 'Sainte-Baume', 'justo después del cartel de 100'],
    [0.484, 'Chicane norte', 'en el cartel de 100'],
    [0.726, 'Beausset', 'justo después de que la carretera baje'],
    [0.911, 'Curva du Pont', 'justo antes de que acabe el piano de la izquierda'],
  ] },
  { key: 'portimaowec', name: 'Portimão', length: 4684, src: 'brakePortimao', car: GT, spots: [
    [0.143, 'Curva 1', 'justo antes del cartel de 100, un largo de coche antes de la línea que cruza la pista'],
    [0.211, 'Curva 3', 'a medio camino desde la 2, cuando el coche se acerca al piano de fuera'],
    [0.367, 'Curva 5', 'en el cartel de 100, a la derecha'],
    [0.468, 'Curva 7', 'justo después de la línea blanca que cruza la pista, y poco'],
    [0.631, 'Curva 10', 'a la altura del puesto de comisarios, a la izquierda'],
    [0.735, 'Curva 13', 'cuando el camino de servicio de la izquierda está a punto de salir del parabrisas'],
    [0.784, 'Curva 14', 'donde acaba la hierba de la izquierda'],
  ] },
  { key: 'lemanswec', name: 'Le Mans', length: 13626, src: 'brakeLeMans', car: 'un GTE', spots: [
    [0.054, 'Chicane Dunlop', 'en cuanto la pista se pone recta después de la curva Dunlop'],
    [0.099, 'Eses del bosque', 'en cuanto la pista se pone recta'],
    [0.133, 'Tertre Rouge', 'donde el piano de fuera se hunde, y con suavidad'],
    [0.297, 'Primera chicane de Mulsanne', 'justo después del puesto de comisarios amarillo del guardarraíl de fuera'],
    [0.443, 'Segunda chicane de Mulsanne', 'dos largos de coche antes del cartel de 100'],
    [0.559, 'Curva de Mulsanne', 'justo antes de que empiece el piano azul y amarillo del interior'],
    [0.711, 'Indianápolis', 'donde acaba el césped artificial verde de fuera'],
    [0.736, 'Arnage', 'un largo de coche antes del cartel de Goodyear de la izquierda'],
    [0.833],
    [0.966, 'Primera chicane Ford', 'dos largos de coche antes de donde se cierra la entrada a boxes'],
    [0.977, 'Segunda chicane Ford', 'un largo de coche antes de que empiece el piano de fuera'],
  ] },
  { key: 'sebringwec', name: 'Sebring', length: 6019, src: 'brakeSebring', car: GT, spots: [
    [0.078, 'Curva 1', 'uno o dos largos de coche antes de que acabe el muro'],
    [0.158, 'Curva 3', 'entre los carteles de 300 y 200, a la derecha'],
    [0.192, 'Curva 5', 'donde acaba el piano azul y blanco de la derecha, a la salida de la 4'],
    [0.338, 'Curva 7, la horquilla', 'justo después de la primera línea blanca que cruza la pista, pasado el puente'],
    [0.473, 'Curva 10', 'en la línea blanca, justo antes del cartel de 300'],
    [0.558],
    [0.688, 'Curva 15', 'en el cartel de 300, a la izquierda'],
    [0.73, 'Curva 16, Le Mans', 'un largo de coche después de que acabe el piano de la 15'],
    [0.92, 'Curva 17, Sunset', 'en el cartel de 100, ya girando y sin frenar a fondo'],
  ] },
  { key: 'fujiwec', name: 'Fuji', length: 4563, src: 'brakeFuji', car: 'un GTE', spots: [
    [0.176, 'Curva 1', 'un largo de coche antes del cartel de 150, donde empieza el piano de fuera'],
    [0.297, 'Curva Coca-Cola', 'un largo de coche antes del cartel de 50'],
    [0.451, 'Horquilla Advan', 'justo antes del cartel de 50 de la derecha'],
    [0.632, 'Chicane Dunlop', 'al pasar bajo el puente de Goodyear'],
    [0.699, 'Curva 13', 'en la línea blanca débil que cruza la pista'],
    [0.761, 'Curva 15', 'donde acaba el piano rojo y blanco de la izquierda'],
    [0.823, 'Última curva', 'dos largos de coche después del camino de servicio'],
  ] },
  { key: 'daytona', name: 'Daytona', length: 5729, src: 'brakeDaytona', car: 'un GT3', spots: [
    [0.086], [0.185], [0.318], [0.405],
    [0.683, 'Chicane Bus Stop', 'justo después del cartel con el 2'],
  ] },
  { key: 'watkinsglen', name: 'Watkins Glen', length: 5472, src: 'brakeGlen', car: 'coches de tandas y de carreras', spots: [
    [0.066, 'Curva 1', 'en los carteles de la izquierda, antes de lo que parece: es cuesta abajo'],
    [0.352, 'Bus Stop', 'en los primeros carteles, y con el freno ya suelto en el de 200'],
    [0.522, 'Chute', 'en los bidones amarillos donde empieza el guardarraíl de la derecha'],
    [0.6, 'Toe', 'en los carteles; empieza antes del de 300 y ve retrasando'],
    [0.734, 'Heel', 'en los carteles de la izquierda; empieza antes del de 300'],
    [0.792, 'Curva 9', 'en la parte más empinada de la subida'],
    [0.875, 'Curva 10', 'si hace falta, con todo el freno hecho antes del cartel de 100'],
    [0.924, 'Curva 11', 'donde acaban los neumáticos y empieza el guardarraíl de la izquierda'],
  ] },
  { key: 'nurburgring', name: 'Nürburgring', length: 5148, src: 'brakeRing', car: 'un GT3', spots: [
    [0.128],
    [0.214, 'Curva 3', 'unos cinco metros antes de que la escapatoria verde pase a gris'],
    [0.33, 'Curva 5', 'justo antes de que el asfalto de la escapatoria vuelva a ser piano'],
    [0.36, 'Curva 6', 'donde acaba el piano de fuera'],
    [0.477, 'Horquilla Dunlop', 'entre la mancha gris del asfalto y el principio del piano de entrada'],
    [0.664, 'Curva Kumho', 'en el cartel de 100'],
    [0.703],
    [0.881, 'Chicane Veedol', 'entre los carteles de 100 y 50'],
    [0.94],
  ] },
  { key: 'brandshatch', name: 'Brands Hatch', length: 3916, src: 'brakeBrands', car: 'un GT3', spots: [
    [0.06, 'Paddock Hill', 'justo después del cartel con dos rayas'],
    [0.158, 'Druids', 'en el bloque naranja de comisarios del guardarraíl de fuera'],
    [0.322, 'Surtees', 'en el cartel con una raya'],
    [0.518],
    [0.615, 'Westfield', 'en el cartel con una raya'],
    [0.705, 'Sheene', 'en el cartel con una raya del interior, con suavidad'],
    [0.767, 'Stirlings', 'justo antes del cartel con una raya'],
  ] },
  { key: 'hungaroring', name: 'Hungaroring', length: 4381, src: 'brakeHungary', car: 'un GT3', spots: [
    [0.148],
    [0.263, 'Curva 2', 'donde empieza el piano rojo y blanco de la derecha'],
    [0.305],
    [0.415, 'Curva 4', 'donde empieza el piano rojo y blanco de la derecha'],
    [0.547], [0.673], [0.809],
    [0.87, 'Curva 13', 'al pasar bajo el puente de publicidad'],
    [0.937],
  ] },
  { key: 'zandvoort', name: 'Zandvoort', length: 4259, src: 'brakeZandvoort', car: 'un Fórmula 1 de videojuego', spots: [
    [0.086, 'Tarzan', 'pasado el cartel de 100, sobre los 80 metros'],
    [0.197],
    [0.401, 'Scheivlak', 'justo después del cartel de 50'],
    [0.476],
    [0.527, 'Curva 9', 'justo después del cartel de 50'],
    [0.589, 'Curva 10', 'en el cartel de 100'],
    [0.727], [0.819],
  ] },
  { key: 'lagunaseca', name: 'Laguna Seca', length: 3602, src: 'brakeLaguna', car: 'un monoplaza de escuela', spots: [
    [0.137, 'Horquilla Andretti', 'en el cartel con el 3, con el volante recto'],
    [0.218, 'Curva 3', 'en el cartel con el 3'],
    [0.295],
    [0.435, 'Curva 5', 'justo después del puente'],
    [0.545],
    [0.69, 'Sacacorchos', 'en cuanto enderezas el volante, justo antes del cartel con el 3'],
    [0.76],
    [0.835, 'Curva 10', 'justo después del cartel con el 3'],
    [0.915, 'Curva 11', 'en el cartel con el 3'],
  ] },
]

export interface BrakeRef { name: string; brake: string; car: string; src: SourceId }
const trackOf = (circuit: string): Track | undefined => {
  const key = realTrackKey(circuit)
  return TRACKS.find((t) => t.key === key)
}

const NEAR_M = 90, SHIFT = 0.12, NORMAL = 0.05, ENOUGH = 0.6, SURE = 0.8, SAME_LENGTH = 0.04
/**
 * La referencia de cada curva de la vuelta, por su número. La meta de cada juego no está justo en el mismo punto, así que se
 * prueba a correr la tabla un poco y se queda la posición en la que caen más curvas; si caen pocas, no se dice nada.
 */
export function brakeRefs(circuit: string, lap: LapProfile): Map<number, BrakeRef> {
  const out = new Map<number, BrakeRef>(), t = trackOf(circuit)
  if (!t || Math.abs(lap.length - t.length) > t.length * SAME_LENGTH) return out
  const corners = detectCorners(lap).map((c) => ({ n: c.n, at: (c.apex * lap.step) / lap.length }))
  const NEAR = NEAR_M / lap.length
  const gap = (a: number, b: number) => { const d = Math.abs((((a - b) % 1) + 1) % 1); return Math.min(d, 1 - d) }
  const fit = (shift: number) => t.spots.map((s) => {
    const near = corners.reduce<{ n: number; at: number } | undefined>((b, c) => (gap(c.at, s[0] - shift) <= NEAR && (!b || gap(c.at, s[0] - shift) < gap(b.at, s[0] - shift)) ? c : b), undefined)
    return near && { n: near.n, off: gap(near.at, s[0] - shift) }
  })
  let best: { score: number; shift: number; hits: ReturnType<typeof fit> } | undefined
  for (const start of t.starts ?? [0]) {
    for (let k = -60; k <= 60; k++) {
      const shift = (k / 60) * SHIFT, hits = fit(start + shift)
      const score = hits.reduce((s, h) => s + (h ? 1 - (h.off / NEAR) * 0.5 : 0), 0) - Math.abs(shift) * 4
      if (!best || score > best.score) best = { score, shift, hits }
    }
  }
  if (!best || best.hits.filter(Boolean).length < t.spots.length * (Math.abs(best.shift) > NORMAL ? SURE : ENOUGH)) return out // muy corrida (crono GPS), solo si encaja casi todo
  const { hits } = best
  hits.forEach((h, i) => {
    const [, name, brake] = t.spots[i]
    if (h && name && brake && !hits.some((o, k) => k !== i && o?.n === h.n && o.off < h.off)) out.set(h.n, { name, brake, car: t.car, src: t.src })
  })
  return out
}

export const brakeRefSaid = (r: BrakeRef): string => `${r.name}: la referencia habitual es frenar ${r.brake}. Es para ${r.car}: empieza ahí y ajústala a tu coche.`

const ASK = /^(?!.*\b(pierd|gan)\w*)(.*\b(donde|cuando|a que altura|en que (punto|sitio|metro|cartel))\b.*(?<!\b(el|del|al|con|sin) )\bfren(o|ar|as|a|amos|ada|e)\b|.*\breferencias?( \w+)? (de|para|al) (la )?fren|.*\b(punto|cartel)(es|s)? de fren)/
export const asksBraking = (question: string): boolean => ASK.test(plain(question))
const LIST = 4
/** «¿Dónde se frena en Les Combes?», «referencias de frenada de Monza». `circuit`: el de ahora; `mine`: las de tus curvas, por número. */
export function brakeAnswer(question: string, circuit = '', mine?: Map<number, BrakeRef>): { text: string; source?: (typeof SRC)[SourceId] } | undefined {
  const q = plain(question)
  if (!ASK.test(q)) return undefined
  const named = TRACKS.find((t) => q.includes(plain(t.name)) && !(t.key === 'spawec' && !/\bspa\b/.test(q))) ?? trackOf(circuit)
  const n = Number(q.match(/\b(?:curva|la) (\d{1,2})\b/)?.[1]) || undefined
  const say = (r: BrakeRef) => ({ text: brakeRefSaid(r), source: SRC[r.src] })
  if (n && mine?.get(n)) return say(mine.get(n)!)
  const words = new Set(q.split(/[^a-z0-9]+/))
  const spots = (t: Track) => t.spots.filter((s): s is [number, string, string] => !!s[1] && !!s[2])
  // por su nombre: basta una palabra que solo sea suya («combes», «ascari», «druids»)
  for (const t of named ? [named, ...TRACKS] : TRACKS) {
    const [hit] = spots(t).flatMap(([, name, brake]) => {
      const said = plain(name).split(/[^a-z0-9]+/).filter((w) => words.has(w))
      return said.some((w) => w.length > 3 && !COMMON.has(w)) ? [{ name, brake, hits: said.length }] : []
    }).sort((a, b) => b.hits - a.hits)
    if (hit) return say({ name: hit.name, brake: hit.brake, car: t.car, src: t.src })
  }
  if (!named || n) return undefined
  const list = spots(named)
  return { text: `Referencias de ${named.name}. ${list.slice(0, LIST).map(([, name, brake]) => `${name}: ${brake}`).join('. ')}.${list.length > LIST ? ' Pregúntame por otra curva y te la digo.' : ''}`, source: SRC[named.src] }
}
const COMMON = new Set(['curva', 'chicane', 'variante', 'primera', 'segunda', 'horquilla', 'ultima', 'norte', 'della', 'vale', 'mans'])
