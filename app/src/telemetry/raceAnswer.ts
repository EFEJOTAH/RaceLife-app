// El ingeniero en carrera: de lo que has dicho saca de quién hablas (tú, el de delante, el líder, un nombre, un coche…) y qué quieres saber
// (distancia, ritmo, paradas, gasolina…), y lo contesta con lo mismo que enseña Sesión. Al momento, sin IA; lo que el juego no manda, no se dice.
import { classOf } from '../domain/results'
import { dec } from '../lib/format'
import { plain } from '../lib/text'
import { lapper } from './around'
import { gap, lapTime } from './engineerWords'
import { apart, flagOf, type LiveCar } from './live'
import type { Wall } from './pitwall'
import { out, adviceFor, fuelPlan, supply, WORN } from './race'
import { distance } from './speechFix'

type Topic = 'gap' | 'catch' | 'pace' | 'last' | 'best' | 'tyre' | 'fuel' | 'stops' | 'who' | 'place' | 'moves'
/** De qué se acaba de hablar, para entender «¿y el de detrás?» o «¿y qué gomas lleva?». */
export interface Asked { who?: number; topic?: Topic }
export interface Reply { text: string; asked: Asked }

const WHEELS = ['delantera izquierda', 'delantera derecha', 'trasera izquierda', 'trasera derecha']
const ORDINALS = ['primer', 'segund', 'tercer', 'cuart', 'quint', 'sext', 'septim', 'octav', 'noven', 'decim']
const ORDINAL = new RegExp(`\\b(?:el|al|del|va|en) (${ORDINALS.slice(1).join('|')})o\\b(?! (?:sector|parcial|stint))`, 'g')
const FLAGS: Record<string, string> = {
  green: 'Pista en verde.', yellow: 'Bandera amarilla: peligro en tu zona, no adelantes.', double_yellow: 'Doble amarilla: peligro serio, levanta y no adelantes.', fcy: 'Amarilla en todo el circuito: mantén la distancia y no adelantes.',
  blue: 'Bandera azul: llega un coche más rápido, déjalo pasar.', red: 'Bandera roja: sesión parada.', white: 'Bandera blanca.', black: 'Bandera negra: entra a boxes.', chequered: 'Bandera a cuadros: se acabó.',
  formation: 'Vuelta de formación.', start: 'Estamos en la salida.',
}
const many = (n: number, one: string, more: string) => `${n === 1 ? 'una' : n} ${n === 1 ? one : more}`
const laps = (n: number) => many(n, 'vuelta', 'vueltas')
const lapsDec = (n: number) => { const t = dec(n).replace(',0', ''); return t === '1' ? 'una vuelta' : `${t} vueltas` }
/** Una distancia dicha en voz alta: «tres décimas», «1,2 segundos», «un minuto y 12 segundos». */
function far(s: number): string {
  const t = Math.round(Math.abs(s))
  if (t < 60) return gap(s).replace(/^1,0 segundos$/, 'un segundo').replace(',0 segundos', ' segundos')
  const min = Math.floor(t / 60), sec = t % 60
  return `${min === 1 ? 'un minuto' : `${min} minutos`}${sec ? ` y ${sec === 1 ? 'un segundo' : `${sec} segundos`}` : ''}`
}
/** 3,75; 2,5; 1 */
const short2 = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',')
const time = (ms: number) => lapTime(ms / 1000)
/** Por radio se llama por el apellido. */
const surname = (name: string) => { const p = name.trim().split(/\s+/); return p.length > 1 ? p.slice(1).join(' ') : name }
const key = (c: LiveCar) => classOf(c.cls).key
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

/** Los coches en orden, tu clase aparte y lo que se repite en cada respuesta. */
function grid(w: Wall) {
  const cars = w.live!.cars, me = cars.find((c) => c.me)!
  const alive = cars.filter((c) => c.me || !out(c)), mine = alive.filter((c) => key(c) === key(me)), multi = mine.length < alive.length
  const race = w.live!.session?.race ?? w.live!.kind === 'race'
  /** Segundos o vueltas entre dos coches: positivo si `b` va por detrás de `a`. */
  const between = (a: LiveCar, b: LiveCar): { s?: number; laps?: number } => {
    if (!race) return a.best > 0 && b.best > 0 ? { s: (b.best - a.best) / 1000 } : {}
    const r = a === me ? [w.race.behind, w.race.ahead].find((x) => x?.id === b.id) : undefined, sign = r === w.race.ahead ? -1 : 1
    if (r) return r.laps ? { laps: sign * r.laps } : { s: r.gap === undefined ? undefined : sign * r.gap }
    return apart(a, b)
  }
  return { cars, me, alive, mine, multi, race, between, clsPlace: (c: LiveCar) => alive.filter((x) => key(x) === key(c)).indexOf(c) + 1, label: classOf(me.cls).label }
}
type Grid = ReturnType<typeof grid>

/** Los que nombras, en el orden en que los nombras. */
function subjects(q: string, raw: string, g: Grid): { c?: LiveCar; at: number; how: 'ahead' | 'behind' | 'leader' | 'place' | 'name' | 'car' }[] {
  const { me, mine, alive } = g, found: ReturnType<typeof subjects> = []
  const add = (how: (typeof found)[number]['how'], at: number, c?: LiveCar) => { if (at >= 0 && !found.some((f) => f.c && f.c === c)) found.push({ c, at, how }) }
  const general = /general|absolut|\btodos\b/.test(q), list = general ? alive : mine
  const named = /hyper|hiper|lmp ?2|lmp ?3|\bgt ?(3|4|e)?\b|lmgt/.exec(q)?.[0].replace('hiper', 'hyper').replace(' ', '')
  const cls = named ? alive.filter((c) => key(c) === classOf(named).key) : []
  // nombres: el dictado se come letras, y un apellido se parece a otra palabra si es corto
  const said = plain(raw).split(/[^a-z0-9ñ]+/), mentioned = new Set<number>(), rank = (c: LiveCar) => Math.abs(alive.indexOf(c) - alive.indexOf(me))
  const near = alive.filter((c) => !c.me).sort((a, b) => rank(a) - rank(b)) // con el mismo apellido, el que tengas más cerca
  for (const c of near) {
    for (const n of plain(c.name).split(/[^a-z0-9ñ]+/).filter((x) => x.length >= 4)) {
      const i = said.findIndex((s) => s === n || (s.length >= 4 && n.length >= 5 && s[0] === n[0] && distance(s, n, n.length >= 8 ? 2 : 1) <= (n.length >= 8 ? 2 : 1)))
      if (i >= 0) { if (!mentioned.has(i)) add('name', said.slice(0, i).join(' ').length, c); mentioned.add(i); break }
    }
  }
  const num = /(?:#|numero |dorsal |coche )(\d+)/.exec(q)
  if (num) add('car', num.index, alive.find((c) => new RegExp(`#${num[1]}\\b`).test(`${c.car} ${c.name}`)))
  if (!found.length) {
    // «el Ferrari»: el más cercano a ti en la clasificación, antes los de tu clase
    for (const m of q.matchAll(/\b(?:el|al|del|los|un) ([a-z0-9ñ]{3,})/g)) {
      const is = (c: LiveCar) => plain(c.model || c.car).split(/[^a-z0-9ñ]+/).includes(m[1]) && !/^(gt|evo|car|team|hyper|lmgt3|gt3)$/.test(m[1])
      add('car', m.index, near.find((c) => is(c) && mine.includes(c)) ?? near.find(is))
    }
    for (let i = found.length - 1; i >= 0; i--) if (!found[i].c) found.splice(i, 1)
  }
  // «¿quién va delante de Roca?»: no es Roca, es el que lo precede
  const next = /\b(delante|detras|atras) del? /.exec(q)
  if (next && found.length === 1 && /quien|que coche/.test(q)) {
    const l = alive.filter((c) => key(c) === key(found[0].c!)), c = l[l.indexOf(found[0].c!) + (next[1] === 'delante' ? -1 : 1)]
    if (c) return [{ ...found[0], c }]
  }
  const i = mine.indexOf(me), spot = (re: RegExp) => { const m = re.exec(q); return m ? m.index : -1 }
  const wheels = /(ruedas?|neumaticos?|gomas?|frenos?|discos?|ejes?|alas?|aleron|presion(es)?|temperaturas?|danos?) (de |por )?(delante|detras|atras)/.test(q)
  if (!wheels) {
    add('ahead', spot(/\b(delante|adelante)\b/), mine[i - 1])
    add('behind', spot(/\b(detras|atras)\b/), mine[i + 1])
  }
  add('leader', spot(/\blider\b|\bcabeza\b|\b(el|al|del|va|voy) primero\b/), (cls.length ? cls : list)[0])
  if (!cls.length || !found.length) add('place', spot(/\b(el|al|del|va|quien es el) ultimo\b(?! (tiempo|sector|stint|parcial|trompo|incidente|bloqueo))/), (cls.length ? cls : list).at(-1))
  const place = /\b(?:p|puesto |posicion )(\d{1,2})\b/.exec(q) ?? /\b(?:el|al|del) (\d{1,2})(?:º|o)?$/.exec(q)
  const ord = [...q.matchAll(ORDINAL)].map((m) => ({ at: m.index, n: ORDINALS.indexOf(m[1]) + 1 }))
  for (const { at, n } of [...(place ? [{ at: place.index, n: Number(place[1]) }] : []), ...ord]) {
    const l = cls.length ? cls : list
    add('place', at, l[n - 1] ?? alive[n - 1])
  }
  if (!found.length && cls.length && cls[0] !== mine[0]) add('leader', 0, cls[0])
  return found.sort((a, b) => a.at - b.at)
}

/** Lo que se contesta de otro coche. */
function about(topic: Topic, c: LiveCar, w: Wall, g: Grid): string | undefined {
  const { me, race, between } = g, who = surname(c.name), d = between(me, c)
  const rate = w.race.rates?.[c.id], front = (d.s ?? d.laps ?? g.alive.indexOf(c) - g.alive.indexOf(me)) < 0
  const place = `P${g.clsPlace(c)}${key(c) !== key(me) && classOf(c.cls).label ? ` de ${classOf(c.cls).label}` : ''}`
  const pace = () => rate === undefined ? '' : Math.abs(rate) < 0.05 ? ' Vais al mismo ritmo.' : front ? (rate > 0 ? ` Le recortas ${far(rate)} por vuelta` : ` Te saca ${far(rate)} más por vuelta.`) : rate > 0 ? ` Te alejas ${far(rate)} por vuelta.` : ` Te recorta ${far(rate)} por vuelta`
  /** Cuándo os juntáis, si vais a ello; se pega al ritmo de `pace`. */
  const meet = () => {
    const closing = (rate ?? 0) * (front ? 1 : -1)
    if (d.s === undefined || closing < 0.05) return ''
    if (Math.abs(d.s) <= 1) return ': ya estáis juntos.'
    const n = Math.ceil((Math.abs(d.s) - 1) / closing - 1e-6), late = w.race.toGo !== undefined && n > w.race.toGo
    return late ? `, no os juntáis antes de la meta: harían falta ${laps(n)}.` : `: ${front ? 'le das caza' : 'te da caza'} en ${laps(n)}.`
  }
  const where = d.laps ? `a ${laps(Math.abs(d.laps))}` : d.s === undefined ? undefined : `a ${far(d.s)}`
  switch (topic) {
    case 'catch':
    case 'gap': {
      if (!where) return `${who} va en ${place}; todavía no sé a qué distancia.`
      if (!race) return `${who}, ${place}, está a ${far(d.s!)} ${front ? 'por delante' : 'por detrás'} con su mejor vuelta, ${time(c.best)}.`
      const parts = `${who}, ${where} ${front ? 'por delante' : 'por detrás'}${c.pit ? ', ahora está en boxes' : ''}.${pace()}${meet()}`
      if (topic === 'gap') return parts
      if (rate !== undefined) return meet() ? parts : `${parts} A este ritmo ${front ? 'no le das caza antes de la meta' : 'no te alcanza'}.`
      return `${parts} Aún no puedo comparar vuestro ritmo: hacen falta dos vueltas limpias de los dos.`
    }
    case 'pace': {
      if (rate === undefined) return c.last > 0 ? `${who} hizo ${time(c.last)} en su última vuelta${me.last > 0 ? `, y tú ${time(me.last)}` : ''}.` : `La última vuelta de ${who} no tiene tiempo, y aún no puedo comparar vuestro ritmo.`
      return `${Math.abs(rate) < 0.05 ? `${who} y tú vais al mismo ritmo` : rate > 0 ? `Le ganas ${far(rate)} por vuelta a ${who}` : `${who} es ${far(rate)} por vuelta más rápido que tú`}. Su última vuelta, ${time(c.last)}; la tuya, ${time(me.last)}.`
    }
    case 'last': return c.last > 0 ? `${who}, ${time(c.last)} en su última vuelta.${me.last > 0 ? ` ${c.last === me.last ? 'Igual que la tuya.' : `La tuya fue ${far((me.last - c.last) / 1000)} ${me.last > c.last ? 'más lenta' : 'más rápida'}.`}` : ''}` : `La última vuelta de ${who} no tiene tiempo.`
    case 'best': return c.best > 0 ? `La mejor vuelta de ${who} es ${time(c.best)}.${me.best > 0 && c.best !== me.best ? ` La tuya es ${far((me.best - c.best) / 1000)} ${me.best > c.best ? 'más lenta' : 'más rápida'}.` : ''}` : `${who} todavía no tiene tiempo.`
    case 'tyre': {
      const worn = c.wear?.length === 4 && c.wear.every((x) => x > 0 && x <= 100) ? Math.round(Math.min(...c.wear)) : undefined
      if (!c.tyre && worn === undefined) return `El juego no me dice qué ruedas lleva ${who}.`
      return `${who} ${c.tyre ? `lleva ${c.tyre}` : 'lleva las ruedas'}${worn === undefined ? '' : `${c.tyre ? ', y' : ':'} a la más gastada le queda un ${worn} %`}.`
    }
    case 'fuel': return (c.fuel ?? -1) >= 0 ? `A ${who} le quedan ${Math.round(c.fuel!)} litros.` : `El juego no me dice la gasolina de ${who}.`
    case 'stops': return c.pit ? `${who} está ahora mismo en boxes.` : c.stops === undefined ? `El juego no me dice las paradas de ${who}.` : c.stops ? `${who} lleva ${many(c.stops, 'parada', 'paradas')}. Tú, ${me.stops || 'ninguna'}.` : `${who} no ha parado todavía. Tú ${me.stops ? `llevas ${many(me.stops, 'parada', 'paradas')}` : 'tampoco'}.`
    case 'moves': { const n = w.race.moves?.[c.id]; return n === undefined ? undefined : n ? `${who} ha ${n > 0 ? 'ganado' : 'perdido'} ${Math.abs(n) === 1 ? 'un puesto' : `${Math.abs(n)} puestos`} desde la salida.` : `${who} va en el mismo puesto en el que salió.` }
    case 'place':
    case 'who': return `${who}, con ${c.model || c.car.replace(/:.*$/, '') || 'un coche que no sé cuál es'}, va en ${place}${g.multi ? `, P${c.place} en la general` : ''}${where && race ? `, ${where} ${front ? 'por delante' : 'por detrás'}` : ''}.`
  }
}

const isRace = /\b(carrera|clasificacion)\b/
/** Preguntas de explicar o de pilotar: no se contestan con un dato. */
const EXPLAIN = /^(y )?(que (es|son|significa|quiere decir)\b(?! (el|la|mi) (posicion|puesto|ritmo|distancia))|explica|como (se (hace|adelanta|defiende|usa|conduce|frena|toma)|hago|puedo|deberia|consigo|mejoro|bajo|subo|arreglo|adelanto|defiendo)|por ?que\b|para que\b)/
const OWN_WHEELS = /(temperatura|grados|presion|psi|calient|fri[oa]s?\b)/

/**
 * La respuesta con los datos de la carrera, o undefined si la pregunta no va de eso. `q` ya pasada por `fixSpeech`;
 * `last`, de qué se hablaba; `raw`, lo oído tal cual (los apellidos no se corrigen).
 */
export function raceAnswer(q: string, w: Wall, last?: Asked, raw = q): Reply | undefined {
  const t = plain(q).trim(), has = (re: RegExp) => re.test(t)
  if (!t || has(EXPLAIN) || has(/\bcurva\b/)) return undefined
  if (!w.on || !w.live?.cars.some((c) => c.me)) {
    // los huecos los mide también el spotter, y la gasolina sale del coche: eso lo contestan otros
    if (has(/(que|cual).*(posicion|puesto|lugar)|posicion|clasificacion|quien (va|es) (el |en )?(primer|segund|tercer|lider)|\blider\b|cuantos (coches|puestos)|vueltas (quedan|faltan)|cuanto queda|sancion|\bpodio\b|como va la carrera/)) return { text: 'Ahora mismo el juego no me manda la clasificación.', asked: {} }
    return undefined
  }
  // dos preguntas en una: cada una por su lado
  const both = /^(.{8,}?)(?:,| y| e) ((?:a )?(?:cuant|que|como|quien|donde|cuando|en que|cual|hay|llego).{5,})$/.exec(t)
  if (both) {
    const a = raceAnswer(both[1], w, last), b = a && raceAnswer(both[2], w, a.asked)
    if (a && b && a.text !== b.text) return { text: `${a.text} ${b.text}`, asked: b.asked }
  }

  const g = grid(w), { me, mine, alive, race, multi, between } = g, s = w.live.session, view = w.race
  const say = (text: string | undefined, asked: Asked = {}): Reply | undefined => (text ? { text, asked } : undefined)
  const named = subjects(t, raw, g)
  const its = has(/\b(su|sus|le|lo|el|ese|esa|este coche|ese coche|lleva|tiene|va|ha)\b/) && has(/^(y|a) |\b(su|sus|ese|esa)\b/) && last?.who !== undefined ? alive.find((c) => c.id === last.who) : undefined
  const subject = named[0] ?? (its && !has(/\b(yo|mi|mio|mia|tengo|llevo|voy|me)\b/) ? { c: its, at: 0, how: 'name' as const } : undefined)
  const c = subject?.c, other = c && !c.me ? c : undefined
  const tell = (topic: Topic, who: LiveCar) => say(about(topic, who, w, g), { who: who.id, topic })
  /** Se pregunta por un hueco que no existe: vas en cabeza, o el último. */
  const nobody = subject && !c ? (subject.how === 'ahead' ? `No tienes a nadie delante${multi ? ' en tu clase' : ''}: vas en cabeza.` : `No tienes a nadie detrás${multi ? ' en tu clase' : ''}.`) : undefined
  const supplies = w.car && supply(w.car, w.fuelLaps, view), stuff = supplies?.energy ? 'energía' : 'gasolina'
  const plan = supplies?.laps && view.toGo ? fuelPlan({ litres: supplies.have, tank: supplies.tank, laps: supplies.laps, toGo: view.toGo, lap: me.laps, done: view.done }) : undefined
  const amount = (n: number) => (supplies?.energy ? `un ${Math.min(100, n)} % de energía` : `${n} litros`)
  const load = plan?.stops ? (plan.stops > 1 || plan.add > (supplies?.tank || Infinity) ? (supplies?.energy ? 'carga toda la energía' : 'llena el depósito') : `echa ${amount(plan.add)}`) : ''
  const place = () => `Vas en P${mine.indexOf(me) + 1} de ${mine.length}${g.label ? ` en ${g.label}` : ''}${multi ? `, P${me.place} en la general` : ''}.`
  const rejoin = () => {
    const p = view.stop
    if (!p) return undefined
    return `Una parada cuesta unos ${Math.round(p.loss)} segundos: saldrías en P${p.clsPlace}${multi ? ` de tu clase y P${p.place} en la general` : ''}${p.ahead ? `, detrás de ${surname(p.ahead)}` : ''}${p.behind ? `${p.ahead ? ' y' : ','} delante de ${surname(p.behind)}` : ''}.`
  }
  const NO_STOPS = 'Todavía no ha parado nadie en esta carrera, así que no sé cuánto se pierde en boxes.'
  const planText = () => {
    if (!supplies) return undefined
    if (!supplies.laps) return 'Aún no he medido tu consumo: dame un par de vueltas completas.'
    if (!plan) return undefined
    if (!plan.stops) return `No te hace falta parar: tienes ${stuff} para ${lapsDec(supplies.laps)} y quedan ${laps(view.toGo!)}.`
    const when = plan.to <= me.laps ? 'Entra esta vuelta' : me.laps >= plan.from ? `Ya puedes entrar, como muy tarde al acabar la vuelta ${plan.to}` : plan.from === plan.to ? `Entra en la vuelta ${plan.to}` : `Entra entre la vuelta ${plan.from} y la vuelta ${plan.to}`
    return `Te ${plan.stops === 1 ? 'queda una parada' : `quedan ${plan.stops} paradas`}. ${when}, y ${load}.${plan.save ? ` Si gastas ${dec(plan.save, 2)} ${supplies.energy ? 'puntos' : 'litros'} por vuelta te ahorras una.` : ''}`
  }
  const reach = () => (!supplies?.laps ? '' : `, para ${lapsDec(supplies.laps)}${view.toGo === undefined ? '' : `. A la carrera le quedan ${view.toGo}: ${supplies.laps >= view.toGo - (view.done ?? 0) ? `llegas, y te sobra para ${lapsDec(supplies.laps - view.toGo + (view.done ?? 0))}` : 'no llegas sin parar'}`}`)
  const level = () => (supplies?.energy ? `Te queda un ${Math.round(supplies.have)} % de energía${reach()}.` : w.car && w.car.fuel > 0.05 && w.car.fuel < 500 ? `Te quedan ${dec(w.car.fuel).replace(',0', '')} litros${reach()}.` : undefined)

  // ---- lo que manda la carrera
  if (has(/bandera|safety(?! rating)|coche de seguridad|full course|\bfcy\b|amarilla|pista en verde/) && !has(/azul/)) {
    const f = flagOf(w.live)
    if (f === 'green' && s?.yellow) return say('Hay amarilla en otra zona del circuito. Donde estás tú, pista libre.')
    return say(f ? (FLAGS[f] ?? 'Hay una bandera que no reconozco.') : 'El juego no me dice las banderas.')
  }
  if (has(/sancion|penaliz|drive through|stop and go|castigo/)) return s?.pen === undefined ? undefined : say(s.pen ? `Tienes ${many(s.pen, 'sanción', 'sanciones')} por cumplir: entra a boxes.` : 'No tienes ninguna sanción.')
  if (has(/limites|track limit|avisos?\b/)) return s?.cutsMax ? say((s.cuts ?? 0) > s.cutsMax ? `Llevas ${short2(s.cuts!)} puntos por límites de pista, por encima del máximo, ${s.cutsMax}: no te salgas más.` : `Llevas ${short2(s.cuts ?? 0)} de ${s.cutsMax} puntos por límites de pista${(s.cuts ?? 0) >= s.cutsMax - 1 ? ': la próxima es sanción' : ''}.`) : undefined
  if (has(/pinch|reventad|(rueda|goma) (rota|arrancada|suelta)/) && w.car?.flat?.length === 4) {
    const i = w.car.flat.findIndex((f) => f > 0)
    return say(i < 0 ? 'No, tienes las cuatro ruedas bien.' : `Sí, ${w.car.flat[i] === 2 ? 'has perdido' : 'tienes pinchada'} la ${WHEELS[i]}. Entra a boxes.`)
  }
  if (has(/motor/) && has(/calient|temperatura|recalent/) && w.car?.hot !== undefined) return say(w.car.hot ? 'Sí, el motor va muy caliente: levanta un poco y sal del rebufo.' : 'El motor va bien de temperatura.')
  if (!other && has(/lluev|llov|lluvia|mojad|\bagua\b|humed|clima|tiempo hace|(temperatura|grados|calor).*(pista|asfalto|aire|ambiente|fuera)|(pista|asfalto|aire|ambiente).*(temperatura|grados|calor)|(temperatura|grados|calor) (hace|hay)/) && s) {
    const wet = s.rain === undefined ? (has(/lluev|llov|lluvia|mojad|agua/) ? 'El juego no me dice si llueve.' : '') : `${s.rain > 0 ? `Llueve, un ${Math.round(s.rain)} %` : 'No llueve'}${(s.wet ?? 0) > 0 ? `, y la trazada está al ${Math.round(s.wet!)} % de agua` : s.rain > 0 ? ', pero la trazada aún está seca' : ' y la pista está seca'}.`
    const heat = s.road > 0 ? ` Asfalto a ${Math.round(s.road)} grados${s.air > 0 ? ` y aire a ${Math.round(s.air)}` : ''}.` : ''
    const next = has(/va a |prevision|pronostico|llovera/) ? ' El juego no me da la previsión.' : ''
    return say(`${wet}${heat}${next}`.trim())
  }

  // ---- parar
  if (race && has(/\bsi (paro|entro|me paro|parase|parara|entrase)\b|(donde|en que (posicion|puesto)|detras de quien|delante de quien) (salgo|saldria|salimos|quedo|quedaria|acabo)/) && !has(/desde/)) return say(rejoin() ?? NO_STOPS)
  const entering = !has(/\balarg/) && has(/\b(box|boxes|pit)\b.*\b(ahora|esta vuelta|ya)\b|\b(entro|paro|voy a (entrar|parar))\b/) && !has(/^(si|cuando|en que|que|donde|cuanto|cuanta|debo|puedo|tengo que|merece|conviene|hay que|deberia)\b| o (espero|sigo|me espero|no)|\?|donde|en que (posicion|puesto)|detras de quien/)
  if (entering && race) return say(['Recibido, entras a boxes.', plan ? (plan.stops ? `${cap(load)}.` : 'No hace falta que repostes: llegas a meta.') : '', view.stop ? `Saldrías en P${view.stop.clsPlace}.` : ''].filter(Boolean).join(' '))
  if (race && has(/(se pierde|pierdo|perdemos|cuesta|dura|tarda).*(box|parar|parada|pit)|(box|parar|parada|pit).*(se pierde|pierdo|cuesta|dura|tarda)/)) return say(rejoin() ?? NO_STOPS)
  if (race && !other && has(/\b(debo|deberia|merece|conviene|hay que|tengo que|toca|puedo|paro|entro|alargo)\b/) && has(/\b(parar|entrar|paro|entro|box|boxes|stint)\b/) && has(/\bya\b|ahora|esta vuelta|espero|merece|conviene|alarg/)) {
    if (!planText()) return undefined
    if (plan && supplies!.laps! < 1.3 && plan.stops) return say(`Sí, entra esta vuelta: te queda ${stuff} para ${lapsDec(supplies!.laps!)}. ${cap(load)}.`)
    const early = plan?.stops && me.laps < plan.from
    return say(`${!plan?.stops ? '' : early ? `No, espera: si entras antes de la vuelta ${plan.from} te tocará otra parada. ` : ''}${planText()} ${rejoin() ?? ''}`.trim())
  }
  if (other && has(/\bpara(do|das?|r)\b|\bpara$|\bpara ya\b|\bparo\b|\bbox|\bpit\b|repost/)) return tell('stops', other)
  if (!other && has(/quien(es)?\b|alguien|cuantos (coches |pilotos )?(han|hay|estan)/) && has(/\bpara(do|da|das|r|ron)\b|\bbox|\bpit\b/)) {
    const inn = alive.filter((x) => !x.me && x.pit), done = mine.filter((x) => !x.me && (x.stops ?? 0) > 0), yet = mine.filter((x) => !x.me && !x.stops)
    const names = (l: LiveCar[]) => l.slice(0, 5).map((x) => surname(x.name)).join(', ') + (l.length > 5 ? ` y ${l.length - 5} más` : '')
    if (mine.every((x) => x.stops === undefined)) return say(inn.length ? `En boxes: ${names(inn)}.` : 'Ahora no hay nadie en boxes.')
    if (has(/falta|queda|sin parar/)) return say(yet.length ? `En tu clase faltan por parar: ${names(yet)}.` : 'En tu clase ya han parado todos.')
    return say(`${inn.length ? `En boxes ahora: ${names(inn)}. ` : has(/\b(hay|esta|estan)\b/) ? 'Ahora no hay nadie en boxes. ' : ''}${done.length ? `Han parado en tu clase: ${names(done)}.` : 'En tu clase no ha parado nadie todavía.'}${done.length && yet.length ? ` Faltan ${yet.length}.` : ''}`)
  }
  const n = /(\d+) vueltas/.exec(t) // «para 20 vueltas»: eso es la calculadora de siempre
  const fuelWord = has(/me (voy a quedar|quedo) (seco|tirad[oa])|gasolina|combustible|litros|energia|repost|autonomia|deposito/)
  if (other && fuelWord) return tell('fuel', other)
  if (!n && race && w.car) {
    if (has(/\b(llega|alcanza|da)\b.*(final|meta|acabar|terminar)|\bllego\b.*(meta|final|gasolina|combustible)|(acabar|terminar|llegar).*sin parar|sin (parar|repostar)/) && !has(/goma|rueda|neumatic/) && supplies)
      return say(!supplies.laps ? planText() : supplies.laps >= view.toGo! - (view.done ?? 0) ? `Sí: tienes ${stuff} para ${lapsDec(supplies.laps)} y quedan ${laps(view.toGo!)}.` : plan && `No: tienes ${stuff} para ${lapsDec(supplies.laps)} y quedan ${laps(view.toGo!)}. Te faltan ${supplies.energy ? `${plan.add} puntos de energía` : `${plan.add} litros`}.${plan.save ? ` Si gastas ${dec(plan.save, 2)} por vuelta, llegas.` : ''}`)
    if (has(/\b(echo|echar|cargo|cargar|meto|meter|pongo|poner|necesito|falta|faltan|hace falta|repost\w*)\b/) && fuelWord) return say(!plan ? planText() : plan.stops ? `Para llegar a meta te faltan ${amount(plan.add)}.${plan.stops > 1 ? ` No cabe de una vez: te quedan ${plan.stops} paradas.` : ''}` : `Nada: llegas a meta con lo que llevas.`)
    if (has(/\bahorr/)) return say(!plan ? planText() : !plan.stops ? 'No hace falta que ahorres: llegas a meta.' : plan.save ? `Gasta ${dec(plan.save, 2)} ${supplies!.energy ? 'puntos' : 'litros'} por vuelta y te quitas una parada. Ahora gastas ${dec(plan.perLap, 2)}.` : `Ahorrando no te quitas ninguna parada. ${planText()}`)
    if (has(/cuando.*(paro|para|entro|entrar|box|repost)|(que|cual) vuelta.*(paro|parar|entro|entrar|box|pit)|estrategia|cuantas (paradas|veces).*(quedan|faltan|tengo|hay|parar)|paradas (me )?(quedan|faltan)|ventana.*(parad|box)|plan de carrera|proxima parada|(para|hasta) (la parada|parar)|(tengo que|necesito|hace falta) (parar|entrar|repostar)/)) return say(planText())
  }
  if (!n && !other && has(/consum|gasto\b|gastando|gasta el coche/) && supplies?.laps) return say(`Gastas ${supplies.energy ? `un ${dec(supplies.have / supplies.laps)} % de energía` : `${dec(supplies.have / supplies.laps)} litros`} por vuelta.${view.used && !supplies.energy && Math.abs(view.used / (supplies.have / supplies.laps) - 1) > 0.03 ? ` En la última, ${dec(view.used, 2)}.` : ''}`)
  if (!n && !other && fuelWord) return say(has(/energia/) && !w.car?.energy ? `El juego no me da energía virtual en este coche.${level() ? ` ${level()}` : ''}` : has(/energia/) && !supplies?.energy ? `Te queda un ${Math.round(w.car!.energy!)} % de energía.${view.energy ? '' : ' Aún no he medido cuánta gastas por vuelta.'} ${level() ?? ''}`.trim() : level())

  // ---- ruedas
  const tyres = !has(/a cuanto rueda/) && has(/\b(gomas?|neumaticos?|ruedas?|compuesto|stint)\b/)
  if (other && tyres && !has(OWN_WHEELS)) return tell('tyre', other)
  if (!other && tyres && has(/aguant|dura|duran|gomas? (me )?queda|de gastad|quedan|llego|vida|cambi|meta|final/) && view.tyre && w.car?.wear?.length === 4) {
    const y = view.tyre, until = y.until, toGo = view.toGo, finish = toGo === undefined ? undefined : me.laps + toGo
    const now = `La que antes se acaba es la ${WHEELS[y.wheel]}: está al ${Math.round(w.car.wear[y.wheel])} % y baja ${dec(y.perLap)} por vuelta.`
    if (until === undefined) return say(`${now} Ya está por debajo del ${WORN}: cámbialas cuando pares.`)
    return say(`${now} ${finish !== undefined && until >= finish ? 'Aguanta bien hasta la meta.' : `Aguanta bien hasta la vuelta ${until}${finish === undefined ? '' : `, y la carrera acaba en la ${finish}: cámbialas en la parada`}.`}`)
  }
  if (tyres || has(/\b(frenos?|discos?|marcha|velocidad|revoluciones)\b/)) return undefined

  // ---- cuánto queda y cuánto llevas
  if (!subject && has(/cuantos (coches|somos|pilotos|quedamos|vamos)/)) return say(`${alive.length} coches${multi ? `, ${mine.length} en tu clase` : ''}.`)
  if (!subject && has(/(cuanto|cuanta|cuantas|cuantos|que).*(queda|quedan|falta|faltan|resta)|(acaba|termina)\b|(falta|queda) (mucho|poco)|\brestan|es la ultima vuelta/)) {
    const min = s && s.left > 0 ? Math.round(s.left / 60) : undefined
    const clock = min === undefined ? undefined : min >= 60 ? `${Math.floor(min / 60)} ${min < 120 ? 'hora' : 'horas'}${min % 60 ? ` y ${min % 60} minutos` : ''}` : min < 1 ? 'menos de un minuto' : min === 1 ? 'un minuto' : `${min} minutos`
    if (view.toGo === 0 || (s?.phase === 8 && me.fin !== 0)) return say('La carrera ya ha terminado.')
    if (view.toGo === 1) return say('Es la última vuelta.')
    return say(clock ? `Queda${/^(menos|un )/.test(clock) || clock.startsWith('1 hora') ? '' : 'n'} ${clock}${view.toGo ? `, unas ${view.toGo} vueltas` : ''}.` : view.toGo ? `Quedan ${view.toGo} vueltas.` : undefined)
  }
  if (!subject && has(/cuantas vueltas (llevo|he|llevamos|hemos)|(que|cual) vuelta (voy|vamos|es|estoy|estamos)/)) return say(me.laps ? `Llevas ${laps(me.laps)}${view.toGo ? `; te quedan ${view.toGo}` : ''}.` : 'Estás en la primera vuelta.')
  if (has(/(cuant[ao]s|puestos|posiciones|plazas).*(gana|perdi|remont|subi|adelanta)|remontad|(gana|perd|remont)\w*( \w+)? (puestos|posiciones)|desde (donde|que (puesto|posicion))|donde sali\b|posicion sali\b|puesto sali\b/)) {
    if (other) return tell('moves', other)
    const k = view.gained
    return k === undefined ? say('No vi la salida, así que no sé desde dónde saliste.') : say(`Saliste en P${me.place + k} y vas en P${me.place}${multi ? ' de la general' : ''}: ${k === 0 ? 'estás donde saliste' : `has ${k > 0 ? 'ganado' : 'perdido'} ${Math.abs(k) === 1 ? '1 puesto' : `${Math.abs(k)} puestos`}`}.`)
  }

  // ---- tiempos
  const best = [...alive].filter((x) => x.best > 0 && (has(/general|absolut/) || key(x) === key(me))).sort((a, b) => a.best - b.best)[0]
  if (!other && has(/(quien|cual|que).*(vuelta rapida|mejor vuelta|mas rapido de la (carrera|sesion|pista))|quien.*mas rapido|vuelta rapida/) && !has(/\b(mi|he|hice|tengo)\b/)) return say(!best ? 'Todavía no hay tiempos.' : best.me ? `La vuelta rápida${multi ? ' de tu clase' : ''} es la tuya: ${time(best.best)}.` : `La vuelta rápida${multi ? ' de tu clase' : ''} es de ${surname(best.name)}, ${time(best.best)}.${me.best > 0 ? ` La tuya está a ${far((me.best - best.best) / 1000)}.` : ''}`)
  if (has(/ideal|teoric|puedo bajar|cuanto (mas )?puedo (bajar|mejorar)/) && view.ideal) return say(`Con tus mejores sectores juntos harías ${time(view.ideal.ms)}${me.best - view.ideal.ms > 20 ? `, ${far((me.best - view.ideal.ms) / 1000)} menos que tu mejor vuelta` : ', lo que ya has hecho'}.${view.ideal.sector ? ` Donde más pierdes con los de tu clase es en el sector ${view.ideal.sector}: ${far(view.ideal.loss!)}.` : ''}`)
  if (!other && has(/sector|parcial/) && me.sec?.length === 3 && me.sec.every((x) => x > 0)) return say(`Tu última vuelta: sector 1, ${time(me.sec[0])}; sector 2, ${time(me.sec[1])}; sector 3, ${time(me.sec[2])}.${view.ideal?.sector ? ` Donde más pierdes es en el sector ${view.ideal.sector}: ${far(view.ideal.loss!)} con el mejor de tu clase.` : ''}`)
  const topicSaid: Topic | undefined =
    has(/mejor (vuelta|tiempo|marca)|record|vuelta rapida/) ? 'best'
      : has(/ultim[ao]s? (vuelta|tiempo)|vuelta anterior|(que|cuanto) (tiempo |vuelta )?(ha |he |has )?(hecho|hizo|hice|rodado)|he hecho .*vuelta|dime (el|su|mi) tiempo/) && !has(/media|ritmo/) ? 'last'
        : has(/pill|alcan[zc]|\bco(j|g)|\bcaz|atrap|adelant(o|ar)|\bpasar(le|lo)?\b|ganar\b|dar caza/) && !has(/por vuelta/) ? 'catch'
          : has(/ritmo|\brapido\b|\blento\b|a cuanto rueda|\b(gano|gana|pierdo|pierde|mete|meto)\b|\b(tiempos|media)\b/) && !has(/donde/) ? 'pace'
            : has(/a cuanto|cuanto (tiempo )?(me |le |les )?(saca|saco|lleva|llevo|falta|queda|tengo)|distancia|diferencia|hueco|\bgap\b|cerca|lejos|ventaja|margen|\bsegundos\b|acerca|aleja|escap|recort|donde (esta|va)/) ? 'gap'
              : has(/quien|que coche|que clase|como se llama|nombre|piloto|marca|\bcoche lleva/) ? 'who'
                : has(/posicion|puesto|lugar/) ? 'place' : undefined
  // «con Roca y con Neri»: los dos, contigo
  if (named.length > 1 && named.every((x) => x.c && !x.c.me) && has(/\b(tengo|llevo|me|mi|conmigo)\b/) && (topicSaid ?? 'gap') !== 'who') return say(named.slice(0, 2).map((x) => about(topicSaid ?? 'gap', x.c!, w, g)).join(' '), { who: named[1].c!.id, topic: topicSaid })
  // entre otros dos
  if (named.length > 1 && named[0].c && named[1].c && !named[0].c.me && !named[1].c.me && (topicSaid === 'gap' || has(/entre/))) {
    const [a, b] = [named[0].c, named[1].c].sort((x, y) => alive.indexOf(x) - alive.indexOf(y)), d = between(a, b)
    return say(d.laps ? `${surname(a.name)} le saca ${laps(d.laps)} a ${surname(b.name)}.` : d.s === undefined ? undefined : `${surname(a.name)} le saca ${far(d.s)} a ${surname(b.name)}.`)
  }

  // ---- tráfico
  if (!named.length || (named.length === 1 && has(/rapid|clase|trafico/))) {
    if (has(/trafico|alrededor|apart(o|arme|ar)\b|dej(o|ar|arle|a|e) pasar|doblad|doblan|doblar|bandera azul|(viene|llega|hay|tengo a) (alguien|algun|algo|un coche)/) && w.near && !has(/al lado|izquierda|derecha/)) {
      const fast = lapper(w.near.behind), a = w.near.ahead[0], b = w.near.behind[0]
      const one = (x: typeof a, side: string) => (x?.s === undefined ? '' : `${side}, ${surname(x.car.name)}${key(x.car) !== key(me) && classOf(x.car.cls).label ? `, un ${classOf(x.car.cls).label},` : ''} a ${far(x.s)}.`)
      if (fast) return say(`Sí: ${surname(fast.car.name)}${classOf(fast.car.cls).label ? `, un ${classOf(fast.car.cls).label},` : ''} llega por detrás a ${far(fast.s!)}. Mantén tu línea y deja que pase.`, { who: fast.car.id, topic: 'gap' })
      return say(`Nadie que te vaya a doblar.${a ? ` ${one(a, 'En pista, delante')}` : ''}${b ? ` ${one(b, 'Detrás')}` : ''}`)
    }
  }
  if (nobody) return say(nobody)

  // ---- «gana», «podio»: contra quién hay que medirse
  if (race && has(/\b(ganar|gano)\b/) && !other && !has(/por vuelta|tiempo|puesto|posicion/)) return mine[0].me ? say(`Vas en cabeza${multi ? ' de tu clase' : ''}.${mine[1] ? ` ${about('gap', mine[1], w, g)}` : ''}`) : tell('catch', mine[0])
  if (has(/podio/) && !has(/quien/)) {
    const i = mine.indexOf(me), x = i < 3 ? mine[3] : mine[2]
    if (mine.length < 4) return say(place())
    return say(`${i < 3 ? `Sí, estás en el podio, en P${i + 1}.` : `Ahora no: vas en P${i + 1}.`} ${about('catch', x, w, g)}`, { who: x.id, topic: 'gap' })
  }
  // si el líder eres tú
  if (c?.me && subject!.how === 'leader') return say(`Lideras${multi && !has(/general/) ? ' tu clase' : ''}.${mine[1] ? ` ${about('gap', mine[1], w, g)}` : ''}`, { who: mine[1]?.id, topic: 'gap' })
  if (c?.me) return say(place(), { topic: 'place' })
  if (other) {
    // «¿y el de detrás?» sigue con lo de antes; un nombre suelto se contesta con lo que más importa
    const topic = topicSaid ?? (has(/^y\b/) ? last?.topic : undefined)
    if (topic === 'place' && subject!.how !== 'name' && subject!.how !== 'car') return tell('who', other)
    if (topic) return topic === 'who' && has(/^quien va (delante|detras)/) ? tell('who', other) : tell(topic === 'catch' && !race ? 'gap' : topic, other)
    return t.split(/\s+/).length <= 8 ? tell('gap', other) : undefined
  }

  // ---- sin nombrar a nadie
  const i = mine.indexOf(me), ahead = mine[i - 1], behind = mine[i + 1]
  if (race && has(/\b(atac(o|ar|amos)|arriesg\w*|(intento|debo|puedo|voy a) adelantar)\b/)) {
    if (!ahead) return say('Vas en cabeza: no arriesgues, controla la distancia.')
    const rate = view.rates?.[ahead.id], d = between(me, ahead), meets = d.s !== undefined && rate !== undefined && rate >= 0.05 && Math.abs(d.s) / rate <= (view.toGo ?? Infinity)
    return say(`${meets ? 'Ataca.' : rate === undefined ? 'Aún no sé si tienes más ritmo.' : 'Espera: cuida las gomas y aguarda a su parada o a su fallo.'} ${about('gap', ahead, w, g)}`, { who: ahead.id, topic: 'gap' })
  }
  if (has(/me (va a |van a )?(pilla|alcan[zc]|co(j|g)|caz|atrap|adelanta|recort|persig|sig|atac)|me estan? (pillando|alcanzando|cogiendo|cazando|atrapando|recortando|siguiendo|atacando)|se me (acerca|echa)|le saco|les saco|de (margen|ventaja)|(margen|ventaja) (tengo|llevo)/)) return behind ? tell('gap', behind) : say('No tienes a nadie detrás.')
  if (has(/lo (pillo|alcanzo|cojo|cazo)|(pillo|alcanzo|cojo|cazo) a alguien|me saca|le recorto|puedo adelantar/)) return ahead ? tell('gap', ahead) : say('No tienes a nadie delante: vas en cabeza.')
  if (has(/como|que tal/) && has(/\b(los demas|los otros|el resto|los rivales)$/) || has(/quien.*podio|clasificacion|tres primeros|\btop\b|primeros|orden de carrera/)) {
    const l = has(/general|absolut/) ? alive : mine, top = l.slice(0, 3)
    return say(`${top.map((x, k) => `P${k + 1}, ${x.me ? 'tú' : surname(x.name)}`).join('; ')}.${top.includes(me) ? '' : ` ${place()}`}`)
  }
  if (has(/(abandon|retir|descalific)/)) { const gone = g.cars.filter((x) => !x.me && out(x)); return say(gone.length ? `Fuera de carrera: ${gone.slice(0, 5).map((x) => surname(x.name)).join(', ')}${gone.length > 5 ? ` y ${gone.length - 5} más` : ''}.` : 'No ha abandonado nadie.') }
  if (has(/(que|cual|dime|en que).*(posicion|puesto|lugar)|\bvoy (primero|segundo|tercero|cuarto|quinto|ultimo)|^(mi )?posicion/)) return say(place(), { topic: 'place' })
  if (has(/referencia|respecto|delta|\bmal\b|mejorar/)) return undefined
  if (topicSaid === 'place') return say(place(), { topic: 'place' })
  if (topicSaid === 'best') return me.best > 0 ? say(`Tu mejor vuelta es ${time(me.best)}.${best && !best.me ? ` La rápida de tu clase está a ${far((me.best - best.best) / 1000)}.` : best ? ' Es la más rápida de tu clase.' : ''}`) : say('Todavía no tienes ningún tiempo.')
  if (topicSaid === 'last') return me.last > 0 ? say(`Última vuelta, ${time(me.last)}. ${me.last <= me.best ? 'Es tu mejor vuelta.' : `A ${far((me.last - me.best) / 1000)} de tu mejor.`}`) : say('La última vuelta no tiene tiempo.')
  if (topicSaid === 'pace' && !has(/\b(pierdo|pierde|gano)\b/)) {
    const run = view.laps.filter((l) => l.n > 1 && l.ms > 0 && !l.pit).slice(-5).map((l) => l.ms)
    if (!run.length) return say('Todavía no tienes vueltas a ritmo.')
    const mean = run.reduce((a, b) => a + b, 0) / run.length, near = ahead && view.rates?.[ahead.id] !== undefined ? ` ${about('pace', ahead, w, g)!.split('. ')[0]}.` : ''
    return say(`Tu media en ${run.length === 1 ? 'la última vuelta' : `las últimas ${run.length} vueltas`} es ${time(mean)}.${near}`)
  }
  if (has(/que (hago|hacemos|me (recomiendas|aconsejas|dices))|consejo|instrucciones|defiendo\b|debo defender/)) {
    const a = adviceFor({ live: w.live, car: w.car, fuelLaps: w.fuelLaps, race: view, near: w.near })
    const f = flagOf(w.live), first = f && f !== 'green' ? `${FLAGS[f] ?? ''} ` : ''
    return say(first + (a ? `${a.title}. ${a.text}.` : 'Todo en orden: sigue a tu ritmo.'))
  }
  if (has(/con quien(es)? .*\b(pele|luch|bat)|como lo llev|resumen|ponme al dia|situacion|informe|novedades|(voy|vamos) bien$|^que pasa|como (va|vamos|voy|estamos|estoy)$|como (va|voy en) (la carrera|todo|la cosa|esto)/) || (has(isRace) && has(/^como/))) {
    const short = (x: LiveCar) => { const d = between(me, x); return d.laps ? `a ${laps(Math.abs(d.laps))}` : d.s === undefined ? '' : `a ${far(d.s)}` }
    const rows = [place(), [ahead && `Delante, ${surname(ahead.name)} ${short(ahead)}`, behind && `${ahead ? 'detrás' : 'Detrás'}, ${surname(behind.name)} ${short(behind)}`].filter(Boolean).join('; '), view.toGo ? `Quedan ${laps(view.toGo)}` : '', race && plan ? (plan.stops ? `Te ${plan.stops === 1 ? 'queda una parada' : `quedan ${plan.stops} paradas`}, como tarde en la vuelta ${plan.to}` : 'Llegas a meta sin parar') : '']
    return say(rows.filter(Boolean).map((r) => (r.endsWith('.') ? r : `${r}.`)).join(' '))
  }
  return undefined
}

/** Cambia los nombres por el puesto: lo que sale hacia la IA no lleva el de nadie. */
export function hideNames(text: string, w: Wall): string {
  if (!w.live?.cars.length) return text
  const g = w.live.cars.some((c) => c.me) ? grid(w) : undefined
  for (const c of w.live.cars) {
    const label = c.me ? 'el piloto' : g ? `P${g.clsPlace(c) || c.place} de ${classOf(c.cls).label || 'la carrera'}` : `P${c.place}`
    for (const n of [c.name, surname(c.name), ...c.name.split(/\s+/).filter((x) => x.length >= 4)]) if (n) text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'giu'), label)
  }
  return text
}

/** La carrera entera, para la IA: sin nombres, cada coche por su puesto en su clase. */
export function raceBrief(w: Wall): string | undefined {
  if (!w.on || !w.live?.cars.some((c) => c.me)) return undefined
  const g = grid(w), { me, mine } = g, s = w.live.session
  const row = (c: LiveCar) => {
    const d = g.between(me, c), rate = w.race.rates?.[c.id]
    const bits = [c.model || '', c.me ? 'es TÚ PILOTO' : d.laps ? `a ${laps(Math.abs(d.laps))} ${d.laps < 0 ? 'por delante' : 'por detrás'}` : d.s === undefined ? '' : `a ${dec(Math.abs(d.s))} s ${d.s < 0 ? 'por delante' : 'por detrás'}`,
      rate === undefined ? '' : rate >= 0 ? `tu piloto es ${dec(rate, 2)} s por vuelta más rápido` : `es ${dec(-rate, 2)} s por vuelta más rápido que tu piloto`, c.last > 0 ? `última ${time(c.last)}` : '', c.best > 0 ? `mejor ${time(c.best)}` : '', c.tyre ? `goma ${c.tyre}` : '', c.wear?.length === 4 ? `desgaste: le queda ${Math.round(Math.min(...c.wear))} %` : '', (c.fuel ?? -1) >= 0 ? `${Math.round(c.fuel!)} L` : '', c.stops === undefined ? '' : `${c.stops} paradas`, c.pit ? 'en boxes ahora' : '']
    return `P${mine.indexOf(c) + 1}: ${bits.filter(Boolean).join(', ')}.`
  }
  // lo que ya se calcula para contestar por la radio, tal cual
  const facts = ['que posicion', 'cuanto queda', 'cuantos puestos he ganado', 'cuando paro', 'si paro ahora donde salgo', 'cuanta gasolina', 'cuanto me duran las gomas', 'vuelta ideal', 'que ritmo', 'cuando pillo al de delante', 'me pilla el de detras', 'trafico', 'que bandera', 'sanciones', 'limites', 'llueve'].map((q) => raceAnswer(q, w)?.text).filter((x) => x !== undefined).map((x) => hideNames(x, w))
  const i = mine.indexOf(me), rows = mine.filter((_, k) => k < 3 || Math.abs(k - i) <= 4).map(row)
  return [`Sesión: ${s?.race ? 'carrera' : s?.kind === 'quali' ? 'clasificación' : 'entrenamientos'}, ${g.cars.length} coches.`, `Clasificación de su clase:\n${rows.join('\n')}`, ...facts].join('\n')
}
