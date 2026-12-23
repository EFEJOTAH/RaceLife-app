import { useEffect } from 'preact/hooks'

/** Mantiene la pantalla encendida mientras `on`: si el móvil la apaga, suspende el GPS. Al volver a la app se pide otra vez. */
export function useWakeLock(on: boolean): void {
  useEffect(() => {
    if (!on || !navigator.wakeLock) return
    let lock: WakeLockSentinel | undefined
    let gone = false
    const free = (l?: WakeLockSentinel) => void l?.release().catch(() => undefined)
    const ask = () => {
      if (document.visibilityState !== 'visible') return
      navigator.wakeLock.request('screen').then((l) => (gone ? free(l) : (lock = l)), () => undefined)
    }
    ask()
    document.addEventListener('visibilitychange', ask)
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', ask)
      free(lock)
    }
  }, [on])
}
