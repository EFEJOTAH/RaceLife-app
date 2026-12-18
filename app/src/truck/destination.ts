// Dónde está una ciudad del juego, para marcar el destino del encargo en el mapa. Coordenadas de truckersmp map (las mismas que el juego: x, z).
import type { TruckGame } from './logbook'
import data from './cities.json'

const fold = (s: string) => s.normalize('NFD').toLowerCase().replace(/ł/g, 'l').replace(/ø/g, 'o').replace(/[^a-z]/g, '')
const index = (rows: (string | number)[][]) => new Map(rows.map(([n, x, z]) => [fold(String(n)), [x, z] as [number, number]]))
const BY_GAME: Record<TruckGame, Map<string, [number, number]>> = { ETS2: index(data.ETS2), ATS: index(data.ATS) }

/** Posición (x, z) de la ciudad, o undefined si el nombre no está en la tabla (mods, DLC nuevos, idioma raro). */
export const cityPos = (game: TruckGame, name: string): [number, number] | undefined => BY_GAME[game].get(fold(name))

/** Nombres de ciudades del juego, para elegir el destino a mano. */
export const cityNames = (game: TruckGame): string[] => (data[game] as (string | number)[][]).map((r) => String(r[0])).sort((a, b) => a.localeCompare(b, 'es'))
