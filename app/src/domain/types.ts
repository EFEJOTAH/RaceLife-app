import type { LapProfile } from '../analysis/profile'

export const VEHICLE_TYPES = ['real', 'virtual'] as const
export type VehicleType = (typeof VEHICLE_TYPES)[number]

export const ACTIVITY_KINDS = ['road', 'circuit', 'sim-land'] as const
export type ActivityKind = (typeof ACTIVITY_KINDS)[number]

export const TYPE_LABEL: Record<VehicleType, string> = {
  real: 'Real',
  virtual: 'Virtual',
}

export const KIND_LABEL: Record<ActivityKind, string> = {
  road: 'Carretera',
  circuit: 'Circuito',
  'sim-land': 'Simulador terrestre',
}

export interface Vehicle {
  id: string
  make: string
  model: string
  year?: number
  version?: string
  /** Texto libre, sin lista fija. Los datos antiguos guardan claves como «car» (ver taxonomy.ts). */
  category?: string
  /** Texto libre, dentro de la categoría. */
  subcategory?: string
  /** Simuladores en los que lo has usado (hasta 10). */
  simulators?: string[]
  /** País de origen, código ISO de 2 letras: de ahí sale la bandera. */
  country?: string
  /** Atribución de la foto si se descargó de Wikimedia Commons (autor · licencia). */
  photoCredit?: string
  type: VehicleType
  powerHp?: number
  plate?: string
  notes?: string
  photoId?: string
  /** Foto de la llave real, recortada, que sustituye a la dibujada. '' = la quitaste. */
  keyPhotoId?: string
  updatedAt: number
}

export interface Activity {
  id: string
  vehicleId: string
  /** 'YYYY-MM-DD' */
  date: string
  kind: ActivityKind
  /** Nombre que le pones a la tanda (Crono GPS); si falta, se muestra el del circuito. */
  name?: string
  distanceKm?: number
  durationMin?: number
  laps?: number
  /** Velocidad máxima alcanzada en la sesión (km/h), si la registró la telemetría. */
  maxKmh?: number
  notes?: string
  /** Circuito o tramo donde se hizo. Si se borra el circuito, esta clave se quita y los tiempos se conservan. */
  circuitId?: string
  /** Simulador en el que se hizo (solo vehículos virtuales). Si falta, vale el del circuito. */
  simulator?: string
  /** Tiempo de cada vuelta o pasada, en milisegundos enteros. Si existe, `laps` es igual a su longitud. */
  lapTimes?: number[]
  /** Tiempo de cada sector (ms) de cada vuelta, en el orden de `lapTimes`; una vuelta sin sectores lleva []. Solo lo dan los juegos con sectores. */
  sectors?: number[][]
  /** Litros gastados en cada vuelta, en el orden de `lapTimes`; 0 = no se pudo medir (repostaje, vuelta a medias). */
  lapFuel?: number[]
  /** Consumo medio de la sesión (litros por vuelta). Solo en las sesiones guardadas antes de medirlo vuelta a vuelta. */
  fuelPerLap?: number
  updatedAt: number
}

export const CIRCUIT_KINDS = ['circuit', 'stage', 'road'] as const
export type CircuitKind = (typeof CIRCUIT_KINDS)[number]

export const CIRCUIT_KIND_LABEL: Record<CircuitKind, string> = {
  circuit: 'Circuito',
  stage: 'Tramo',
  road: 'Mundo abierto',
}

export interface Circuit {
  id: string
  name: string
  kind: CircuitKind
  country?: string
  /** Código ISO del país (2 letras): de ahí sale la bandera. Si falta, se deduce del nombre del país. */
  countryCode?: string
  lengthKm?: number
  /** Juego donde existe, texto libre (p. ej. «Assetto Corsa Rally»). */
  sim?: string
  notes?: string
  /** Contorno del trazado como [latitud, longitud]. Lo rellenará la fase A2. */
  trace?: Array<[number, number]>
  /** De dónde sale el trazado: OpenStreetMap (real), dibujado por la IA (aproximado) o puesto a mano con coordenadas. */
  traceSource?: 'osm' | 'ai' | 'manual' | 'telemetry'
  /** Imagen del circuito subida a mano (en la tabla de fotos), por si el mapa no sale bien. Si existe, se enseña en lugar del mapa. */
  imageId?: string
  updatedAt: number
}

/** La nota que pone la telemetría al guardar sola: no dice nada nuevo, así que no se enseña en las listas. */
export const AUTO_NOTE = 'Registrada automáticamente por la telemetría.'
export const ownNote = (a: Activity) => (a.notes === AUTO_NOTE ? undefined : a.notes)

/** Bytes en ArrayBuffer (no Blob): más fiable en Safari y en los tests. */
export interface Photo {
  id: string
  bytes: ArrayBuffer
  mime: string
  updatedAt: number
}

/** Una vuelta con sus datos de conducción (velocidad, pedales…), guardada para compararla con otra. Los datos pesan: se conservan pocas. */
export interface LapTrace {
  id: string
  activityId: string
  /** número de vuelta dentro de la actividad (1, 2…) */
  lap: number
  circuitId: string
  vehicleId: string
  ms: number
  date: string
  /** cuándo se guardó (ms), para conservar siempre la última */
  at: number
  profile: LapProfile
  /** quién la condujo, si te la ha pasado otra persona */
  driver?: string
  /** la vuelta de un rival de tu sesión. `pedals`: el juego da también sus pedales; si no, el freno está calculado */
  rival?: { session: number; car: string; cls: string; pedals: boolean }
  /** con qué se hizo, medido al acabarla: litros, goma que queda (%), compuesto y grados del aire y de la pista. Falta lo que el juego no dé */
  cond?: { fuel?: number; wear?: number; tyre?: string; air?: number; road?: number }
}

export type SetupStatus = 'unverified' | 'tested' | 'discarded'

/** Un setup guardado: de dónde sale, para qué juego, coche, circuito y versión, y si lo has probado tú. */
export interface Setup {
  id: string
  game: string
  car: string
  track?: string
  /** versión del juego para la que está hecho, tal como la dice la fuente */
  gameVersion?: string
  title: string
  /** valores del setup en texto, uno por línea («Presión delantera: 27 psi») */
  values: string
  sourceUrl: string
  sourceName?: string
  /** fecha o versión en que la fuente publicó el setup */
  publishedAt?: string
  status: SetupStatus
  /** mejor vuelta (ms) que has hecho tú con este setup, al probarlo */
  testedLapMs?: number
  notes?: string
  updatedAt: number
}

/** Telemetría continua de una sesión de juego (solo se guardan las dos últimas). */
export interface TelemetrySession {
  id: string
  game: string
  car?: string
  track?: string
  /** ms desde 1970 */
  startedAt: number
  endedAt: number
  /** km/h */
  maxKmh: number
  distanceKm: number
  /** Una muestra cada 0,25 s: [segundos desde el inicio, km/h, acelerador %, freno %, dirección % (−izq., +der.), marcha]. */
  frames: number[][]
}
