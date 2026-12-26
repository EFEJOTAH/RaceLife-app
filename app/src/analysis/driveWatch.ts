// Bloqueos de ruedas, trompos y choques, medidos con la física del coche (giro de cada rueda, ángulo de deriva y daños).
// No necesita vuelta de referencia: sirve desde la primera vuelta de cualquier juego que mande esos datos.
export type Kind = 'lock' | 'spin' | 'slide' | 'crash'
export interface Incident {
  kind: Kind
  text: string
}
export interface PhysFrame {
  ms: number
  kmh: number
  gas: number
  brake: number
  steer: number
  gear?: number
  /** giro de las cuatro ruedas (delantera izquierda, delantera derecha, trasera izquierda, trasera derecha), en rad/s */
  w?: number[]
  /** grados entre hacia dónde mira el coche y hacia dónde va: con el coche recto, 0; de lado, mucho */
  beta?: number
  /** daños: delante, detrás, izquierda, derecha, centro */
  dmg?: number[]
  /** temperatura del núcleo de cada neumático, si se conoce */
  core?: number[]
}

const WINDOW_MS = 3000
const LOCK_RATIO = 0.72 // una rueda que gira a menos de esto de lo que va el coche está bloqueada (el ABS la deja sobre 0,85)
const LOCK_MS = 140
const LOCK_COOL_MS = 5000
const SLIDE_DEG = 20
const SLIDE_MS = 250
const SPIN_DEG = 50
const EVENT_COOL_MS = 3000
const CRASH_COOL_MS = 5000
const CRASH_DROP_KMH = 40 // lo que se pierde en CRASH_MS sin frenar a fondo
const CRASH_HARD_KMH = 70 // o esto, aunque frenes
const CRASH_MS = 250
const DEFAULT_K = 1 / 0.34 // rad/s por m/s con un neumático de 34 cm de radio; se ajusta con lo que se conduce

export const WHEEL = ['delantera izquierda', 'delantera derecha', 'trasera izquierda', 'trasera derecha']
const ZONE = ['por delante', 'por detrás', 'por el lado izquierdo', 'por el lado derecho', 'en el centro']

const sum = (v: number[]) => v.reduce((a, b) => a + b, 0)
const wheelsText = (idx: number[]): string => {
  if (idx.length === 4) return 'las cuatro ruedas'
  if (idx.length === 2 && idx[0] === 0 && idx[1] === 1) return 'las dos delanteras'
  if (idx.length === 2 && idx[0] === 2 && idx[1] === 3) return 'las dos traseras'
  return idx.length === 1 ? `la rueda ${WHEEL[idx[0]]}` : `las ruedas ${idx.map((i) => WHEEL[i]).join(' y ')}`
}

type Seen = PhysFrame & { locked: number[] }

export function createDriveWatch() {
  let seen: Seen[] = []
  const k = [DEFAULT_K, DEFAULT_K, DEFAULT_K, DEFAULT_K]
  let calibrated = 0
  let prevDmg: number[] | undefined
  let lockSince: number | undefined
  let lockWheels = new Set<number>()
  let slideSince: number | undefined
  let driftSince: number | undefined // desde cuándo el coche va de lado, para mirar qué pasó justo antes
  let spinning = false
  let last: { kind: Kind; ms: number }[] = []
  let lastAny = -Infinity
  const lastOf = (kind: Kind) => last.find((l) => l.kind === kind)?.ms ?? -Infinity
  const mark = (kind: Kind, ms: number) => {
    last = [{ kind, ms }, ...last.filter((l) => l.kind !== kind)]
    lastAny = ms
  }
  const clear = () => {
    seen = []
    lockSince = slideSince = driftSince = undefined
    lockWheels = new Set()
    spinning = false
  }
  const within = (from: number, to: number) => seen.filter((s) => s.ms >= from && s.ms <= to)

  return (f: PhysFrame): Incident | undefined => {
    const wOk = f.w?.length === 4 && f.w.every((v) => Number.isFinite(v) && v > -2000 && v < 2000)
    // con el juego cargando o en un menú la memoria trae basura: no se juzga
    if (!(f.kmh >= 0 && f.kmh < 450) || !wOk || (f.beta !== undefined && !(Math.abs(f.beta) <= 180))) {
      clear()
      prevDmg = undefined
      return
    }
    const w = f.w as number[]
    const v = f.kmh / 3.6
    const beta = f.beta ?? 0
    const reversing = f.gear === -1

    // lo que mide cada rueda con el coche rodando recto y sin frenar es lo que vale «rodar sin patinar»
    if (f.brake === 0 && f.gas < 0.6 && Math.abs(f.steer) < 0.06 && f.kmh > 40 && Math.abs(beta) < 5) {
      for (let i = 0; i < 4; i++) k[i] = calibrated ? k[i] * 0.95 + (w[i] / v) * 0.05 : w[i] / v
      calibrated++
    }
    const locked: number[] = []
    if (f.brake > 0.2 && f.kmh > 30 && Math.abs(beta) < 35) {
      const limit = calibrated > 20 ? LOCK_RATIO : 0.6
      for (let i = 0; i < 4; i++) if (w[i] < k[i] * v * limit) locked.push(i)
    }
    seen = [...seen.filter((s) => f.ms - s.ms <= WINDOW_MS), { ...f, locked }]

    // volver a boxes desde el menú planta el coche de un cuadro a otro: no es un choque
    const prev = seen[seen.length - 2]
    if (prev && prev.kmh - f.kmh > 60 && f.kmh < 1 && f.ms - prev.ms < 40) {
      clear()
      return
    }
    // --- choque: daño que sube, o un frenazo sin frenos
    const dmg = f.dmg?.length === 5 && f.dmg.every((x) => Number.isFinite(x) && x >= 0 && x < 100_000) ? f.dmg : undefined
    const rise = dmg && prevDmg ? dmg.map((x, i) => x - prevDmg![i]) : undefined
    prevDmg = dmg
    const before = Math.max(0, ...within(f.ms - CRASH_MS, f.ms - 1).map((s) => s.kmh))
    const dropped = before - f.kmh
    const hurt = rise && sum(rise.filter((x) => x > 0)) >= 1 && before > 20
    const stopped = dropped >= CRASH_HARD_KMH || (dropped >= CRASH_DROP_KMH && f.brake < 0.5)
    if ((hurt || stopped) && f.ms - lastOf('crash') > CRASH_COOL_MS && !reversing) {
      mark('crash', f.ms)
      const zone = rise && sum(rise) > 0 ? rise.indexOf(Math.max(...rise)) : -1
      const sliding = f.ms - Math.max(lastOf('spin'), lastOf('slide')) < 4000
      const locking = within(f.ms - 2000, f.ms).some((s) => s.locked.length)
      const why = sliding ? 'Venías de un trompo: ya no controlabas el coche.'
        : locking ? 'Frenabas con las ruedas bloqueadas, y bloqueadas no hay dirección. Suelta un poco el freno para poder girar.'
          : f.brake < 0.1 && before > 80 ? 'Llegaste sin frenar. Mira más lejos y frena antes.'
            : f.brake >= 0.5 ? 'Frenaste tarde y no llegaste a pararlo. Mueve la frenada unos metros atrás.'
              : 'Revisa por dónde ibas: contacto o muro.'
      clear()
      return { kind: 'crash', text: `Choque ${zone >= 0 ? ZONE[zone] : ''} a unos ${Math.round(before)} kilómetros por hora. ${why}`.replace(/ {2,}/g, ' ') }
    }

    // --- trompo y derrapada: el coche mira hacia un sitio y va hacia otro
    const big = Math.abs(beta)
    if (big > 12 && f.kmh > 20) driftSince ??= f.ms
    else if (big < 8) driftSince = undefined
    if (spinning && (big < 25 || f.kmh < 5)) spinning = false

    const cooled = f.ms - lastAny > EVENT_COOL_MS
    if (!reversing && f.kmh > 20 && big > SPIN_DEG && !spinning && f.ms - lastOf('spin') > CRASH_COOL_MS && f.ms - lastOf('crash') > EVENT_COOL_MS) {
      spinning = true
      mark('spin', f.ms)
      return { kind: 'spin', text: `Trompo. ${spinWhy(seen, driftSince ?? f.ms, f)}` }
    }
    if (!reversing && f.kmh > 40 && big > SLIDE_DEG && !spinning) {
      slideSince ??= f.ms
      if (f.ms - slideSince >= SLIDE_MS && cooled && f.ms - lastOf('slide') > CRASH_COOL_MS) {
        mark('slide', f.ms)
        slideSince = undefined
        return { kind: 'slide', text: `Se te ha ido la trasera. ${spinWhy(seen, driftSince ?? f.ms, f)}` }
      }
    } else slideSince = undefined

    // --- bloqueo: una rueda, o varias, que dejan de girar mientras frenas
    if (locked.length) {
      lockSince ??= f.ms
      locked.forEach((i) => lockWheels.add(i))
      if (f.ms - lockSince >= LOCK_MS && cooled && f.ms - lastOf('lock') > LOCK_COOL_MS) {
        const idx = [...lockWheels].sort()
        lockSince = undefined
        lockWheels = new Set()
        mark('lock', f.ms)
        return { kind: 'lock', text: `Bloqueo de ${wheelsText(idx)}. ${lockWhy(idx, seen, f)}` }
      }
    } else {
      lockSince = undefined
      lockWheels = new Set()
    }
  }
}

function lockWhy(idx: number[], seen: Seen[], f: PhysFrame): string {
  const recent = seen.filter((s) => f.ms - s.ms <= 500)
  const abrupt = Math.max(...recent.map((s) => s.brake)) - Math.min(...recent.map((s) => s.brake)) > 0.6 && recent.length > 1
  const front = idx.every((i) => i < 2)
  const rear = idx.every((i) => i >= 2)
  const cold = f.core?.length === 4 && f.core.every((c) => c > 5) ? Math.min(...idx.map((i) => (f.core as number[])[i])) : undefined
  const downshift = seen.some((s, j) => j && f.ms - s.ms <= 600 && s.gear !== undefined && seen[j - 1].gear !== undefined && s.gear < (seen[j - 1].gear as number))
  if (abrupt) return 'Pisaste el freno de golpe. Apriétalo en progresivo y sube hasta el máximo.'
  if (idx.length === 4) return 'Frenaste por encima del agarre. Suelta un poco el pedal.'
  if (front && Math.abs(f.steer) > 0.2) return 'Frenabas con el volante girado: así las delanteras no dan para frenar y girar. Acaba de frenar antes de girar.'
  if (rear) return downshift ? 'Fue al reducir: la reducción fue muy brusca. Reduce antes, o más suave.' : 'El reparto de frenos va demasiado atrás. Muévelo hacia delante.'
  if (front && cold !== undefined && cold < 55) return `El neumático está frío, a ${Math.round(cold)} grados. Frena más suave hasta que caliente.`
  if (f.brake > 0.95) return 'Con el pedal casi al fondo. Baja la presión máxima un diez por ciento.'
  return 'Frena con más progresión, sin llegar al límite.'
}

/** Qué hacías justo antes de que el coche se pusiera de lado. */
function spinWhy(seen: Seen[], t0: number, f: PhysFrame): string {
  const before = seen.filter((s) => s.ms >= t0 - 1000 && s.ms <= t0 + 200)
  const early = seen.filter((s) => s.ms >= t0 - 1000 && s.ms < t0 - 300)
  const late = seen.filter((s) => s.ms >= t0 - 300 && s.ms <= t0 + 200)
  const turning = (s: Seen) => Math.abs(s.steer) > 0.15
  if (seen.some((s) => s.ms >= t0 - 1000 && s.ms <= t0 + 300 && s.locked.some((i) => i >= 2))) return 'Se bloquearon las ruedas traseras al frenar. Mueve el reparto de frenos hacia delante.'
  if (before.some((s) => s.brake > 0.3 && turning(s))) return 'Frenabas fuerte con el volante girado y la trasera se aligeró. Suelta el freno poco a poco al girar.'
  const gasUp = Math.max(0, ...late.map((s) => s.gas)) - Math.min(1, ...early.map((s) => s.gas))
  if (late.some((s) => s.gas > 0.7 && turning(s)) && gasUp >= 0.4) return 'Diste gas de golpe con el volante girado. Dosifícalo en la salida.'
  const drop = Math.max(0, ...early.map((s) => s.gas)) - Math.min(1, ...late.map((s) => s.gas))
  if (drop >= 0.5 && late.every((s) => s.brake < 0.2) && late.some(turning)) return 'Levantaste el pie de golpe en plena curva. Mantén un hilo de gas.'
  if (f.dmg && seen.some((s) => s.dmg && f.dmg && sum(f.dmg) > sum(s.dmg) && s.ms >= t0 - 1000)) return 'Hubo un golpe justo antes. Mira dónde tocaste.'
  return 'No se explica con los pedales: sospecho de un piano, un bache o demasiado volante. Mira ese punto.'
}
