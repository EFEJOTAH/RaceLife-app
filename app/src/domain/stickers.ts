// El álbum: una pegatina por circuito en el que se ha ganado, con la fecha de la primera victoria. Sin pantalla ni base de datos.
import { realTrackKey } from '../circuits/realTracks'
import { nameKey } from '../lib/text'
import { journey, type Result } from './results'

export interface Spot {
  /** el circuito, se llame como se llame en cada juego */
  key: string
  track: string
  races: number
  /** mi mejor puesto en mi categoría; falta si no he acabado ninguna */
  best?: number
  wins: number
  /** la primera victoria: la que da la pegatina */
  won?: { at: number; game: string; car: string; cls: string; laps: number; lap: number }
}

/** Los circuitos en los que he corrido, cada uno una vez. */
export function spots(results: Result[]): Map<string, Spot> {
  const byId = new Map(results.map((r) => [r.id, r])), out = new Map<string, Spot>()
  for (const t of journey(results)) { // de la más antigua a la más reciente: la primera victoria es la que se queda
    const key = realTrackKey(t.track) ?? nameKey(t.track)
    const s = out.get(key) ?? { key, track: t.track, races: 0, wins: 0 }
    out.set(key, s)
    s.races++
    if (t.finish && (!s.best || t.finish < s.best)) s.best = t.finish
    if (t.finish !== 1) continue
    s.wins++
    const r = byId.get(t.id)!, me = r.rows.find((x) => x.me)!
    s.won ??= { at: r.at, game: r.game, car: me.car.replace(/:[A-Z]+$/, ''), cls: me.cls, laps: me.laps, lap: me.best }
  }
  return out
}
