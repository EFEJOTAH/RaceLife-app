// Encargos inventados para ver cómo queda Camiones sin tener el juego abierto. No se guardan.
import type { Delivery, JobInfo, TruckGame } from './logbook'
import { addDays } from './stats'
import type { TruckLive } from './store'

export const DEMOS: { game: TruckGame; brand: string; model: string; cargo: string; cargoId?: string; company: string; from: string; to: string; at: [lat: number, lon: number] }[] = [
  { game: 'ETS2', brand: 'Scania', model: 'S 730', cargo: 'Naranjas', company: 'Posped', from: 'Valencia', to: 'Lyon', at: [45.764, 4.8357] },
  { game: 'ETS2', brand: 'Volvo', model: 'FH16', cargo: 'Diesel', company: 'Eurogoodies', from: 'Madrid', to: 'Bilbao', at: [43.263, -2.935] },
  { game: 'ETS2', brand: 'MAN', model: 'TGX', cargo: 'Excavadora', cargoId: 'excavator', company: 'Stokes', from: 'Berlín', to: 'Praga', at: [50.075, 14.437] },
]

/** El camión de ejemplo `i`, a dos tercios de su viaje. */
export function demoLive(i: number): TruckLive {
  const d = DEMOS[i]
  const info: JobInfo = { mode: 'camion', from: d.from, fromCompany: d.company, to: d.to, toCompany: d.company, cargo: d.cargo, cargoId: d.cargoId, massKg: 19400, plannedKm: 620, income: 18650, market: '' }
  const truck = { brand: d.brand, model: d.model, plate: 'EJEMPLO', cargoDamage: 0.012, truckDamage: 0 }
  return {
    game: d.game,
    sample: { type: 'truck', game: d.game, paused: false, kmh: 86, limit: 90, odo: 0, fuel: 400, x: 0, z: 0, job: info, ...truck },
    job: { key: 'ejemplo', game: d.game, info, startedAt: 0, activeMs: 0, lastAt: 0, km: 415, topKmh: 89, fuelL: 142, fines: 400, fineCount: 1, tolls: 86, ferries: 0, refuelL: 0, route: [], step: 100, ...truck },
  }
}

/** Una entrega de ejemplo por semana, de las últimas 24. */
export const demoList = (today: string): Delivery[] =>
  Array.from({ length: 24 }, (_, i) => {
    const d = DEMOS[i % DEMOS.length]
    return {
      id: `ejemplo-${i}`, updatedAt: 0, game: d.game, mode: 'camion', status: i % 9 === 8 ? 'cancelado' : 'entregado', category: 'real',
      startedAt: 0, endedAt: 0, date: addDays(today, -i * 7), minutes: 60, km: 420 + ((i * 137) % 700), plannedKm: 600,
      cargo: d.cargo, massKg: 19400, from: d.from, fromCompany: d.company, to: d.to, toCompany: d.company, market: '',
      truck: `${d.brand} ${d.model}`, plate: 'EJEMPLO', income: 9000 + ((i * 4391) % 16000), xp: 0, penalty: 0,
      cargoDamage: i % 5 === 3 ? 0.06 : 0, truckDamage: 0, topKmh: 89, fuelL: 140, fines: 0, fineCount: 0, tolls: 0, ferries: 0, refuelL: 0,
      autoPark: false, autoLoad: false, route: [], note: '',
    }
  })
