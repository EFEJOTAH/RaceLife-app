// Quién tienes alrededor en la pista, sea de la clase que sea y vaya en el puesto que vaya: el tráfico, no la clasificación.
import { classOf } from '../domain/results'
import type { LiveCar } from './live'
import { lapMsOf } from './race'

export interface Near {
  car: LiveCar
  /** segundos por delante de ti (negativo: por detrás); sin dato si aún no se sabe cuánto tarda en dar una vuelta */
  s?: number
  /** vueltas que te saca (negativo: las que le sacas tú) */
  laps: number
  /** de una clase más rápida que la tuya */
  faster: boolean
}
const RANK = ['hyper', 'lmp2', 'lmp3', 'gt']
/** Si un coche es de una clase más rápida que la tuya: por la clase o, si el juego no la dice, por los tiempos. */
function isFaster(c: LiveCar, me: LiveCar): boolean {
  const a = classOf(c.cls).key, b = classOf(me.cls).key, i = RANK.indexOf(a), j = RANK.indexOf(b)
  if (i >= 0 && j >= 0) return i < j
  return a !== b && c.best > 0 && me.best > 0 && c.best < me.best * 0.97
}

/** A quién dejas pasar con la azul: el primero que llega por detrás y te dobla o es de una clase más rápida; nunca tu rival de puesto. */
export const lapper = (behind: Near[]) => behind.find((n) => (n.faster || n.laps > 0) && n.s !== undefined && n.s > -10)

/** Los de delante y los de detrás, del más cercano al más lejano; nada si el juego no dice por dónde va cada uno. */
export function around(cars: LiveCar[], race: boolean): { ahead: Near[]; behind: Near[] } | undefined {
  const me = cars.find((c) => c.me)
  if (typeof me?.on !== 'number') return undefined
  const near = cars.filter((c) => !c.me && typeof c.on === 'number' && !c.pit && c.fin !== 2 && c.fin !== 3).map((c) => {
    const far = c.on! - me.on!, part = far - Math.round(far) // por el lado corto de la vuelta
    const chaser = part > 0 ? me : c, ms = lapMsOf(chaser) || chaser.est || lapMsOf(me)
    return { part, near: { car: c, s: ms > 0 ? (part * ms) / 1000 : undefined, laps: race ? Math.round(c.laps - me.laps + far - part) : 0, faster: isFaster(c, me) } }
  }).sort((a, b) => Math.abs(a.part) - Math.abs(b.part))
  return { ahead: near.filter((n) => n.part > 0).map((n) => n.near), behind: near.filter((n) => n.part <= 0).map((n) => n.near) }
}
