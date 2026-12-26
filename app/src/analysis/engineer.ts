import { createFuel } from './fuel'
import { words } from '../telemetry/engineerWords'
/** Lo que dice el ingeniero al cruzar meta: el tiempo de la vuelta frente a la mejor, y el combustible cuando aprieta. */
export function createEngineer() {
  let best: number | undefined
  const tank = createFuel()
  return {
    /** Litros en el depósito, en cada muestra: así se ve el repostaje a mitad de vuelta. */
    fuel: (liters: number) => tank.frame(liters),
    fuelNow: (x?: { tank?: number; lapsToFinish?: number }) => tank.snapshot(x),
    /** Una vuelta anulada no da tiempo, pero gasta como las demás. `took`: lo que duró, si se sabe. */
    spoiled(took?: number): void { tank.lap(took) },
    lap(ms: number, fuel?: number, margin = 0): string {
      const out: string[] = []
      out.push(words.lastLap(ms / 1000, true))
      if (best !== undefined) out.push(ms < best ? words.bestLapJustSet() : words.deltaToBest((ms - best) / 1000))
      best = Math.min(best ?? ms, ms)
      if (fuel !== undefined && fuel > 0) {
        tank.frame(fuel)
        tank.lap(ms)
        const { perLap, samples } = tank.snapshot()
        const left = perLap ? Math.floor(fuel / perLap - margin) : undefined
        const laps = perLap ? fuel / perLap : undefined
        if (left !== undefined && laps !== undefined) {
          if (left < 1) out.push(words.fuelAlert(laps, false, undefined, true), words.boxThisLap())
          else if (left === 1) out.push(words.fuelAlert(laps, false, undefined, true), words.boxNextLap())
          else if (left === 2) out.push(words.fuelAlert(laps, false, undefined, true), words.boxInLaps(2))
          else if (left <= 3 || left === 5) out.push(words.fuelAlert(laps, false, undefined, false))
          else if (samples === 1) out.push(words.fuelAlert(laps, false, undefined, false))
        }
      }
      return out.join(' ')
    },
    fuelLaps: (fuel: number): number | undefined => {
      const p = tank.snapshot().perLap
      return p ? fuel / p : undefined
    },
  }
}
