// Trompos, sustos con la trasera y salidas de pista, con la causa más probable según lo que hacías justo antes.
import { detectCorners } from './corners'
import type { LapProfile } from './profile'
import type { CoachFrame } from './liveCoach'

export type Kind = 'spin' | 'slide' | 'off'
type Cause = 'brake' | 'exit' | 'lift' | 'entry' | undefined
type Seen = CoachFrame & { refKmh: number; afterApex: boolean }

const MEMORY_MS = 2500
const QUIET_MS = 8000 // un trompo suele venir con salida de pista: se cuenta una sola cosa
const OFF_M = 12
const OFF_MS = 500
const SLIDE_MS = 180

const WHAT: Record<Kind, string> = { spin: 'Trompo', slide: 'Se te ha ido de atrás', off: 'Te has salido' }
const WHY: Record<NonNullable<Cause>, string> = {
  brake: 'Ibas aún muy cargado de freno al girar. Ve soltándolo según metes volante.',
  exit: 'Has abierto el gas de golpe con el coche todavía girado. Dáselo poco a poco.',
  lift: 'Has levantado el pie de golpe en plena curva. Mantén un punto de gas.',
  entry: 'Venías demasiado rápido. Frena un poco antes la próxima vez.',
}

/** Lo que se sabe de un suceso, para que el ingeniero lo recuerde y aprenda de él. */
export interface IncidentEvent {
  kind: Kind
  corner?: number
  cause?: NonNullable<Cause>
  /** km/h por encima de tu mejor vuelta en ese punto, el máximo de los últimos segundos */
  overKmh: number
  /** metros más tarde que en tu mejor vuelta empezaste a frenar (negativo: antes) */
  lateM?: number
}

const BRAKE_DECEL = 12 // m/s², una frenada fuerte de coche de carreras sin carga aerodinámica

/** Los metros extra de frenada que cuesta llegar más rápido: (v² − vref²) / 2a. */
function brakeEarlierM(kmh: number, refKmh: number): number {
  const v = kmh / 3.6, r = refKmh / 3.6
  return Math.min(80, Math.max(5, Math.round((v * v - r * r) / (2 * BRAKE_DECEL) / 5) * 5))
}

function causeOf(recent: Seen[]): Cause {
  const last = recent[recent.length - 1]
  if (recent.some((s) => s.afterApex && s.gas > 0.75) && !recent.some((s) => s.brake > 0.5)) return 'exit'
  if (recent.some((s) => s.kmh > s.refKmh + 15)) return 'entry'
  if (recent.some((s) => s.brake > 0.5)) return 'brake'
  if (recent.some((s) => s.gas > 0.5) && last.gas < 0.1) return 'lift'
  return undefined
}

/** Devuelve la función que mira cada muestra y, cuando pasa algo, lo que hay que decir. */
export function createIncidentWatch(ref: LapProfile, learn?: (e: IncidentEvent) => string | undefined) {
  const corners = detectCorners(ref)
  const last = ref.t.length - 1
  let recent: Seen[] = []
  let quietUntil = -Infinity
  let onLine = false // alguna vez hemos ido pegados a la referencia: las coordenadas son comparables
  let offSince: number | undefined
  let slideSince: number | undefined
  let brakeM: number | undefined // metro donde pisaste el freno por última vez
  let braking = false

  const reset = () => {
    recent = []
    quietUntil = -Infinity
    offSince = slideSince = undefined
    brakeM = undefined
    braking = false
  }
  const distToLine = (i: number, x: number, z: number) => {
    let best = Infinity
    for (let j = Math.max(0, i - 40); j <= Math.min(last, i + 40); j++) best = Math.min(best, Math.hypot(ref.x[j] - x, ref.z[j] - z))
    return best
  }

  return (f: CoachFrame): string | undefined => {
    const prev = recent[recent.length - 1]
    if (prev && (f.ms < prev.ms || f.m < prev.m - 50)) reset()
    if (f.brake > 0.5 && !braking) brakeM = f.m
    braking = f.brake > 0.5
    const i = Math.min(last, Math.max(0, Math.round(f.m / ref.step)))
    const c = corners.find((x) => i >= x.brakeStart - 30 && i <= x.end)
    recent = [...recent.filter((s) => f.ms - s.ms <= MEMORY_MS), { ...f, refKmh: ref.speed[i], afterApex: !!c && i > c.apex }]
    if (f.ms < quietUntil) return

    let kind: Kind | undefined
    if (f.kmh < 25 && ref.speed[i] > 60 && recent.some((s) => s.kmh > 70)) kind = 'spin'

    if (!kind && f.x !== undefined && f.z !== undefined) {
      const d = distToLine(i, f.x, f.z)
      if (d < 6) onLine = true
      if (onLine && d > OFF_M && d < 120 && f.kmh > 40) {
        offSince ??= f.ms
        if (f.ms - offSince >= OFF_MS) kind = 'off'
      } else offSince = undefined
    }

    if (!kind && c && f.steer !== undefined) {
      let max = 0
      for (let j = c.brakeStart; j <= c.end; j++) max = Math.max(max, Math.abs(ref.steer[j]))
      const want = ref.steer[i]
      // contravolante: la referencia gira claramente hacia un lado y tú hacia el otro
      if (max > 0 && f.kmh > 50 && Math.abs(want) > max * 0.3 && f.steer * want < 0 && Math.abs(f.steer) > max * 0.15) {
        slideSince ??= f.ms
        if (f.ms - slideSince >= SLIDE_MS) kind = 'slide'
      } else slideSince = undefined
    }

    if (!kind) return
    quietUntil = f.ms + QUIET_MS
    offSince = slideSince = undefined
    const cause = causeOf(recent)
    const fastest = recent.reduce((a, s) => (s.kmh - s.refKmh > a.kmh - a.refKmh ? s : a), recent[0])
    const overKmh = Math.max(0, Math.round(fastest.kmh - fastest.refKmh))
    const refBrakeM = c ? c.brakeStart * ref.step : undefined
    const lateM = refBrakeM !== undefined && brakeM !== undefined && Math.abs(brakeM - refBrakeM) < 150 ? Math.round(brakeM - refBrakeM) : undefined
    let why = cause ? WHY[cause] : 'Tranquilo, recupera el ritmo.'
    if (cause === 'entry' && overKmh >= 5) {
      const earlier = brakeEarlierM(fastest.kmh, fastest.refKmh)
      why = `Entraste ${overKmh} kilómetros por hora más rápido que en tu mejor vuelta${lateM !== undefined && lateM >= 5 ? ` y frenaste ${lateM} metros más tarde` : ''}. Frena unos ${earlier} metros antes${brakeM !== undefined ? `, hacia el metro ${Math.max(0, Math.round(brakeM - earlier))}` : ''}.`
    }
    const extra = learn?.({ kind, corner: c?.n, cause, overKmh, lateM })
    return `${WHAT[kind]}${c ? ` en la curva ${c.n}` : ''}. ${why}${extra ? ` ${extra}` : ''}`
  }
}

const COLD_C = 60
const READY_C = 75

/**
 * Avisa una vez de que hay neumáticos fríos y otra cuando los cuatro han llegado a temperatura. Se mira rueda a rueda:
 * la media engaña (atrás a 80 y delante a 48 da «64»). Con un solo número, es la media que da el juego.
 */
export function createTyreWatch() {
  let cold = false
  return (celsius: number | number[] | undefined, kmh: number): string | undefined => {
    const all = typeof celsius === 'number' ? [celsius] : celsius
    if (!all?.length || !all.every((c) => c > 5 && c < 250) || kmh < 30) return
    const low = Math.min(...all)
    if (!cold && low < COLD_C) {
      cold = true
      if (all.length !== 4) return 'Neumáticos fríos. Ve con cuidado hasta que cojan temperatura.'
      const front = Math.min(all[0], all[1]) < COLD_C, rear = Math.min(all[2], all[3]) < COLD_C
      return `${front && rear ? 'Neumáticos fríos' : front ? 'Neumáticos de delante fríos' : 'Neumáticos de detrás fríos'}, ${Math.round(low)} grados el que menos. Ve con cuidado.`
    }
    if (cold && low >= (all.length === 4 ? COLD_C + 8 : READY_C)) {
      cold = false
      return 'Neumáticos en temperatura. Ya puedes apretar.'
    }
  }
}
