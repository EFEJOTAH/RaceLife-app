// Clave de Mapbox del usuario (opcional): con ella el satélite sale de Mapbox, con más detalle que el de Esri. Solo se guarda en este dispositivo.
import { readText, writeText } from './store'

export const MAPBOX_KEY = 'racelife.mapbox'
export const getMapboxKey = (): string => readText(MAPBOX_KEY) ?? ''
export const setMapboxKey = (key: string): void => writeText(MAPBOX_KEY, key)
