// El ingeniero sin IA: cada pregunta se contesta con un cálculo de la telemetría, con un dato que manda el juego o con el conocimiento guardado.
import { fmtLapTime } from '../domain/lapTime'
import type { FuelSnapshot } from '../analysis/fuel'
import { damageReport, readTyres, type CarData } from './carInfo'
import { words, type Wheel } from './engineerWords'
import { heatOf, tyreWindowFor, type TyreWindow } from './tyreWindow'
import { wheelAnswer } from './wheelAnswer'
import { myClass } from './live'

export interface Facts {
  /** vueltas de la sesión que cuentan, de la más antigua a la última (ms) */
  laps: number[]
  ref?: number
  deltaMs?: number
  /** texto de los rivales ya calculado */
  rivals: string
  /** lo que más cuesta, ya dicho en frases, o undefined si no hay vuelta con la que comparar */
  mistakes?: string
  /** lo que manda el juego del coche ahora mismo, o undefined si no llega */
  car?: CarData
  fuelLaps?: number
  /** vueltas completas de la sesión, para decir en qué vuelta entrar a boxes */
  lapsDone?: number
  /** consumo medido y plan hasta meta para N vueltas (sin N, solo lo medido) */
  fuelPlan?: (laps?: number) => FuelSnapshot
  /** velocidad y marcha de la última muestra */
  now?: { kmh: number; gear?: number }
  sectors?: (number | null)[]
  /** incidentes detectados con la física del coche, con su causa ya escrita */
  incidents?: { kind: 'lock' | 'spin' | 'slide' | 'crash' | 'off'; lap: number; text: string }[]
  /** dónde se te va más el coche, aprendido de tus sesiones en este circuito y coche */
  spots?: string
  /** una curva de la última vuelta frente a la mejor */
  corner?: (n: number) => string | undefined
  /** coches al lado ahora mismo según el spotter */
  spotter?: { active: boolean; left: number; right: number; aheadM?: number; behindM?: number }
  /** respuesta del conocimiento guardado a una pregunta general */
  knowledge?: (q: string) => string | undefined
}

export const HELP =
  'Eso no lo tengo en los datos del juego. Pregúntame por: tus tiempos de vuelta, qué haces mal, cada curva, los rivales de delante y detrás, el compuesto, la gasolina, el desgaste, las temperaturas y presiones, el clima, los daños, tus trompos y bloqueos, o cómo va la velocidad.'

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const secs = (ms: number) => (Math.abs(ms) / 1000).toFixed(1).replace('.', ',')
const WHEELS = ['delantera izquierda', 'delantera derecha', 'trasera izquierda', 'trasera derecha']
const WHEEL_CODES: Wheel[] = ['FL', 'FR', 'RL', 'RR']

/** Fría, en su ventana de trabajo o sobrecalentada, con el consejo de AiMotor para calentarlas. Portado de PremiumTyres.HeatOf. */
function tyreHeatVerdict(core: number[], limits: TyreWindow): string {
  const worst = core.indexOf(Math.min(...core))
  const heat = heatOf(core[worst], limits)
  if (heat === 'cold') return `${words.tyresColdAlert(WHEEL_CODES[worst], Math.round(limits.lowC - core[worst]), false)} Empuja en la vuelta de salida para calentarlos.`
  if (heat === 'hot') return 'Neumáticos sobrecalentados: baja el ritmo o entra a boxes antes de que se degraden.'
  return 'Neumáticos en su temperatura de trabajo.'
}
const KIND: Record<string, 'lock' | 'spin' | 'slide' | 'crash' | 'off'> = { trompo: 'spin', trompe: 'spin', bloque: 'lock', choq: 'crash', choc: 'crash', derrap: 'slide', sali: 'off', salgo: 'off', 'salir': 'off' }
const NAME = { lock: 'bloqueos de ruedas', spin: 'trompos', slide: 'derrapadas', crash: 'choques', off: 'salidas de pista' }
const NO_CAR = 'No me llegan datos del coche: el juego está en un menú o cerrado.'
const fits = (v: number[] | undefined, min: number, max: number): v is number[] => v?.length === 4 && v.every((n) => Number.isFinite(n) && n >= min && n <= max)

/** Contesta con los datos que hay. Las preguntas se reconocen por palabras clave, no por la frase exacta: el dictado de voz se come a veces la primera palabra. */
export function localAnswer(question: string, f: Facts): string | undefined {
  const q = plain(question)
  const has = (re: RegExp) => re.test(q)
  const c = f.car

  const wheel = wheelAnswer(question, c)
  if (wheel) return wheel
  // charla de radio de verdad: comprobar la radio, acusar recibo y avisar de que se entra a boxes
  if (has(/radio check|prueba de radio|me (copias|escuchas|oyes|recibes)|se me (oye|escucha)|(copias|me oyes)\b/) && q.split(' ').length <= 6) return 'Te copio, alto y claro.'
  if (has(/^(gracias|entendido|recibido|copiado|copiao|vale|de acuerdo|perfecto|ok|okey)\b/) && q.split(' ').length <= 3) return 'Recibido.'
  if (has(/\b(box|boxes|boxs)\b.*\b(ahora|esta vuelta|ya|entro)\b|\b(entro|voy a entrar|meto el coche|paro) (a |en |en los )?(boxes|pit|ya)/)) {
    const fuel = c && c.fuel > 0.05 && c.fuel < 500 ? ` Llevas ${c.fuel.toFixed(1).replace('.', ',')} litros.` : ''
    const heat = fits(c?.core, 5, 250) ? ` Neumáticos entre ${Math.round(Math.min(...c.core))} y ${Math.round(Math.max(...c.core))} grados.` : ''
    return `Recibido, entras a boxes.${fuel}${heat}`
  }
  if (has(/rival|hueco|\bgap\b|alcanz|se (me )?(acerca|aleja)|cuanto (me )?(saca|lleva)|(el|los|al|coche|coches|piloto|pilotos) (de )?(delante|detras|atras)|(quien|quienes) (va|esta|tengo|hay) (delante|detras)/)) return f.rivals
  if (has(/(hago|estoy haciendo|he hecho|hice) mal|mis errores|fallo|fallando|(donde|que|en que|cuanto) (estoy )?(pierdo|perdiendo)|(debo|tengo que|puedo|puedes decirme que) mejorar|que mejoro/) && f.mistakes) return f.mistakes
  if (has(/(alguien|coche|coches|piloto|nadie).*(al lado|a mi lado|izquierda|derecha|en paralelo)|(al lado|a mi lado)|libre (a la )?(izquierda|derecha)/)) {
    const s = f.spotter
    if (!s?.active) return 'El spotter solo mira cuando vas rodando a más de 36 kilómetros por hora.'
    const lado = s.left && s.right ? 'Tienes coches a los dos lados.' : s.left ? (s.left > 1 ? 'Tienes dos coches a la izquierda.' : 'Hay un coche a tu izquierda.') : s.right ? (s.right > 1 ? 'Tienes dos coches a la derecha.' : 'Hay un coche a tu derecha.') : 'Todo libre a tu lado.'
    return `${lado}${s.aheadM !== undefined ? ` El de delante está a ${s.aheadM} metros.` : ''}${s.behindM !== undefined ? ` El de detrás, a ${s.behindM} metros.` : ''}`
  }
  const n = /curva (?:numero )?(\d{1,2})\b/.exec(q)
  if (n) return f.corner?.(Number(n[1])) ?? `No tengo datos de la curva ${n[1]}: hace falta una vuelta guardada y otra mejor con la que compararla.`
  if (has(/cuantas vueltas (llevo|he)|cuantas llevo/)) return f.laps.length ? `Llevas ${f.laps.length} ${f.laps.length === 1 ? 'vuelta' : 'vueltas'} en esta sesión.` : 'Todavía no has completado ninguna vuelta.'
  if (has(/(ultima|anterior) vuelta|ultimo tiempo|cuanto (he )?hecho/)) {
    const last = f.laps[f.laps.length - 1]
    if (!last) return 'Todavía no hay ninguna vuelta en esta sesión.'
    const best = Math.min(...f.laps)
    return `${words.lastLap(last / 1000)} ${last === best ? words.bestLapJustSet() : words.deltaToBest((last - best) / 1000)}`
  }
  if (has(/mejor vuelta|mejor tiempo|record|mi mejor/)) {
    if (!f.laps.length && !f.ref) return 'Todavía no hay ninguna vuelta guardada.'
    return words.bestLap((f.laps.length ? Math.min(...f.laps) : f.ref!) / 1000)
  }
  if (has(/como voy|cuanto (pierdo|gano|llevo)|delta|respecto a la referencia/) && f.deltaMs !== undefined)
    return `Vas a ${secs(f.deltaMs)} segundos ${f.deltaMs > 0 ? 'por encima de' : 'por debajo de'} la referencia${f.deltaMs > 0 ? ': estás perdiendo' : ': estás ganando'}.`
  if (has(/sector/)) {
    const s = (f.sectors ?? []).map((v, i) => (v ? `sector ${i + 1}, ${fmtLapTime(v)}` : '')).filter(Boolean)
    return s.length ? `Tu última vuelta: ${s.join('; ')}.` : 'Todavía no tengo los sectores de tu última vuelta.'
  }
  if (has(/compuesto|que (goma|neumatico|rueda)s? (llevo|tengo|monto|uso)|(llevo|tengo|monto) (slick|lluvia|mojado|blando|duro|medio)/))
    return c?.compound ? `Llevas ${c.compound}.` : c ? 'El juego no me dice qué compuesto llevas.' : NO_CAR
  if (f.fuelPlan && has(/(gasolina|combustible|litros).*(consum|necesit|hace falta|echar|echo|meter|repostar|ahorr)|(consum|necesit|echar|echo|repostar|ahorr).*(gasolina|combustible|litros)|\bconsumo\b|cuantas paradas|ahorrar/)) {
    const n = Number(/(\d+)\s*vueltas/.exec(plain(q))?.[1]) || undefined
    const s = f.fuelPlan(n)
    const l = (v: number) => v.toFixed(1).replace('.', ',')
    if (s.perLap === undefined) return s.noBurn ? 'No detecto consumo de combustible: el juego no lo está bajando.' : 'Aún no he medido tu consumo: hacen falta dos vueltas seguidas sin repostar.'
    const base = `Consumes ${l(s.perLap)} litros por vuelta de media, entre ${l(s.min ?? s.perLap)} y ${l(s.max ?? s.perLap)}.`
    if (!n || s.toFinish === undefined) return `${base} Dime para cuántas vueltas y te digo cuánto necesitas.`
    const falta = s.toAdd ?? 0
    const plan = falta > 0 ? `Para ${n} vueltas necesitas ${l(s.toFinish)} litros contando una de margen: te faltan ${l(falta)}.` : `Para ${n} vueltas necesitas ${l(s.toFinish)} litros contando una de margen: te llega con lo que llevas.`
    const ahorro = s.saveDelta !== undefined && s.saveDelta > 0.005 && s.saveTarget !== undefined ? ` Sin repostar tendrías que bajar a ${l(s.saveTarget)} litros por vuelta, un ${Math.round(s.saveDelta * 100)} % menos.` : ''
    return `${base} ${plan}${ahorro}`
  }
  if (has(/(cuantas|para cuantas) vueltas.*(gasolina|combustible|llego|llega|queda)|autonomia|(gasolina|combustible).*(vueltas|llega|alcanza)|(cuando|que vuelta|en que vuelta).*(parada|parar|repost|entrar|entro|boxes|pit)|(parada|boxes|pit).*(cuando|que vuelta)/)) {
    if (!c || !(c.fuel > 0.05 && c.fuel < 500)) return 'No me llega el combustible del juego ahora mismo.'
    const litres = c.fuel.toFixed(1).replace('.', ',')
    if (f.fuelLaps !== undefined && f.lapsDone !== undefined) {
      const left = Math.floor(f.fuelLaps)
      return `Te quedan ${litres} litros, para unas ${left} vueltas con tu consumo. Llevas ${f.lapsDone} vueltas hechas: como tarde, entra a boxes al acabar la vuelta ${f.lapsDone + left}.`
    }
    return f.fuelLaps !== undefined ? `Te quedan ${litres} litros, para unas ${Math.floor(f.fuelLaps)} vueltas con tu consumo.` : `Te quedan ${litres} litros. Aún no he medido tu consumo por vuelta: hacen falta una o dos vueltas completas.`
  }
  if (has(/gasolina|combustible|litros/)) return c && c.fuel > 0.05 && c.fuel < 500 ? `Llevas ${c.fuel.toFixed(1).replace('.', ',')} litros.` : c ? 'No me llega el combustible del juego ahora mismo.' : NO_CAR
  if (has(/desgaste|gastad|estado de (las )?(ruedas|gomas|neumaticos)|vida de (las )?(ruedas|gomas|neumaticos)|cuanta goma/)) {
    if (!fits(c?.wear, 1, 100)) return c ? 'El juego no me da el desgaste de las ruedas ahora mismo.' : NO_CAR
    const w = c.wear
    const worst = w.indexOf(Math.min(...w))
    return `Estado de la goma, 100 es nueva: ${w.map((v, i) => `${WHEELS[i]} ${Math.round(v)}`).join(', ')}. ${words.tyreMostWorn(['FL', 'FR', 'RL', 'RR'][worst] as Wheel, Math.round(w[worst]))}`
  }
  if (has(/presion/)) {
    if (!fits(c?.press, 5, 80)) return c ? 'El juego no me da las presiones ahora mismo.' : NO_CAR
    return words.tyrePressures({ FL: c.press[0], FR: c.press[1], RL: c.press[2], RR: c.press[3] }, 'psi')
  }
  // «¿puedo apretar ya?»: ¿están los neumáticos en su ventana para ir al límite?
  if (has(/\b(puedo|podria|ya puedo)\b.*\b(tirar|apretar|atacar|empujar|forzar|ir mas rapido|ir al limite|ir a tope)\b|\b(tirar|apretar|atacar|empujar)\b.*\bya\b|ventana (optima|de trabajo)/)) {
    if (!c) return NO_CAR
    if (!fits(c.core, 5, 250)) return 'El juego no me da la temperatura de los neumáticos ahora mismo, no puedo decirte si están listos.'
    const lo = Math.min(...c.core), hi = Math.max(...c.core)
    const limits = tyreWindowFor(c.game, `${myClass()} ${c.car ?? ''}`)
    const all4 = `Delante izquierda ${Math.round(c.core[0])}, delante derecha ${Math.round(c.core[1])}, detrás izquierda ${Math.round(c.core[2])}, detrás derecha ${Math.round(c.core[3])} grados`
    if (lo < limits.lowC) return `No, no puedes tirar todavía: las ruedas están demasiado frías, caliéntalas un poco más. ${all4}; necesitan al menos ${limits.lowC}.`
    if (hi > limits.highC) return `No, no aprietes más: las ruedas están demasiado calientes, se degradan. ${all4}; su ventana llega a ${limits.highC}.`
    return `Sí, puedes tirar: las cuatro ruedas están en su ventana. ${all4}.`
  }
  if (has(/freno|disco/) && has(/temperatura|grados|calor|calient/))
    return fits(c?.brakes, 5, 1500) ? words.brakeTemperatures({ FL: c.brakes[0], FR: c.brakes[1], RL: c.brakes[2], RR: c.brakes[3] }) : c ? 'El juego no me da la temperatura de los frenos ahora mismo.' : NO_CAR
  // «¿están calientes las ruedas?»: «sí.» o «no.» y lo que le falta a cada eje; los grados de cada rueda solo si los pides
  if (has(/(ruedas|neumaticos|gomas)/) && has(/calient|fri[oa]s?\b|temperatura de trabajo/) && !has(/temperatura|grados|cuant|numero|banda|equilibrio/)) {
    if (!c) return NO_CAR
    if (!fits(c.core, 5, 250)) return 'El juego no me da la temperatura de los neumáticos ahora mismo.'
    // sí o no y, si no, lo que le falta a cada eje (por su rueda más fría) para entrar en la ventana de trabajo
    const limits = tyreWindowFor(c.game, `${myClass()} ${c.car ?? ''}`)
    if (Math.min(...c.core) >= limits.lowC) return 'Sí.'
    const missing = (a: number, b: number) => Math.max(0, Math.round(limits.lowC - Math.min(a, b)))
    const axle = (name: string, n: number) => (n > 0 ? `${name}: le faltan ${n} grados` : `${name}: ya está`)
    return `No. ${axle('Eje delantero', missing(c.core[0], c.core[1]))}. ${axle('Eje trasero', missing(c.core[2], c.core[3]))}. La temperatura óptima empieza en ${limits.lowC}.`
  }
  if (has(/(ruedas|neumaticos|gomas)/) && has(/temperatura|grados|calor|calient|fri[oa]|estan|tienen|equilibrio|banda/)) {
    if (!c) return NO_CAR
    const read = readTyres(c)
    const core = fits(c.core, 5, 250) ? `Temperatura del núcleo: delante ${c.core[0].toFixed(0)} y ${c.core[1].toFixed(0)}, detrás ${c.core[2].toFixed(0)} y ${c.core[3].toFixed(0)} grados.` : ''
    const verdict = fits(c.core, 5, 250) ? tyreHeatVerdict(c.core, tyreWindowFor(c.game, `${myClass()} ${c.car ?? ""}`)) : ''
    return [verdict, core, read].filter(Boolean).join(' ') || 'El juego no me da la temperatura de las ruedas ahora mismo.'
  }
  if (has(/clima|llueve|lluvia|mojad|calor|temperatura (del )?(aire|ambiente|asfalto|pista)|(aire|asfalto|pista|ambiente)/) && has(/clima|llueve|lluvia|mojad|temperatura|grados|calor|hace|esta/)) {
    if (!c) return NO_CAR
    const airOk = c.air > -40 && c.air < 70 && c.air !== 0, roadOk = c.road > -40 && c.road < 90 && c.road !== 0
    if (!airOk && !roadOk) return 'El juego no me da el clima ahora mismo.'
    const temp = roadOk ? words.trackTemperature(Math.round(c.road), 'steady', airOk ? Math.round(c.air) : undefined) : `El aire está a ${Math.round(c.air)} grados.`
    const hot = c.road >= 45 ? ' Con ese asfalto, vigila el sobrecalentamiento de las ruedas.' : c.road > 0 && c.road <= 15 ? ' Con ese asfalto frío, las ruedas tardan en coger temperatura.' : ''
    return `${temp}${hot} El juego no me da previsión ni si está lloviendo.`
  }
  if (has(/dano|roto|chocad|carroceria|golpe/) && !has(/cuantos|cuantas|trompo|bloque|choques/)) {
    if (c?.damage?.length !== 5) return c ? 'El juego no me da los daños ahora mismo.' : NO_CAR
    return damageReport(c.damage)
  }
  if (has(/reparto|balance de (frenos|frenada)|bias/)) return c && c.bias > 0.2 && c.bias < 0.9 ? `El reparto de frenada está en un ${Math.round(c.bias * 100)} % delante.` : c ? 'El juego no me da el reparto de frenada.' : NO_CAR
  if (has(/velocidad|a cuanto voy|que marcha|marcha llevo|revoluciones|rpm|vueltas el motor/)) {
    if (!f.now) return NO_CAR
    return `Vas a ${Math.round(f.now.kmh)} kilómetros por hora${f.now.gear !== undefined ? `, en ${f.now.gear <= 0 ? 'punto muerto' : `${f.now.gear}ª`}` : ''}${c && c.rpm > 0 && c.rpm < 25000 ? `, a ${Math.round(c.rpm)} revoluciones` : ''}.`
  }
  if (has(/donde me (salgo|sale|fui|voy|se me va)|en que curvas? (me salgo|trompo|me paso|se me va|fallo)|(mis )?(puntos|curvas) (flojos|debiles|malos)/)) return f.spots ?? 'Todavía no he visto que te salgas en ninguna curva de este circuito con este coche.'
  if (has(/cuantos? (trompos?|bloqueos?|choques?|derrap\w*|incidentes?|salidas?)|cuantas (veces|derrap\w*|salidas)/)) {
    const inc = f.incidents ?? []
    if (!inc.length) return 'No he detectado ningún incidente en esta sesión.'
    const k = Object.entries(KIND).find(([w]) => q.includes(w))?.[1]
    if (k) return `${inc.filter((i) => i.kind === k).length} ${NAME[k]} en esta sesión.`
    return `En esta sesión: ${(Object.keys(NAME) as (keyof typeof NAME)[]).map((x) => `${inc.filter((i) => i.kind === x).length} ${NAME[x]}`).join(', ')}.`
  }
  if (has(/por ?que (trompe|bloquee|choque|derrape|me fui|me sali|me he salido|he trompeado|he chocado|he bloqueado)|(debo|tengo que|hay que) frenar antes|que (me )?(paso|ha pasado|ocurrio)|ultimo (incidente|trompo|bloqueo|choque|salida)/)) {
    const k = Object.entries(KIND).find(([w]) => q.includes(w))?.[1]
    const last = [...(f.incidents ?? [])].reverse().find((i) => !k || i.kind === k)
    return last ? `Vuelta ${last.lap}: ${last.text}` : 'No he detectado ningún incidente así en esta sesión.'
  }
  return f.knowledge?.(question)
}
