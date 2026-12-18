import { haversineKm, type LatLon } from '../lib/geo'

export interface GpsTrip {
  km: number
  last?: { p: LatLon; ts: number }
}

export interface Fix {
  lat: number
  lon: number
  accuracy: number
  ts: number
}

const MAX_ACCURACY_M = 30 // una posición más imprecisa que esto no se usa
const MIN_STEP_KM = 0.005 // por debajo de 5 m es ruido del GPS parado
const MAX_SPEED_MS = 100 // por encima (360 km/h) es un salto falso del GPS

/** Suma un punto de GPS al trayecto descartando los imprecisos, el ruido parado y los saltos imposibles. */
export function addFix(trip: GpsTrip, fix: Fix): GpsTrip {
  if (fix.accuracy > MAX_ACCURACY_M) return trip
  const p: LatLon = [fix.lat, fix.lon]
  if (!trip.last) return { km: trip.km, last: { p, ts: fix.ts } }
  const d = haversineKm(trip.last.p, p)
  if (d < MIN_STEP_KM) return trip
  const dt = (fix.ts - trip.last.ts) / 1000
  if (dt > 0 && (d * 1000) / dt > MAX_SPEED_MS) return trip
  return { km: trip.km + d, last: { p, ts: fix.ts } }
}

/** Velocidad media (km/h) de un trayecto: distancia entre tiempo transcurrido. Con menos de 5 s no hay dato fiable. */
export function avgKmh(km: number, elapsedMs: number): number {
  return elapsedMs < 5000 ? 0 : km / (elapsedMs / 3_600_000)
}
