// Lo que sale de seguir la sesión vuelta a vuelta: a quién pillas y quién te pilla, en qué puesto sales si paras, cuánto aguanta la goma
// y, de todo ello, lo más importante ahora mismo. Con lo que manda cualquier juego; lo que no se puede medir, no se dice.
import { fmtLapTime } from '../domain/lapTime'
import { classOf } from '../domain/results'
import { dec } from '../lib/format'
import type { Near } from './around'
import type { CarData } from './carInfo'
import { apart, type Live, type LiveCar } from './live'
import { heatOf, tyreWindowFor } from './tyreWindow'

const WHEELS = ['delantera izquierda', 'delantera derecha', 'trasera izquierda', 'trasera derecha']
/** Por debajo de esto la goma ya va mal (el rojo de la pantalla). */
export const WORN = 60
const KEEP = 60 // vueltas que se recuerdan de cada coche
const TREND = 4 // vueltas con las que se mide el ritmo de uno contra otro

export interface Mark { n: number; /** 0 = sin tiempo: el juego la anuló (al salirte de la pista) o aún no lo ha dado */ ms: number; at: number; /** cuándo cruzó la meta (s, reloj de la sesión), si el juego lo dice */ end?: number; /** pasó por boxes en esa vuelta */ pit: boolean; wear?: number[]; fuel?: number; energy?: number | null }
interface Trail { /** vacío: no se sabe */ name: string; from?: number; n: number; pit: boolean; laps: Mark[] }

export interface Rival {
  id: number; place: number; clsPlace: number; name: string; tyre: string; stops?: number; pit: boolean; last: number; best: number
  /** en carrera, segundos hasta él; en prácticas y qualy, lo que separa vuestras mejores vueltas */
  gap?: number
  /** vueltas enteras de diferencia */
  laps?: number
  /** segundos por vuelta que le ganas (negativo: te los gana él) */
  rate?: number
  /** vueltas hasta juntaros, si vais a ello y es antes de la meta */
  meet?: number
  /** la diferencia al acabar cada una de las últimas vueltas, de la más antigua a la de ahora */
  trail: number[]
}
export interface RaceView {
  /** puestos ganados desde la salida */
  gained?: number
  laps: { n: number; ms: number; pit: boolean }[]
  ahead?: Rival
  behind?: Rival
  /** vueltas que te quedan de carrera */
  toGo?: number
  /** por muy poco puede haber una vuelta más */
  more?: true
  /** la parte de la vuelta en curso que ya has hecho (0 a 1), en los juegos que lo dicen */
  done?: number
  /** si paras ahora: lo que se pierde (mediana de las paradas vistas en esta carrera) y dónde sales */
  stop?: { loss: number; seen: number; place: number; clsPlace: number; ahead?: string; behind?: string }
  /** la rueda que antes se acaba: lo que baja por vuelta y la última vuelta en que sigue bien */
  tyre?: { wheel: number; perLap: number; until?: number }
  /** vueltas que le quedan a cada rueda hasta bajar de ahí; sin dato si esa rueda no se gasta */
  wheels?: (number | undefined)[]
  /** litros de tu última vuelta, y los de una normal */
  used?: number
  burn?: number
  /** energía virtual (%) por vuelta, en las últimas a ritmo, y la de la última */
  energy?: { perLap: number; used?: number }
  /** por coche: segundos por vuelta que le ganas (negativo: es más rápido que tú), solo en tu clase; y puestos ganados desde la salida */
  rates?: Record<number, number>
  moves?: Record<number, number>
  /** tus tres mejores sectores juntos, y dónde pierdes más con el mejor de tu clase */
  ideal?: { ms: number; sector?: number; loss?: number }
}

const median = (v: number[]): number => {
  const a = [...v].sort((x, y) => x - y), m = a.length >> 1
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2
}
export const out = (c: LiveCar) => c.fin === 2 || c.fin === 3
/** El ritmo de tu mejor vuelta: con el de una última vuelta lenta parecería que quedan menos por dar. La primera sale desde parado y la segunda va en el pelotón: mejor lo que calcula el juego. */
export const lapMsOf = (c?: LiveCar): number => {
  if (!c) return 0
  const est = c.est ?? 0
  return c.best > 0 && !(c.laps < 3 && est > 0 && est < c.best) ? c.best : est || Math.max(0, c.last)
}

/**
 * Vueltas que te quedan de carrera, contando la que estás dando. Por tiempo, la carrera acaba cuando el líder cruza la meta con
 * el reloj a cero, y tú en cuanto la cruces después de él. `pace`: a cuánto rueda de verdad cada coche, si ya se sabe.
 */
export function lapsToGo(live?: Live, pace: (c: LiveCar) => number | undefined = () => undefined): number | undefined {
  const s = live?.session, me = live?.cars.find((c) => c.me), lap = (c: LiveCar) => (pace(c) ?? lapMsOf(c)) / 1000, ms = me ? lap(me) : 0
  if (!s?.race) return undefined
  if (s.left >= 0 && ms > 0) {
    if (me!.fin === 1) return 0
    const lead = live!.cars.find((c) => !out(c) && lap(c) > 0) ?? me!, rest = (c: LiveCar) => (1 - c.on!) * lap(c)
    if (lead.fin === 1) return 1
    if (typeof me!.on !== 'number' || typeof lead.on !== 'number') return s.left > 0 ? Math.ceil(s.left / ms) + 1 : 1
    const end = rest(lead) + Math.max(0, Math.floor((s.left - rest(lead)) / lap(lead)) + 1) * lap(lead)
    return Math.max(0, Math.ceil((end - rest(me!)) / ms - 1e-6)) + 1
  }
  return s.left < 0 && s.laps && me ? Math.max(0, s.laps - me.laps) : undefined
}

/** Lo que duró de verdad cada vuelta (ms), también las anuladas: gastan goma y gasolina, y hacen perder o ganar tiempo, como las demás. */
const timed = (t?: Trail): (Mark & { took: number })[] => (t?.laps ?? []).map((m, i, all) => {
  const p = all[i - 1]?.n === m.n - 1 ? all[i - 1] : undefined
  return { ...m, took: m.ms > 0 ? m.ms : !p ? 0 : m.end && p.end ? (m.end - p.end) * 1000 : m.at - p.at }
})
/** Vueltas a ritmo: ni la de salida ni las de boxes, ni las que se fueron por un trompo o un tapón. */
function clean(t?: Trail): (Mark & { took: number })[] {
  const laps = timed(t).filter((m, i, all) => m.n > 1 && m.took > 0 && !m.pit && !all[i - 1]?.pit)
  if (!laps.length) return []
  const each = laps.map((m) => m.took), best = Math.min(...each), limit = Math.min(best * 1.07, laps.length > 2 ? median(each) * 1.03 : Infinity)
  return laps.filter((m) => m.took <= limit)
}

export interface SavedRace { session: string; left: number; at: number; trails: [number, Trail][] }
/** `kept`: lo que devolvió `save`, para seguir la carrera por donde iba si se reabre la app. */
export function createRaceLog(kept?: SavedRace | null) {
  const back = Array.isArray(kept?.trails) && kept.trails.every((t) => Array.isArray(t?.[1]?.laps)) ? kept : undefined
  let trails = new Map<number, Trail>(back && structuredClone(back.trails))
  let session = back?.session ?? '', left = back?.left ?? -1, live: Live | undefined

  /** Lo que pierde un coche al parar: sus vueltas de entrada y salida contra las que hace a ritmo. */
  function stops(): number[] {
    const found: number[] = []
    for (const t of trails.values()) {
      const pace = clean(t)
      if (pace.length < 2) continue
      const usual = median(pace.map((m) => m.took)), laps = timed(t)
      for (let i = 0; i < laps.length; i++) {
        if (!laps[i].pit) continue
        let j = i
        while (laps[j + 1]?.pit) j++
        const lost = (laps.slice(i, j + 1).reduce((a, m) => a + m.took, 0) - usual * (j - i + 1)) / 1000
        // solo paradas enteras: vista la vuelta de después, y con todas sus vueltas cronometradas
        if (j + 1 < laps.length && laps[i].n > 1 && laps.slice(i, j + 1).every((m) => m.took > 0) && lost > 8 && lost < 110) found.push(lost) // más que eso es una reparación, no una parada
        i = j
      }
    }
    return found
  }

  /** Segundos que `b` va por detrás de `a`; si el juego no los da, por cuándo cruzó cada uno la meta. */
  function gapOf(a: LiveCar, b: LiveCar): { gap?: number; laps?: number } {
    const { s, laps } = apart(a, b)
    if (laps && laps > 0) return { laps }
    if (s !== undefined) return { gap: Math.max(0, s) }
    const theirs = trails.get(b.id)?.laps ?? [], mine = trails.get(a.id)?.laps ?? []
    const last = [...theirs].reverse().find((m) => mine.some((o) => o.n === m.n))
    const at = last && mine.find((o) => o.n === last.n)!.at
    return last && last.at >= at! ? { gap: (last.at - at!) / 1000 } : {}
  }

  /** Segundos por vuelta que le ganas a `c`, medidos en las últimas vueltas limpias que habéis dado los dos. */
  function rateOf(me: LiveCar, c: LiveCar): number | undefined {
    const other = new Map(clean(trails.get(c.id)).map((m) => [m.n, m.took]))
    const diffs = clean(trails.get(me.id)).filter((m) => other.has(m.n)).slice(-TREND).map((m) => (other.get(m.n)! - m.took) / 1000)
    return diffs.length >= 2 ? Math.round(median(diffs) * 100) / 100 : undefined
  }

  function rival(me: LiveCar, c: LiveCar, front: boolean, race: boolean, clsPlace: number): Rival {
    const base = { id: c.id, place: c.place, clsPlace, name: c.name, tyre: c.tyre, stops: c.stops, pit: c.pit, last: c.last, best: c.best }
    if (!race) return { ...base, gap: c.best > 0 && me.best > 0 ? Math.abs(c.best - me.best) / 1000 : undefined, trail: [] }
    const { gap, laps } = front ? gapOf(c, me) : gapOf(me, c)
    const mine = timed(trails.get(me.id)), theirs = timed(trails.get(c.id))
    const rate = rateOf(me, c)
    const closing = rate === undefined ? 0 : front ? rate : -rate
    const meet = gap !== undefined && gap > 1 && closing >= 0.05 ? Math.ceil((gap - 1) / closing - 1e-6) : undefined // a menos de un segundo ya hay pelea
    // hacia atrás desde la de ahora: lo que os separaba al cruzar la meta o, si el juego no dice cuándo, lo que sale de los tiempos de cada vuelta
    const trail = gap === undefined ? [] : [gap]
    for (let i = mine.length - 1; trail.length && trail.length < 9 && i > 0; i--) {
      const m = mine[i], o = theirs.find((x) => x.n === m.n), p = mine[i - 1], q = theirs.find((x) => x.n === p.n)
      if (!o || !q || m.took <= 0 || o.took <= 0) break
      const before = p.end && q.end ? (front ? p.end - q.end : q.end - p.end) : trail[0] + (front ? o.took - m.took : m.took - o.took) / 1000
      if (before < 0) break // antes iba al revés: os habéis adelantado
      trail.unshift(before)
    }
    return { ...base, gap, laps, rate, meet, trail: trail.length > 2 ? trail : [] }
  }

  return {
    /** Con cada clasificación que llega; `car`, lo que marca tu coche. */
    feed(next: Live, car?: CarData): void {
      const me = next.cars.find((c) => c.me)
      const key = `${next.game}|${next.track}|${next.session?.kind ?? next.kind ?? ''}`
      const mine = me && trails.get(me.id)
      const time = next.session?.left ?? -1
      // otra sesión, la misma desde el principio, o (al reabrir la app) otra igual: al reloj le falta más de lo que ha pasado
      if (key !== session || (mine && me.laps < mine.n) || (left >= 0 && time > left + 5) || (!live && back && left >= 0 && left - time > (next.at - back.at) / 1000 + 30)) trails = new Map()
      session = key
      left = time
      live = next
      const started = (next.session?.phase ?? 5) >= 5
      for (const c of next.cars) {
        let t = trails.get(c.id)
        if (!t || (t.name && t.name !== c.name)) trails.set(c.id, (t = { name: c.name, n: c.laps, pit: false, laps: [] }))
        t.name = c.name
        if (c.laps === 0 && c.place > 0 && (!started || t.from === undefined)) t.from = c.place
        t.pit ||= c.pit
        if (c.laps > t.n) {
          t.laps = [...t.laps, { n: c.laps, ms: 0, at: next.at, ...(c.start && c.start > 0 ? { end: c.start } : {}), pit: t.pit, ...(c.me && car ? { wear: car.wear, fuel: car.fuel, energy: car.energy } : {}) }].slice(-KEEP)
          t.n = c.laps
          t.pit = c.pit
        }
        const newest = t.laps.at(-1)
        if (newest) newest.ms = Math.max(0, c.last) // hay juegos que dan el tiempo un poco después de cruzar la meta
      }
    },

    /** Para guardarlo: sin mi nombre, que el juego puede dar el real. */
    save: (): SavedRace => ({ session, left, at: live?.at ?? 0, trails: [...trails].map(([id, t]) => [id, live?.cars.find((c) => c.id === id)?.me ? { ...t, name: '' } : t]) }),

    view(): RaceView {
      const cars = live?.cars ?? [], me = cars.find((c) => c.me), race = live?.session?.race ?? live?.kind === 'race'
      const mine = me && trails.get(me.id)
      const pace = (c: LiveCar) => { const run = clean(trails.get(c.id)).slice(-TREND).map((m) => m.took); return run.length > 1 ? median(run) : undefined }
      const view: RaceView = { laps: (mine?.laps ?? []).slice(-12).map(({ n, ms, pit }) => ({ n, ms, pit })), toGo: lapsToGo(live, pace), done: typeof me?.on === 'number' ? Math.min(1, Math.max(0, me.on)) : undefined }
      if (!me) return view
      // el ritmo cambia hasta un 1 % de aquí a la meta: si con eso ya cabe otra vuelta, mejor saberlo
      const s = live?.session
      if (view.toGo && s && s.left > 0 && lapsToGo({ ...live!, session: { ...s, left: s.left * 1.01 + 1 } }, pace)! > view.toGo) view.more = true
      if (view.toGo === 0) view.done = undefined // la vuelta de vuelta a boxes ya no cuenta
      const cls = classOf(me.cls).key, same = cars.filter((c) => classOf(c.cls).key === cls && (c.me || !out(c))), at = same.indexOf(me)
      const near = (i: number, front: boolean) => (same[i] ? rival(me, same[i], front, race, i + 1) : undefined)
      view.ahead = near(at - 1, true)
      view.behind = near(at + 1, false)
      for (const r of [view.ahead, view.behind]) if (r?.meet && r.meet > (view.toGo ?? Infinity)) r.meet = undefined // la carrera se acaba antes
      if (race && mine?.from && me.place) view.gained = mine.from - me.place

      if (race) {
        view.rates = {}
        view.moves = {}
        for (const c of cars) {
          const from = trails.get(c.id)?.from, rate = !c.me && same.includes(c) ? rateOf(me, c) : undefined
          if (rate !== undefined) view.rates[c.id] = rate
          if (from && c.place) view.moves[c.id] = from - c.place
        }
      }
      const [before, now] = (mine?.laps ?? []).slice(-2)
      if (now?.n === before?.n + 1 && before.fuel! > now.fuel!) view.used = before.fuel! - now.fuel! // si ha subido es que has repostado
      const spend = (of: 'energy' | 'fuel') => (mine?.laps ?? []).flatMap((m, i, all) => (i && !m.pit && all[i - 1].n === m.n - 1 && all[i - 1][of]! > m[of]! ? [{ n: m.n, v: all[i - 1][of]! - m[of]! }] : [])).slice(-TREND)
      const spent = spend('energy'), litres = spend('fuel')
      if (litres.length) view.burn = median(litres.map((x) => x.v))
      if (spent.length) view.energy = { perLap: median(spent.map((x) => x.v)), used: spent.at(-1)!.n === now.n ? spent.at(-1)!.v : undefined }

      const lost = race ? stops() : []
      if (lost.length && me.gap !== undefined && !me.pit) {
        const loss = median(lost), total = (c: LiveCar) => { const d = c.me ? { s: 0 } : apart(me, c); return d.s ?? ((d.laps ?? 0) * lapMsOf(me)) / 1000 }
        const others = cars.filter((c) => !c.me && !out(c) && c.gap !== undefined)
        const front = others.filter((c) => c.place < me.place || total(c) < loss), back = others.filter((c) => !front.includes(c))
        view.stop = { loss, seen: lost.length, place: front.length + 1, clsPlace: front.filter((c) => classOf(c.cls).key === cls).length + 1, ahead: front.at(-1)?.name, behind: back[0]?.name }
      }

      const worn = (mine?.laps ?? []).filter((m) => m.wear?.length === 4 && m.wear.every((w) => w > 0 && w <= 100))
      let since = worn.length - 1
      while (since > 0 && worn[since - 1].wear!.every((w, i) => w >= worn[since].wear![i] - 0.5)) since-- // hasta el último cambio de ruedas
      const run = worn.slice(since), span = run.length ? run.at(-1)!.n - run[0].n : 0
      if (span >= 2) {
        const each = run[0].wear!.map((w, i) => ({ wheel: i, perLap: (w - run.at(-1)!.wear![i]) / span, now: run.at(-1)!.wear![i] }))
        view.wheels = each.map((w) => (w.perLap > 0.02 ? Math.max(0, Math.floor((w.now - WORN) / w.perLap + 1e-6)) : undefined))
        const first = each.filter((w) => w.perLap > 0.02).sort((a, b) => (a.now - WORN) / a.perLap - (b.now - WORN) / b.perLap)[0]
        if (first) view.tyre = { wheel: first.wheel, perLap: first.perLap, until: first.now > WORN ? run.at(-1)!.n + view.wheels[first.wheel]! : undefined }
      }

      const own = me.own ?? []
      if (own.length === 3 && own.every((t) => t > 0)) {
        const lose = own.map((t, i) => t - Math.min(...same.map((c) => c.own?.[i] ?? 0).filter((x) => x > 0)))
        const most = lose.indexOf(Math.max(...lose))
        view.ideal = { ms: own.reduce((a, b) => a + b, 0), ...(lose[most] > 0 ? { sector: most + 1, loss: lose[most] / 1000 } : {}) }
      }
      return view
    },
  }
}

/** Lo que te obliga a parar: la gasolina o, en los coches que la llevan, la energía virtual si se acaba antes. */
export interface Supply { energy: boolean; have: number; tank?: number; laps?: number; unit: 'L' | '%' }
export function supply(car: CarData, fuelLaps: number | undefined, race: RaceView): Supply {
  const laps = car.energy && race.energy ? car.energy / race.energy.perLap : undefined
  return laps !== undefined && laps < (fuelLaps ?? Infinity) + 0.5 // a la par manda la energía: así no van cambiando
    ? { energy: true, have: car.energy!, tank: 100, laps, unit: '%' } : { energy: false, have: car.fuel, tank: car.tank, laps: fuelLaps, unit: 'L' }
}
export interface FuelPlan {
  perLap: number
  /** paradas que faltan, y entre qué vueltas cabe la siguiente: antes no llegarías a meta sin otra más, después te quedas tirado */
  stops: number; from: number; to: number
  /** litros que faltan hasta la meta */
  add: number
  /** lo que habría que gastar por vuelta para ahorrarse una parada, si es algo que se puede hacer corriendo */
  save?: number
}
/** Lo que queda de carrera, contado en gasolina. `lap`: vueltas que llevas. */
/** `toGo` cuenta la vuelta en curso entera; `done`, lo que ya llevas de ella: esa gasolina ya está gastada. */
export function fuelPlan(o: { litres: number; tank?: number; laps: number; toGo: number; lap: number; done?: number }): FuelPlan {
  const { litres, laps, lap, done = 0 } = o, toGo = o.toGo - done, perLap = litres / laps, finish = lap + o.toGo, to = lap + Math.floor(done + laps)
  const tank = o.tank && o.tank > 0 ? o.tank : Infinity, full = Math.max(1, Math.floor(tank / perLap))
  if (laps >= toGo) return { perLap, stops: 0, from: finish, to: finish, add: 0 }
  const stops = Math.max(1, Math.ceil((finish - to) / full))
  const need = (litres + (stops > 1 ? tank * (stops - 1) : 0)) / toGo
  return { perLap, stops, from: Math.max(lap, finish - full * stops), to, add: Math.ceil((toGo - laps) * perLap), save: need >= perLap * 0.85 ? need : undefined } // ahorrar más de un 15 % ya no es correr
}

export interface Advice { tone: 'bad' | 'warn' | 'good'; title: string; text: string }
export interface Shown { shown?: Advice; next?: string; since: number }
const HOLD_MS = 2500
const kind = (a?: Advice) => a?.title.replace(/[\d.,:]+/g, '#').replace('vueltas', 'vuelta') ?? ''
const weight = (a?: Advice) => (a ? { good: 1, warn: 2, bad: 3 }[a.tone] : 0)
/** El aviso que se enseña: uno más grave entra al momento; uno igual o menor espera a durar, para que no vayan parpadeando. */
export function settle(s: Shown | undefined, a: Advice | undefined, now: number): Shown {
  const k = kind(a)
  if (!s?.shown || k === kind(s.shown) || weight(a) > weight(s.shown)) return { shown: a, since: now }
  if (s.next !== k) return { shown: s.shown, next: k, since: now }
  return now - s.since >= HOLD_MS ? { shown: a, since: now } : s
}
/** «A. Vidal» para que quepa. */
export const shortName = (name: string): string => { const p = name.trim().split(/\s+/); return p.length > 1 ? `${p[0][0]}. ${p.slice(1).join(' ')}` : name }
const laps = (n: number) => { const t = dec(n).replace(',0', ''); return `${t} ${t === '1' ? 'vuelta' : 'vueltas'}` }

/** Lo más importante que tienes que saber o hacer ahora: primero lo que te deja tirado, luego lo que te cuesta el puesto. */
export function adviceFor(s: { live?: Live; car?: CarData; fuelLaps?: number; race: RaceView; near?: { behind: Near[] } }): Advice | undefined {
  const { live, car, race } = s, me = live?.cars.find((c) => c.me), racing = race.toGo !== undefined
  const flat = car?.flat?.findIndex((f) => f > 0) ?? -1
  if (flat >= 0) return { tone: 'bad', title: car!.flat![flat] === 2 ? 'Rueda arrancada' : 'Pinchazo', text: `Entra a boxes: ${WHEELS[flat]}` }
  const pen = live?.session?.pen ?? 0
  if (racing && pen > 0) return { tone: 'bad', title: pen > 1 ? `${pen} sanciones` : 'Sanción', text: `Entra en boxes a cumplir${pen > 1 ? 'las' : 'la'}` }
  if (car?.hot) return { tone: 'bad', title: 'Motor muy caliente', text: 'Levanta un poco y sal del rebufo' }
  const has = car && supply(car, s.fuelLaps, race), fuelLaps = has?.laps, what = has?.energy ? 'energía' : 'gasolina'
  const short = racing && fuelLaps !== undefined ? race.toGo! - (race.done ?? 0) - fuelLaps : undefined
  const plan = racing && has && fuelLaps ? fuelPlan({ litres: has.have, tank: has.tank, laps: fuelLaps, toGo: race.toGo!, lap: me?.laps ?? 0, done: race.done }) : undefined
  const add = Math.ceil((plan?.add ?? 0) + (race.more && plan ? plan.perLap : 0)), tank = has?.tank && has.tank > 0 ? has.tank : Infinity, fillUp = has?.energy ? 'Carga toda la energía' : 'Llena el depósito'
  if (me?.pit && racing && short !== undefined) return short > 0 ? add > tank - has!.have ? { tone: 'warn', title: fillUp, text: 'Tendrás que volver a parar antes de la meta' } : { tone: 'warn', title: `Echa ${add} ${has!.unit}`, text: race.more ? 'Para llegar a meta, con una vuelta de más por si acaso' : 'Lo justo para llegar a meta' } : { tone: 'good', title: 'No repostes', text: 'Llegas a meta con lo que llevas' }
  if (fuelLaps !== undefined && !me?.pit && (short === undefined || short > 0)) {
    if (fuelLaps < 1.3) return { tone: 'bad', title: 'Entra a boxes', text: `Te queda ${what} para ${laps(fuelLaps)}` }
    if (fuelLaps < 3) return { tone: 'warn', title: `Para en ${laps(Math.floor(fuelLaps))}`, text: `Te queda ${what} para ${laps(fuelLaps)}` }
  }
  const hurt = car?.damage?.length === 5 ? Math.max(...car.damage.filter((d) => d < 1000)) : 0
  if (hurt >= 40) return { tone: 'bad', title: 'Coche dañado', text: `${['Delante', 'Detrás', 'Lado izquierdo', 'Lado derecho', 'Centro'][car!.damage.indexOf(hurt)]}, al ${Math.round(hurt)} %` }
  if (me?.pit) return undefined
  if (car?.core?.length === 4 && car.core.every((t) => t > 5)) {
    const w = tyreWindowFor(live?.game, `${me?.cls ?? ''} ${car.car ?? ''}`), heat = car.core.map((t) => heatOf(t, w)), hot = heat.indexOf('hot')
    if (hot >= 0) return { tone: 'warn', title: 'Goma muy caliente', text: `Afloja un poco: ${WHEELS[hot]} a ${Math.round(car.core[hot])}°` }
    if (heat.every((h) => h === 'cold')) return { tone: 'warn', title: 'Goma fría', text: 'Frena antes hasta que coja temperatura' }
  }
  // el tráfico más rápido llega antes de que lo veas en el espejo
  const fast = s.near?.behind.find((n) => n.faster && n.s !== undefined && n.s > -4)
  if (fast) return { tone: 'warn', title: `${classOf(fast.car.cls).label || 'Coche más rápido'} a ${dec(-fast.s!)} s`, text: 'Llega por detrás: mantén tu línea y deja que pase' }
  const { ahead, behind } = race
  const { cuts = 0, cutsMax = 0, rain = 0, wet = 0 } = live?.session ?? {}
  if (racing && cuts < cutsMax && cuts >= cutsMax - 1 && cuts > 0) return { tone: 'warn', title: 'No te salgas más', text: `Límites de pista: ${dec(cuts, 2)} de ${dec(cutsMax)} puntos para la sanción` }
  // en la parrilla todos están a menos de un segundo: aún no ataca nadie
  if (racing && ((me?.laps ?? 1) > 0 || (race.done ?? 0) > 0.05)) {
    const soon = (r?: Rival) => (r?.meet !== undefined && !r.pit && r.meet <= Math.min(15, race.toGo!) ? r.meet : undefined)
    if (behind && !behind.pit && behind.gap !== undefined && behind.gap < 1) return { tone: 'warn', title: 'Te atacan', text: `${shortName(behind.name)} a ${dec(behind.gap)} s por detrás` }
    if (ahead && !ahead.pit && ahead.gap !== undefined && ahead.gap < 1) return { tone: 'good', title: 'Lo tienes a tiro', text: `${shortName(ahead.name)} a ${dec(ahead.gap)} s` }
    if (soon(behind)) return { tone: 'warn', title: `Te pillan en ${laps(behind!.meet!)}`, text: `${shortName(behind!.name)} va ${dec(-behind!.rate!, 2)} s más rápido` }
    if (soon(ahead)) return { tone: 'good', title: `Lo pillas en ${laps(ahead!.meet!)}`, text: `Le ganas ${dec(ahead!.rate!, 2)} s por vuelta a ${shortName(ahead!.name)}` }
    if (rain > 0 && me?.tyre && !/wet|rain|lluv|inter/i.test(me.tyre)) return { tone: 'warn', title: 'Está lloviendo', text: `Llevas goma de seco y la trazada está al ${wet} % de agua` }
    if (plan?.stops && me) {
      const fill = plan.stops > 1 ? fillUp[0].toLowerCase() + fillUp.slice(1) : `echa ${add} ${has!.unit}`
      if (plan.save) return { tone: 'good', title: `Ahorra a ${dec(plan.save, 2)} ${has!.unit}`, text: plan.stops > 1 ? 'Por vuelta, y te quitas una parada' : 'Por vuelta, y llegas a meta sin parar' }
      return me.laps < plan.from ? { tone: 'good', title: plan.from === plan.to ? `Para en la vuelta ${plan.to}` : `Para entre la ${plan.from} y la ${plan.to}`, text: fill[0].toUpperCase() + fill.slice(1) } : { tone: 'warn', title: 'Ya puedes parar', text: `Hasta la vuelta ${plan.to}, y ${fill}` }
    }
    if (short !== undefined && race.more && short > -1) return { tone: 'warn', title: 'Puede haber una vuelta más', text: `Te faltaría ${what} para ${laps(short + 1)}: ahorra un poco` }
    if (short !== undefined) return { tone: 'good', title: 'Llegas a meta', text: `Te sobra ${what} para ${laps(-short)}` }
    return undefined
  }
  const { ideal } = race
  if (ideal && me && me.best - ideal.ms > 20) return { tone: 'good', title: `Puedes bajar a ${fmtLapTime(ideal.ms)}`, text: ideal.sector ? `En el sector ${ideal.sector} pierdes ${dec(ideal.loss!, 2)} s` : 'Juntando tus mejores sectores' }
  return undefined
}
