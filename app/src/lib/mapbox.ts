// Clave de Mapbox del usuario (opcional): con ella el satélite sale de Mapbox, con más detalle que el de Esri. Solo se guarda en este dispositivo.
const KEY = 'racelife.mapbox'
export function getMapboxKey(): string {
  try {
    return localStorage.getItem(KEY) ?? ''
  } catch {
    return ''
  }
}
export function setMapboxKey(key: string): void {
  try {
    if (key) localStorage.setItem(KEY, key)
    else localStorage.removeItem(KEY)
  } catch {
    // sin almacenamiento: no se guarda
  }
}
