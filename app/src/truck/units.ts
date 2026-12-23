// Unidades elegidas en Camiones › Ajustes. Por dentro todo se guarda en km, kg y litros.
import type { TruckGame } from './logbook'

export interface Units {
  distance: 'km' | 'mi'
  mass: 't' | 'lb'
  volume: 'l' | 'gal'
}
export const METRIC: Units = { distance: 'km', mass: 't', volume: 'l' }
const KM_PER_MI = 1.609344
const L_PER_GAL = 3.785411784

export const num = (n: number, d = 0) => n.toLocaleString('es-ES', { maximumFractionDigits: d })
export const money = (n: number, game: TruckGame, d = 0) => (game === 'ETS2' ? `${num(n, d)} €` : `$${num(n, d)}`)

export const toUnit = (km: number, u: Units) => (u.distance === 'mi' ? km / KM_PER_MI : km)
export const fromUnit = (v: number, u: Units) => (u.distance === 'mi' ? v * KM_PER_MI : v)
export const dist = (km: number, u: Units, d = 0) => `${num(toUnit(km, u), d)} ${u.distance}`
export const speedUnit = (u: Units) => (u.distance === 'mi' ? 'mph' : 'km/h')
export const speed = (kmh: number, u: Units) => `${num(toUnit(kmh, u))} ${speedUnit(u)}`
export const mass = (kg: number, u: Units) => (u.mass === 'lb' ? `${num(kg * 2.2046226)} lb` : `${num(kg / 1000, 1)} t`)
export const volume = (l: number, u: Units) => (u.volume === 'gal' ? `${num(l / L_PER_GAL, 1)} gal` : `${num(l)} l`)
/** l/100 km, o millas por galón si mides en millas y galones. */
export function consumption(l100: number, u: Units): string {
  if (!l100) return '—'
  if (u.distance === 'mi' && u.volume === 'gal') return `${num((100 / KM_PER_MI / l100) * L_PER_GAL, 1)} mpg`
  return `${num(l100, 1)} l/100 km`
}
