// El modo elegido (Real o Virtual). app.tsx vuelve a montar la pantalla al cambiarlo.
import { useEffect, useState } from 'preact/hooks'
import type { VehicleType } from '../../domain/types'

const KEY = 'racelife-mode'
// se recuerda mientras la app está abierta: cada vez que la abres empieza en Virtual
export const getMode = (): VehicleType => {
  try {
    return sessionStorage.getItem(KEY) === 'real' ? 'real' : 'virtual'
  } catch {
    return 'virtual'
  }
}

export function setMode(mode: VehicleType) {
  try {
    sessionStorage.setItem(KEY, mode)
  } catch {
    /* sin almacenamiento no se recuerda */
  }
  dispatchEvent(new Event(KEY))
}

export function useMode() {
  const [mode, set] = useState(getMode)
  useEffect(() => {
    const on = () => set(getMode())
    addEventListener(KEY, on)
    return () => removeEventListener(KEY, on)
  }, [])
  return mode
}
