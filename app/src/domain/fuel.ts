export interface FuelPlan {
  /** Vueltas que se hacen en la duración pedida (se redondea hacia arriba: la que empieza antes de acabar cuenta). */
  laps: number
  /** Litros necesarios, con la reserva incluida. */
  litres: number
}

/**
 * Estimador de combustible, como el de Delta: para una carrera de `raceMin` minutos con vueltas de `lapMs` y un consumo
 * de `fuelPerLap` litros por vuelta, calcula las vueltas y el combustible. `reserveLaps` vueltas extra de seguridad.
 * Devuelve undefined si falta o no es válido algún dato.
 */
export function fuelPlan(o: { fuelPerLap?: number; lapMs?: number; raceMin?: number; reserveLaps?: number }): FuelPlan | undefined {
  const { fuelPerLap, lapMs, raceMin } = o
  if (!fuelPerLap || !lapMs || !raceMin || fuelPerLap <= 0 || lapMs <= 0 || raceMin <= 0) return undefined
  const laps = Math.ceil((raceMin * 60000) / lapMs)
  const reserve = Math.max(0, o.reserveLaps ?? 1)
  return { laps, litres: Math.round((laps + reserve) * fuelPerLap * 100) / 100 }
}
