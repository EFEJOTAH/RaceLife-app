import Dexie, { type Table } from 'dexie'
import type { Activity, Circuit, LapTrace, Photo, Setup, TelemetrySession, Vehicle } from '../domain/types'
import type { Delivery } from '../truck/logbook'
import type { Result } from '../domain/results'

export interface MetaRow {
  key: string
  value: unknown
}

class RaceLifeDb extends Dexie {
  vehicles!: Table<Vehicle, string>
  activities!: Table<Activity, string>
  photos!: Table<Photo, string>
  meta!: Table<MetaRow, string>
  circuits!: Table<Circuit, string>
  laptraces!: Table<LapTrace, string>
  setups!: Table<Setup, string>
  sessions!: Table<TelemetrySession, string>
  deliveries!: Table<Delivery, string>
  results!: Table<Result, string>

  constructor() {
    super('petrolapp')
    this.version(1).stores({
      vehicles: 'id,category,type',
      activities: 'id,vehicleId,date,kind',
      photos: 'id',
      meta: 'key',
    })
    // v2: tabla de circuitos e índice por circuito en las actividades. Los datos de la v1 se conservan tal cual.
    this.version(2).stores({
      circuits: 'id,kind',
      activities: 'id,vehicleId,date,kind,circuitId',
    })
    // v3: datos de conducción por vuelta, para compararlas. Lo anterior se conserva tal cual.
    this.version(3).stores({
      laptraces: 'id,activityId,circuitId,vehicleId,ms',
    })
    // v4: biblioteca de setups. La sección ya no existe, pero la tabla se queda para no borrar lo que hubiera guardado.
    this.version(4).stores({
      setups: 'id,game,status',
    })
    // v5: telemetría de las últimas sesiones de juego. Lo anterior se conserva tal cual.
    this.version(5).stores({
      sessions: 'id,startedAt',
    })
    // v6: entregas de camión (ETS2 y ATS). Lo anterior se conserva tal cual.
    this.version(6).stores({
      deliveries: 'id,date',
    })
    // v7: clasificaciones finales de qualy y carrera. Lo anterior se conserva tal cual.
    this.version(7).stores({
      results: 'id,at',
    })
  }
}

export const db = new RaceLifeDb()
