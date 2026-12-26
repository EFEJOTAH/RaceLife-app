import type { RawFrame } from './profile'

const MIN_ROLLING = 20 // muestras rodando limpio que hacen falta para saber lo que mide cada rueda
const MIN_KMH = 20 // casi parado, el giro de las ruedas no dice nada

/**
 * Apunta en cada muestra cuánto resbala la rueda que peor va y cuál es. Lo que mide cada rueda se aprende de la propia vuelta: rodando
 * sin frenar y con poco gas, gira justo lo que avanza el coche. Sin el giro de las ruedas en los datos, no apunta nada.
 */
export function slips(frames: (RawFrame & { w?: number[] })[]): void {
  const ok = (w?: number[]): w is number[] => w?.length === 4 && w.every((v) => Number.isFinite(v) && v >= 0)
  if (!frames.every((f) => ok(f.w))) return
  const rolling = frames.filter((f) => f.kmh > 60 && f.brake < 0.02 && f.gas < 0.6 && Math.abs(f.steer) < 0.06 && f.w!.every((v) => v > 0))
  if (rolling.length < MIN_ROLLING) return
  const perMeter = [0, 1, 2, 3].map((k) => rolling.map((f) => f.w![k] / (f.kmh / 3.6)).sort((a, b) => a - b)[rolling.length >> 1])
  for (const f of frames) {
    f.slip = f.wheel = 0
    if (f.kmh < MIN_KMH || (f.brake < 0.1 && f.gas < 0.2)) continue
    const slip = f.w!.map((v, k) => v / (perMeter[k] * (f.kmh / 3.6)) - 1)
    const worst = f.brake >= 0.1 ? Math.min(...slip) : Math.max(...slip)
    f.slip = Math.round(worst * 100)
    f.wheel = slip.indexOf(worst)
  }
}
