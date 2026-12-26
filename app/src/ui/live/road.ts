import { classOf } from '../../domain/results'
import { apart, type LiveCar } from '../../telemetry/live'
import type { RaceView } from '../../telemetry/race'

export interface OnRoad { id: number; place: number; me: boolean; /** segundos por delante de ti (negativo: por detrás) */ at: number }
const FINE: [number, number][] = [[0.3, 0.1], [0.6, 0.2], [1.5, 0.5]] // en qualy se pelea por décimas
const SPANS: [number, number][] = [[3, 1], [5, 1], [10, 2], [20, 5], [40, 10]] // segundos a cada lado y cada cuántos hay raya

/** Los coches de tu clase que caben en la recta, a sus segundos de ti: en carrera, los de carrera; si no, los de vuestra mejor vuelta. `reach`: segundos que tienen que caber sí o sí. */
export function road(cars: LiveCar[], view: RaceView, race: boolean, reach = 0): { cars: OnRoad[]; span: number; step: number } {
  const me = cars.find((c) => c.me)
  const at = new Map<number, OnRoad>()
  if (me) {
    const put = (c: { id: number; place: number }, s: number) => at.set(c.id, { id: c.id, place: c.place, me: c.id === me.id, at: s })
    put(me, 0)
    for (const c of cars) {
      if (c.me || c.fin === 2 || c.fin === 3 || classOf(c.cls).key !== classOf(me.cls).key) continue
      if (!race) { if (c.best > 0 && me.best > 0) put(c, (me.best - c.best) / 1000) }
      else { const { s } = apart(me, c); if (s !== undefined) put(c, -s) }
    }
    // hay juegos que no dan las diferencias: al menos los dos de al lado, medidos en la meta
    for (const [rival, sign] of [[view.ahead, 1], [view.behind, -1]] as const) if (rival?.gap !== undefined && !at.has(rival.id)) put(rival, sign * rival.gap)
  }
  const near = [view.ahead?.gap, view.behind?.gap].filter((g): g is number => g !== undefined && g < 36)
  const spans = race ? SPANS : [...FINE, ...SPANS]
  const [span, step] = spans.find(([s]) => s >= Math.max(0, reach, ...near) * 1.1) ?? spans.at(-1)!
  const seen = [...at.values()].filter((c) => Math.abs(c.at) <= span * 0.96)
  // más de tres por lado se taparían unos a otros
  const side = (front: boolean) => seen.filter((c) => !c.me && (front ? c.at > 0 || (c.at === 0 && c.place < me!.place) : c.at < 0 || (c.at === 0 && c.place > me!.place))).sort((a, b) => Math.abs(a.at) - Math.abs(b.at)).slice(0, 3)
  return { cars: [...seen.filter((c) => c.me), ...side(true), ...side(false)], span, step }
}
