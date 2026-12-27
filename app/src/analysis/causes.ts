// Por qué se va el tiempo en cada curva y en la recta que le sigue: cada causa sale de una medida (frenada, pedales, trazada, marcha, ruedas que
// bloquean o patinan…) y lleva lo que has hecho, por qué cuesta y cómo arreglarlo.
import { fmtSec } from '../lib/format'
import { insightOf, lossBetween, pairCorners, PHASE_NAME, type Corner, type CornerInsight, type PhaseName } from './corners'
import { gForces } from './channels'
import { balance, gripBySpeed } from './handling'
import { lineOffsets } from './lapBrief'
import type { LapProfile } from './profile'
import type { LapTrace } from '../domain/types'
import { WHEEL } from './driveWatch'

export const MAX_LENGTH_GAP = 0.04 // dos vueltas con más diferencia de longitud no son el mismo trazado
const MAX_CORNER_MS = 4000 // una curva no pierde ni gana tanto sin un trompo o una parada: es un salto de tiempo en los datos

interface Shape {
  /** metros entre el vértice y donde sueltas el freno: positivo, sigues frenando pasado el vértice */
  releaseM: number
  /** metros sin gas ni freno entre soltar el freno y volver a pisar el gas */
  coastM: number
  /** metros desde que tocas el freno hasta que aprietas casi todo lo que vas a apretar */
  buildM: number
  /** metro de la vuelta en el que vuelve el gas para quedarse */
  gasOnM?: number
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
  const peak = Math.max(...p.brake.slice(c.brakeStart, c.apex + 1))
  const built = p.brake.findIndex((b, i) => i >= c.brakeStart && b >= peak * 0.9)
  const on = p.gas.findIndex((g, i) => i > Math.max(c.brakeStart, last) && g >= 0.2 && (p.gas[i + 1] ?? 0) >= 0.2)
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
    buildM: peak >= 0.3 ? (built - c.brakeStart) * p.step : 0,
    gasOnM: on >= 0 && on <= c.end ? on * p.step : undefined,
    fullGasM: full >= 0 && full <= c.end + 40 ? (full - c.apex) * p.step : undefined,
    gasDips: dips,
    steerFixes: fixes,
    gear: p.gear[c.apex],
    balance: near.length ? near.reduce((a, b) => a + b, 0) / near.length : 0,
  }
}

export type FaultType =
  | 'frenada tardía que no compensa' | 'frenada demasiado pronto' | 'frenada tímida' | 'freno que tarda en apretar' | 'rueda bloqueada'
  | 'freno soltado de golpe' | 'tramo sin pedales' | 'entrada pasada de velocidad' | 'entrada poco abierta'
  | 'velocidad mínima demasiado pronto' | 'velocidad mínima demasiado tarde' | 'vértice demasiado prudente' | 'lejos del vértice' | 'subviraje' | 'sobreviraje'
  | 'marcha larga' | 'marcha corta' | 'gas demasiado pronto' | 'gas a fondo tarde' | 'rueda que patina' | 'gas a trompicones' | 'correcciones de volante'
  | 'salida sin usar toda la pista' | 'fuera de la pista' | 'salida lenta'
  | 'gas levantado en la recta' | 'arrastras la salida' | 'cambias demasiado pronto' | 'cambias demasiado tarde' | 'menos velocidad punta' | 'algo más lento'
  | 'trompo o parada' | 'frenas de más' | `más lento en ${string}`

export interface Fault {
  /** curva donde ocurre */
  n: number
  type: FaultType
  phase: PhaseName | 'straight'
  /** lo que has hecho, con números */
  said: string
  /** por qué eso cuesta tiempo */
  why: string
  /** qué hacer */
  fix: string
}

/** Con qué se compara: cómo llamarlo, si es el mismo coche (marchas y revoluciones) y si se conocen sus pedales. */
export interface CauseOptions { name?: string; sameCar?: boolean; pedals?: boolean }

const n0 = (v: number) => String(Math.round(Math.abs(v)))
const n1 = (v: number) => Math.abs(v).toFixed(1).replace('.', ',')
const LINE_M = 1.2 // menos diferencia de trazada que esto es ruido

/** El tramo más largo de `from` a `to` en el que se cumple algo. */
function longest(from: number, to: number, ok: (i: number) => boolean): { from: number; n: number } {
  let best = { from, n: 0 }, start = from
  for (let i = from; i <= to + 1; i++) {
    if (i <= to && ok(i)) continue
    if (i - start > best.n) best = { from: start, n: i - start }
    start = i + 1
  }
  return best
}

/** Agarre que usas en el vértice frente al que este mismo coche ha dado a esa velocidad. Undefined si no hay con qué medirlo. */
function gripLeft(p: LapProfile, q: LapProfile, c: Corner): { used: number; has: number } | undefined {
  const { lat, lon } = gForces(p), from = Math.max(0, c.apex - 3), to = Math.min(p.speed.length, c.apex + 4)
  const used = lat.slice(from, to).reduce((s, g, k) => s + Math.hypot(g, lon[from + k]), 0) / (to - from)
  const has = Math.max(0, ...[p, q].flatMap((v) => gripBySpeed(v)).filter((b) => Math.abs(b.kmh - p.speed[c.apex]) <= 10).map((b) => b.g))
  return used > 0.3 && has < 6 && used < has * 0.9 ? { used, has } : undefined
}

/** Los errores concretos de una curva frente a la referencia. */
function faults(i: CornerInsight, c: Corner, rc: Corner, p: LapProfile, q: LapProfile, lap: Shape, ref: Shape, o: Required<CauseOptions>): Fault[] {
  if (!i.ref) return []
  const out: Fault[] = []
  const add = (type: FaultType, phase: PhaseName, said: string, why: string, fix: string) => out.push({ n: i.n, type, phase, said, why, fix })
  const inRef = `en ${o.name}`
  const brakeDiff = i.lap.brakeStartM - i.ref.brakeStartM // + = frenas más tarde
  const peakDiff = Math.round((i.lap.brakePeak - i.ref.brakePeak) * 100)
  const entryDiff = i.lap.entrySpeed - i.ref.entrySpeed
  const apexDiff = i.lap.apexSpeed - i.ref.apexSpeed
  const exitDiff = i.lap.exitSpeed - i.ref.exitSpeed
  const t = i.phases, last = p.speed.length - 1

  // --- frenada
  if (brakeDiff >= 4 && apexDiff <= -3) add('frenada tardía que no compensa', 'braking', `frenaste ${n0(brakeDiff)} m más tarde que ${inRef} y llegaste al vértice a ${n0(i.lap.apexSpeed)} km/h en vez de ${n0(i.ref.apexSpeed)}`,
    'esos metros a fondo dan centésimas, pero obligan a seguir frenando dentro de la curva: el coche no gira, pasas lento por el vértice y sales lento', `frena ${n0(Math.max(4, brakeDiff - 2))} m antes y suelta el freno más progresivo: lo que ganas frenando tarde se pierde en el vértice`)
  // quien llega más rápido tiene que frenar antes: eso no es un error
  else if (brakeDiff <= -5 && t.braking >= 30 && !(entryDiff >= 5 && brakeDiff > -15)) add('frenada demasiado pronto', 'braking', `frenaste ${n0(brakeDiff)} m antes que ${inRef} y perdiste ${fmtSec(t.braking)} s solo en la frenada`,
    `a ${n0(i.ref.entrySpeed)} km/h recorres ${n0(i.ref.entrySpeed / 3.6)} m cada segundo: cada metro que frenas antes lo haces despacio en vez de a fondo`, `retrasa el punto de frenada ${n0(Math.min(-brakeDiff, 10))} m, tantea de poco en poco; la referencia frena ${n0((rc.apex - rc.brakeStart) * q.step)} m antes del vértice`)
  if (o.pedals && peakDiff <= -10 && t.braking >= 30) add('frenada tímida', 'braking', `el pico de freno fue un ${n0(peakDiff)} % menor que ${inRef}: ${n0(i.lap.brakePeak * 100)} % frente a ${n0(i.ref.brakePeak * 100)} %`,
    'a alta velocidad es cuando más agarre y más carga aerodinámica hay: si no aprietas ahí, necesitas más metros para bajar lo mismo', 'pisa el freno más fuerte al principio y suéltalo según pierdes velocidad')
  if (o.pedals && lap.buildM - ref.buildM >= 10 && t.braking >= 30) add('freno que tarda en apretar', 'braking', `tardas ${n0(lap.buildM)} m en llegar a tu máximo de freno; ${inRef} se llega en ${n0(Math.max(q.step, ref.buildM))} m`,
    `a ${n0(i.lap.entrySpeed)} km/h esos metros pasan casi sin frenar, y luego hay que hacerlo dentro de la curva`, 'pisa rápido y firme, sin patada: el máximo tiene que llegar al principio, cuando más carga llevan las ruedas, y desde ahí solo se suelta')
  const lock = longest(c.brakeStart, c.apex, (k) => (p.slip?.[k] ?? 0) <= -25)
  if (lock.n >= 2) {
    const worst = Math.min(...p.slip!.slice(lock.from, lock.from + lock.n)), at = p.slip!.indexOf(worst, lock.from), wheel = p.wheel?.[at] ?? 0
    add('rueda bloqueada', 'braking', `bloqueas la rueda ${WHEEL[wheel]} durante ${lock.n * p.step} m, a ${n0(p.speed[lock.from])} km/h: gira un ${-worst} % menos de lo que avanza el coche`,
      `una rueda bloqueada frena menos que una que gira, ${wheel < 2 ? 'no deja girar' : 'suelta la trasera'} y se come la goma`, `aprieta igual de fuerte al principio, pero empieza a soltar antes de bajar a ${n0(p.speed[lock.from])} km/h: con menos velocidad el coche aguanta menos freno. Si te pasa en más curvas, lleva el reparto de frenada un punto hacia ${wheel < 2 ? 'atrás' : 'delante'}`)
  }

  // --- entrada
  if (o.pedals && lap.releaseM <= ref.releaseM - 20 && apexDiff <= -2 && t.braking + t.entry + t.apex >= 25) add('freno soltado de golpe', 'entry', `sueltas el freno ${n0(lap.releaseM)} m antes del vértice; ${inRef} se arrastra hasta ${ref.releaseM >= 0 ? 'pasado el vértice' : `${n0(ref.releaseM)} m antes`}`,
    'al soltarlo del todo, el peso se va atrás, las ruedas delanteras se quedan sin apoyo y el coche tarda en girar', 'arrastra el freno hasta el giro y suéltalo poco a poco: así el morro sigue cargado y el coche gira')
  if (o.pedals && lap.coastM - ref.coastM >= 15 && t.entry + t.apex >= 20) add('tramo sin pedales', 'entry', `vas ${n0(lap.coastM)} m sin gas ni freno entre soltar el freno y volver al gas (${n0(ref.coastM)} m ${inRef})`,
    'mientras ruedas sin pedales ni frenas ni aceleras: pierdes velocidad sin sacar nada a cambio', 'pasa del freno al gas sin hueco: aunque sea un hilo de gas, el coche no debe ir «a rueda libre»')
  // dónde cae el punto más lento; solo cuenta si se nota en la velocidad, porque en una curva larga y plana el mínimo baila
  const minShift = p.speed[rc.apex] - i.lap.apexSpeed >= 3 ? (c.apex - rc.apex) * p.step : 0
  const grip = o.sameCar ? gripLeft(p, q, c) : undefined
  if (minShift >= 10 && exitDiff <= -2 && t.exit + t.apex >= 25) add('velocidad mínima demasiado tarde', 'apex', `sigues perdiendo velocidad hasta ${n0(minShift)} m más allá que ${inRef}`,
    'el coche aún está frenando o deslizando cuando ya tendría que empujar: toda la salida se retrasa', 'entra algo más despacio o empieza a soltar antes el freno, para que el punto más lento quede en el vértice y desde ahí solo aceleres')
  if (entryDiff >= 8 && apexDiff <= -3) add('entrada pasada de velocidad', 'entry', `entraste ${n0(entryDiff)} km/h más rápido y llegaste al vértice ${n0(apexDiff)} km/h más lento`,
    'con más velocidad de la que admite la curva, el coche se abre y hay que esperar a que vuelva a girar', 'baja la velocidad de entrada: lo que sobra al entrar se paga en el vértice y en la salida')
  else if (minShift <= -12 && apexDiff <= -2 && t.entry + t.apex >= 25) add('velocidad mínima demasiado pronto', 'entry', `llegas a tu velocidad más baja ${n0(minShift)} m antes que ${inRef}, y es ${n0(apexDiff)} km/h más baja`,
    'has terminado de frenar antes de que la curva lo pida: el resto lo haces esperando, con agarre que no usas', 'reparte la frenada: suelta antes la primera parte y arrastra un hilo de freno hasta más adentro, para que el punto más lento quede junto al vértice')
  else if (apexDiff <= -4 && entryDiff <= 0 && t.apex + t.entry >= 25) add('vértice demasiado prudente', 'apex', `ibas ${n0(apexDiff)} km/h más lento en el vértice sin haber entrado más rápido: ${n0(i.lap.apexSpeed)} frente a ${n0(i.ref.apexSpeed)}${grip ? `. Usas ${n1(grip.used)} G donde tu coche ya ha dado ${n1(grip.has)} a esa velocidad` : ''}`,
    'el coche tenía agarre para pasar más rápido, y esa velocidad que falta la arrastras hasta la frenada siguiente', 'confía más en el agarre: suelta el freno antes si hace falta, pero mantén más velocidad en el giro. Sube de 2 en 2 km/h por vuelta')

  // --- trazada
  const [open, near, wide] = lineOffsets(p, q, c) ?? [0, 0, 0]
  if (open >= LINE_M && t.braking + t.entry + t.apex >= 20) add('entrada poco abierta', 'entry', `empiezas la curva ${n1(open)} m más cerca del interior que ${inRef}`,
    'cuanto más cerrado entras, más cerrado es el giro que tiene que hacer el coche, y más despacio hay que hacerlo', 'llega a la frenada pegado al borde de fuera y no gires hasta ver el vértice')
  if (near <= -LINE_M && t.entry + t.apex + t.exit >= 20) add('lejos del vértice', 'apex', `pasas por el vértice ${n1(near)} m más abierto que ${inRef}`,
    'das la curva por fuera: recorres más metros y con menos sitio para abrirte después', entryDiff >= 4 ? 'entra algo más despacio y mira al vértice antes de girar: vas demasiado rápido para cerrar la trazada' : 'mira al vértice antes de girar y lleva ahí la rueda de dentro, pegada al piano')
  if (wide >= LINE_M && t.exit >= 20) add('salida sin usar toda la pista', 'exit', `a la salida te quedas ${n1(wide)} m más cerrado que ${inRef}`,
    'si no dejas que el coche se abra, sigues girando cuando ya podrías ir recto y a fondo', 'abre el volante según das gas y deja que el coche se vaya hasta el borde de fuera')

  // --- vértice
  if (lap.balance >= 40 && lap.balance - ref.balance >= 20) add('subviraje', 'apex', 'en el vértice necesitas bastante más volante del que usa el coche normalmente: las delanteras patinan',
    'girar más el volante cuando el morro ya resbala solo calienta la goma: el coche sigue recto', 'menos entrada de velocidad o menos freno al girar; si pasa en muchas curvas, reglaje (más ala delantera, barra delantera más blanda)')
  else if (lap.balance <= -40 && lap.balance - ref.balance <= -20) add('sobreviraje', 'apex', 'en el vértice haces la curva con mucho menos volante del normal: la trasera se va',
    'para sujetarlo hay que esperar con el gas, y la goma trasera se calienta y aguanta menos', 'menos gas en el vértice y más progresivo; si se repite, reglaje (barra trasera más blanda, más ala trasera)')
  if (o.sameCar && lap.gear > 0 && ref.gear > 0 && lap.gear !== ref.gear && t.apex + t.exit >= 25) {
    if (lap.gear > ref.gear) add('marcha larga', 'exit', `haces el vértice en ${lap.gear}ª y ${inRef} se hace en ${ref.gear}ª`, 'con la marcha larga el motor va por debajo de su zona de fuerza y le cuesta sacar el coche de la curva', `baja a ${ref.gear}ª antes de girar, todavía frenando`)
    else add('marcha corta', 'exit', `haces el vértice en ${lap.gear}ª y ${inRef} se hace en ${ref.gear}ª`, 'con la marcha corta el coche va nervioso, patina con más facilidad y obliga a cambiar en plena salida', `prueba en ${ref.gear}ª: llevarás más velocidad y el gas será más fácil de medir`)
  }

  // --- salida
  const sooner = o.pedals && lap.gasOnM !== undefined && ref.gasOnM !== undefined ? ref.gasOnM - lap.gasOnM : 0
  const rushed = sooner >= 8 && exitDiff <= -2 && t.exit >= 20
  if (rushed) add('gas demasiado pronto', 'exit', `das gas ${n0(sooner)} m antes que ${inRef} y aun así sales ${n0(exitDiff)} km/h más lento`,
    'con el coche todavía girando, la rueda no puede empujar y sujetar a la vez: se abre, y hay que esperar o levantar', 'espera a que el coche apunte a la salida: cuando puedas empezar a abrir el volante, da gas una sola vez y ya no lo sueltes. Si te sobra tiempo esperando, es que has entrado demasiado lento')
  if (o.pedals && !rushed && lap.fullGasM !== undefined && ref.fullGasM !== undefined && lap.fullGasM - ref.fullGasM >= 10 && t.exit >= 30) add('gas a fondo tarde', 'exit', `llegas al gas a fondo ${n0(lap.fullGasM)} m después del vértice; ${inRef}, a ${n0(ref.fullGasM)} m`,
    'cada metro que tardas en ir a fondo es velocidad que te falta durante toda la recta que viene', 'abre el gas antes, aunque sea progresivo: la salida es lo que más arrastras a la recta')
  const spin = longest(c.apex, Math.min(last, c.end + 4), (k) => (p.slip?.[k] ?? 0) >= 15)
  if (spin.n >= 2) {
    const worst = Math.max(...p.slip!.slice(spin.from, spin.from + spin.n)), at = p.slip!.indexOf(worst, spin.from)
    add('rueda que patina', 'exit', `patina la rueda ${WHEEL[p.wheel?.[at] ?? 3]} durante ${spin.n * p.step} m al dar gas en ${p.gear[spin.from]}ª: gira un ${worst} % más de lo que avanza el coche`,
      'la potencia se va en girar la rueda y no en empujar, y la goma se calienta para las curvas siguientes', 'da gas más despacio al principio y con el volante más recto; si aún patina, usa una marcha más larga o sube el control de tracción')
  }
  if (o.pedals && lap.gasDips >= ref.gasDips + 1 && t.exit >= 20) add('gas a trompicones', 'exit', `sueltas el gas ${lap.gasDips} ${lap.gasDips === 1 ? 'vez' : 'veces'} en la salida y lo vuelves a pisar`,
    'cada vez que levantas, el peso va adelante y atrás: pierdes empuje y el coche se descoloca', 'sube el gas de forma continua; si lo sueltas es que el coche patina o llegaste pasado')
  if (lap.steerFixes >= ref.steerFixes + 2) add('correcciones de volante', 'exit', `corriges el volante ${lap.steerFixes} veces después del vértice (${ref.steerFixes} ${inRef})`,
    'mientras corriges no puedes acelerar del todo, y cada golpe de volante frena un poco', 'el coche se te mueve: menos gas al abrir el volante y un solo gesto suave de apertura')
  const off = longest(c.brakeStart, Math.min(last, c.end + 4), (k) => (p.off?.[k] ?? 0) >= 2)
  if (off.n >= 1) add('fuera de la pista', 'exit', `pisas fuera con ${Math.max(...p.off!.slice(off.from, off.from + off.n))} ruedas durante ${off.n * p.step} m, ${off.from < c.apex ? 'antes' : 'después'} del vértice`,
    'fuera del asfalto casi no hay agarre, la goma se ensucia para la curva siguiente y te pueden anular la vuelta', off.from < c.apex ? 'frena antes: llegaste pasado y el coche siguió recto' : 'espera un poco más para ir a fondo: el coche se te abre porque aún está girando')
  if (exitDiff <= -3 && t.exit >= 30 && !out.some((f) => f.phase === 'exit')) add('salida lenta', 'exit', `saliste ${n0(exitDiff)} km/h más lento: ${n0(i.lap.exitSpeed)} frente a ${n0(i.ref.exitSpeed)}`,
    'la velocidad con la que sales es la que llevas al empezar la recta', 'prioriza la salida: entra un poco más despacio si hace falta, para acelerar antes')

  // --- pierde y nada de lo anterior lo explica: se dice dónde y con qué velocidad, sin inventar una causa
  if (!out.length && i.lossMs >= 30) {
    const spans: Record<PhaseName, [number, number]> = { braking: [c.brakeStart, c.brakeEnd], entry: [c.brakeEnd, c.apex], apex: [c.apex - 2, c.apex + 2], exit: [c.apex, c.end] }
    const phase = (Object.keys(t) as PhaseName[]).reduce((a, b) => (t[b] > t[a] ? b : a)), [from, to] = spans[phase]
    // metros entre segundos, no la media de las velocidades: en lo lento se pasa más tiempo, y es lo que cuenta
    const mean = (v: LapProfile) => { const a = Math.max(0, from), b = Math.max(a + 1, Math.min(to, v.t.length - 1)); return ((b - a) * v.step * 3600) / Math.max(1, v.t[b] - v.t[a]) }
    const diff = mean(p) - mean(q)
    if (diff <= -0.2) add(`más lento en ${PHASE_NAME[phase]}`, phase, `entre los metros ${from * p.step} y ${to * p.step} vas de media ${n1(diff)} km/h más lento que ${inRef}`,
      'no viene de un fallo suelto: llevas algo menos de velocidad durante todo ese trozo', 'es ritmo, no un error: repite la curva igual y sube la velocidad de paso de 1 en 1 km/h')
  }
  return out
}

/** La recta que sigue a una curva: qué puntos la forman y cuánto se pierde en ella. */
export interface Straight { lossMs: number; fromM: number; toM: number; fault?: Fault }
export type Row = { insight: CornerInsight; faults: Fault[]; straight?: Straight }

function straightOf(n: number, spans: [number, number][], p: LapProfile, q: LapProfile, o: Required<CauseOptions>): Straight {
  const at = spans.flatMap(([a, b]) => Array.from({ length: Math.max(0, b - a + 1) }, (_, k) => a + k)).filter((k) => k < q.speed.length && k < p.speed.length)
  const lossMs = spans.reduce((s, [a, b]) => s + lossBetween(p, q, a, b), 0)
  const made = { lossMs, fromM: spans[0][0] * p.step, toM: spans[spans.length - 1][1] * p.step }
  if (lossMs < 30 || at.length < 4) return made
  const fault = (type: FaultType, said: string, why: string, fix: string): Straight => ({ ...made, fault: { n, type, phase: 'straight', said, why, fix } })
  const inRef = `en ${o.name}`
  const start = p.speed[at[0]] - q.speed[at[0]]
  const top = Math.max(...at.map((k) => p.speed[k])), theirs = Math.max(...at.map((k) => q.speed[k]))
  const lifted = o.pedals ? at.filter((k) => p.gas[k] < 0.9 && q.gas[k] >= 0.95).length * p.step : 0
  if (lifted >= 15) return fault('gas levantado en la recta', `levantas el gas durante ${lifted} m donde ${inRef} se va a fondo`, 'en la recta, todo lo que no sea ir a fondo es tiempo perdido', 'mantén el gas a fondo hasta el punto de frenada; si levantas por desconfianza, busca una marca fija donde frenar')
  if (start <= -3) return fault('arrastras la salida', `empiezas la recta ${n0(start)} km/h más lento que ${inRef} ${theirs - top >= 2 ? `y llegas al final a ${n0(top)} en vez de ${n0(theirs)}` : 'y tardas toda la recta en recuperarlo'}`, 'la velocidad que falta al salir de la curva te acompaña hasta la frenada siguiente: es tiempo de la curva, aunque lo pierdas en la recta', `la recta la ganas en la curva ${n}: trabaja su salida`)
  const shifts = (v: LapProfile) => { const up = at.filter((k) => v.gear[k + 1] > v.gear[k] && v.gear[k] > 0).map((k) => v.rpm?.[k] ?? 0).filter(Boolean); return up.length ? up.reduce((a, b) => a + b, 0) / up.length : 0 }
  const mine = shifts(p), best = shifts(q)
  if (o.sameCar && mine && best && Math.abs(mine - best) >= 300) return fault(mine < best ? 'cambias demasiado pronto' : 'cambias demasiado tarde', `subes de marcha a ${n0(Math.round(mine / 50) * 50)} vueltas; ${inRef}, a ${n0(Math.round(best / 50) * 50)}`,
    mine < best ? 'al cambiar pronto, la marcha siguiente cae por debajo de donde el motor tiene fuerza' : 'pasado su punto, el motor ya no empuja más: cada décima ahí es tiempo parado', `cambia hacia las ${n0(Math.round(best / 50) * 50)} vueltas`)
  if (top - theirs <= -3) return fault('menos velocidad punta', `vas a fondo igual que ${inRef}, pero llegas a ${n0(top)} km/h en vez de ${n0(theirs)}`, 'no es cosa de tus manos: el coche corre menos en recta', 'mira si aquella vuelta tenía rebufo, menos gasolina, más batería o menos ala que tú')
  const mean = (v: number[]) => at.reduce((s, k) => s + v[k], 0) / at.length
  const slower = mean(q.speed) - mean(p.speed)
  if (slower >= 1) return fault('algo más lento', `vas de media ${n1(slower)} km/h más lento que ${inRef} en este tramo`, 'no viene de un fallo suelto: la velocidad que falta la traes de la curva anterior', `busca salir un poco más rápido de la curva ${n}`)
  return made
}

/** La velocidad más baja en la curva y en su entorno: para lo que no se puede comparar fase a fase. */
const slowest = (p: LapProfile, c: Corner) => Math.min(...p.speed.slice(c.brakeStart, c.end + 1))

/** Lo que se ve a simple vista: un trompo, una parada, o frenar donde la referencia casi no lo hace. */
function obvious(i: CornerInsight, c: Corner, p: LapProfile, q: LapProfile, name: string): Fault | undefined {
  const mine = slowest(p, c), theirs = slowest(q, c), fault = { n: i.n, phase: 'apex' as const }
  if (i.lossMs >= 1000 && mine < Math.min(40, theirs / 2)) return { ...fault, type: 'trompo o parada', said: `te quedas casi parado: bajas a ${n0(mine)} km/h donde en ${name} no se baja de ${n0(theirs)}`,
    why: 'arrancar casi desde cero cuesta varios segundos, y la goma queda sucia o plana para las curvas siguientes', fix: 'mira la frenada y el gas justo antes en las gráficas: ahí está lo que lo provocó. Hasta que salga siempre, deja un margen de 5 a 10 m en la frenada' }
  if (!i.ref && i.lossMs >= 30 && theirs - mine >= 3) return { ...fault, type: 'frenas de más', said: `bajas a ${n0(mine)} km/h en una curva que en ${name} se hace casi sin frenar, sin bajar de ${n0(theirs)}`,
    why: 'el coche aguanta esa velocidad: lo que frenas aquí hay que volver a ganarlo acelerando', fix: 'levanta un poco el gas en vez de frenar y ve quitando menos cada vuelta, con el volante suave' }
}

/** Por qué ganas tiempo en una curva: así sabes qué repetir. */
export function gains(i: CornerInsight): string {
  if (!i.ref) return ''
  const later = i.lap.brakeStartM - i.ref.brakeStartM, entry = i.lap.entrySpeed - i.ref.entrySpeed, apex = i.lap.apexSpeed - i.ref.apexSpeed, exit = i.lap.exitSpeed - i.ref.exitSpeed
  const why = [later >= 5 && `frenas ${n0(later)} m más tarde`, entry >= 5 && `entras ${n0(entry)} km/h más rápido`, apex >= 2 && `pasas ${n0(apex)} km/h más rápido por el vértice`, exit >= 3 && `sales ${n0(exit)} km/h más rápido`].filter(Boolean)
  return why.length ? why.join(', ') : 'llevas un poco más de velocidad en toda la curva'
}

/** Lo que hace que dos vueltas no se puedan comparar tal cual. Vacío si no se sabe o si son parecidas. */
export function unlike(a: LapTrace['cond'], b: LapTrace['cond']): string[] {
  const out: string[] = []
  const apart = (k: 'fuel' | 'wear' | 'road', least: number) => (a?.[k] !== undefined && b?.[k] !== undefined && Math.abs(a[k] - b[k]) >= least ? a[k] - b[k] : 0)
  const fuel = apart('fuel', 5), wear = apart('wear', 8), road = apart('road', 5)
  if (fuel) out.push(`llevas ${n0(fuel)} L ${fuel > 0 ? 'más' : 'menos'} de gasolina`)
  if (wear) out.push(`tus ruedas están ${wear < 0 ? 'más gastadas' : 'más nuevas'} (${n0(a!.wear!)} % frente a ${n0(b!.wear!)} %)`)
  if (a?.tyre && b?.tyre && a.tyre !== b.tyre) out.push(`tú vas con ${a.tyre} y la referencia con ${b.tyre}`)
  if (road) out.push(`la pista está ${n0(road)}° más ${road > 0 ? 'caliente' : 'fría'}`)
  return out
}

/** Todas las curvas de la vuelta con sus causas y la recta que les sigue. Vacío si las dos vueltas no se pueden comparar. */
export function causes(lap: LapProfile, ref: LapProfile, options: CauseOptions = {}): Row[] {
  if (lap.origin || ref.origin) return []
  if (Math.abs(lap.length - ref.length) > ref.length * MAX_LENGTH_GAP) return []
  const o = { name: 'tu mejor vuelta', sameCar: false, pedals: true, ...options }
  const lapBalance = balance(lap), refBalance = balance(ref)
  const pairs = pairCorners(lap, ref), last = Math.min(lap.t.length, ref.t.length) - 1
  // en un circuito, lo que va de la meta a la primera curva es de la última: es su recta. En un tramo ese trozo no es de ninguna
  const closed = Math.hypot(lap.x[0] - lap.x[last], lap.z[0] - lap.z[last]) < 300
  return pairs
    .map((c, k): Row => {
      const insight = insightOf(lap, ref, c.lap, c.ref)
      const spans: [number, number][] = pairs[k + 1] ? [[c.lap.end, pairs[k + 1].lap.brakeStart]] : closed ? [[c.lap.end, last], [0, pairs[0].lap.brakeStart]] : [[c.lap.end, last]]
      const plain = obvious(insight, c.lap, lap, ref, o.name)
      return { insight, faults: plain ? [plain] : c.ref ? faults(insight, c.lap, c.ref, lap, ref, shape(lap, c.lap, lapBalance), shape(ref, c.ref, refBalance), o) : [], straight: straightOf(insight.n, spans, lap, ref, o) }
    })
    .filter((r) => Math.abs(r.insight.lossMs) <= MAX_CORNER_MS || r.faults[0]?.type === 'trompo o parada')
}
