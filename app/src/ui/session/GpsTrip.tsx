import { useEffect, useRef, useState } from 'preact/hooks'
import { listVehicles, saveActivity, type ActivityInput } from '../../db/repo'
import { addFix, avgKmh, type GpsTrip as Trip } from '../../domain/gps'
import { useLive } from './useLive'

/** Desliza el número y el arco hasta su valor nuevo escribiendo en el DOM (sin re-render de Preact por fotograma). */
function useEased(target: number, text: { current: HTMLElement | null }, arc: { current: SVGPathElement | null }, max: number) {
  const cur = useRef(target)
  useEffect(() => {
    let raf = 0
    const draw = () => {
      if (text.current) text.current.textContent = String(Math.round(cur.current))
      if (arc.current) arc.current.style.strokeDashoffset = String(100 - Math.min(1, cur.current / max) * 100)
    }
    const step = () => {
      cur.current += (target - cur.current) * 0.18
      if (Math.abs(target - cur.current) < 0.3) cur.current = target
      draw()
      if (cur.current !== target) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target, text, arc, max])
}

const fmtClock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  const p = (n: number) => String(n).padStart(2, '0')
  return s >= 3600 ? `${Math.floor(s / 3600)}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}` : `${p(Math.floor(s / 60))}:${p(s % 60)}`
}

const GAUGE_MAX = 220 // km/h al final del arco
const nf1 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1, minimumFractionDigits: 1 })

/** Graba un trayecto con el GPS del móvil: suma la distancia y al parar lo guarda como actividad de carretera. */
export function GpsTrip({ onSaved, onCancel }: { onSaved: () => void; onCancel: () => void }) {
  const vehicles = useLive(listVehicles)
  const [vehicleId, setVehicleId] = useState('')
  const [trip, setTrip] = useState<Trip>({ km: 0 })
  const [startedAt, setStartedAt] = useState<number>()
  const [now, setNow] = useState(Date.now())
  const [kmh, setKmh] = useState(0)
  const [maxKmh, setMaxKmh] = useState(0)
  const speedText = useRef<HTMLElement | null>(null)
  const speedArc = useRef<SVGPathElement | null>(null)
  useEased(kmh, speedText, speedArc, GAUGE_MAX)
  const [error, setError] = useState('')
  const watch = useRef<number | undefined>(undefined)
  const lock = useRef<WakeLockSentinel | undefined>(undefined)

  const stopWatch = () => {
    if (watch.current !== undefined) navigator.geolocation.clearWatch(watch.current)
    watch.current = undefined
    void lock.current?.release().catch(() => undefined)
  }
  useEffect(() => stopWatch, [])

  // el tiempo corre solo mientras se graba; la pantalla encendida, para que el móvil no suspenda el GPS
  useEffect(() => {
    if (startedAt === undefined) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    const again = () => document.visibilityState === 'visible' && void navigator.wakeLock?.request('screen').then((l) => (lock.current = l)).catch(() => undefined)
    document.addEventListener('visibilitychange', again)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', again)
    }
  }, [startedAt])

  if (!vehicles) return null
  const real = vehicles.filter((v) => v.type === 'real')

  function start() {
    if (!navigator.geolocation) return setError('Este dispositivo no tiene GPS disponible.')
    setError('')
    setTrip({ km: 0 })
    setMaxKmh(0)
    setStartedAt(Date.now())
    setNow(Date.now())
    void navigator.wakeLock?.request('screen').then((l) => (lock.current = l)).catch(() => undefined)
    watch.current = navigator.geolocation.watchPosition(
      (pos) => {
        const v = Math.round((pos.coords.speed ?? 0) * 3.6)
        setKmh(v)
        setMaxKmh((m) => Math.max(m, v))
        setTrip((t) => addFix(t, { lat: pos.coords.latitude, lon: pos.coords.longitude, accuracy: pos.coords.accuracy, ts: pos.timestamp }))
      },
      (e) => setError(e.code === e.PERMISSION_DENIED ? 'Permite la ubicación para esta app y vuelve a empezar.' : 'No se pudo leer el GPS.'),
      { enableHighAccuracy: true, maximumAge: 0 },
    )
  }

  async function stop() {
    stopWatch()
    const min = Math.max(1, Math.round((Date.now() - (startedAt ?? Date.now())) / 60000))
    try {
      await saveActivity({
        vehicleId, date: new Date().toLocaleDateString('sv-SE'), kind: 'road',
        distanceKm: Math.round(trip.km * 100) / 100, durationMin: min, notes: 'Grabado con GPS',
      } as unknown as ActivityInput)
      onSaved()
    } catch (e) {
      setStartedAt(undefined)
      setError(e instanceof Error ? e.message : 'No se pudo guardar.')
    }
  }

  return (
    <section class="form gps-trip">
      <h1>Grabar trayecto</h1>
      {error && <p class="errors" role="alert">{error}</p>}
      {startedAt === undefined ? (
        <>
          <label>Coche
            <select value={vehicleId} onChange={(e) => setVehicleId((e.currentTarget as HTMLSelectElement).value)}>
              <option value="" disabled>Elige un coche real…</option>
              {real.map((v) => <option value={v.id}>{v.make} {v.model}</option>)}
            </select>
          </label>
          {real.length === 0 && <p class="muted">Añade primero un coche real en el <a href="#/garaje">Garaje</a>.</p>}
          <p class="muted">Deja esta pantalla abierta y encendida mientras conduces: si el móvil la bloquea o abres otra app, el GPS se detiene.</p>
          <div class="actions">
            <button type="button" onClick={onCancel}>Cancelar</button>
            <button type="button" class="primary" disabled={!vehicleId} onClick={start}>Empezar</button>
          </div>
        </>
      ) : (
        <>
          <div class={`gps-gauge${kmh > 3 ? ' moving' : ''}`} role="img" aria-label={`Velocidad actual: ${kmh} kilómetros por hora`}>
            <svg viewBox="0 0 200 120" aria-hidden="true">
              <defs>
                <linearGradient id="gps-grad" x1="0" x2="1"><stop offset="0" stop-color="var(--f1)" /><stop offset="1" stop-color="#ff2d55" /></linearGradient>
              </defs>
              <path class="gps-track" d="M 20 105 A 80 80 0 0 1 180 105" pathLength="100" />
              <path ref={speedArc} class="gps-arc" d="M 20 105 A 80 80 0 0 1 180 105" pathLength="100" style={{ strokeDashoffset: 100 }} />
            </svg>
            <div class="gps-speed"><b ref={speedText}>0</b><span>km/h</span></div>
          </div>
          <dl class="gps-stats">
            <div><dt>Recorrido</dt><dd>{nf1.format(trip.km)}<small> km</small></dd></div>
            <div><dt>Media</dt><dd>{nf1.format(avgKmh(trip.km, now - startedAt))}<small> km/h</small></dd></div>
            <div><dt>Tiempo</dt><dd>{fmtClock(now - startedAt)}</dd></div>
            <div><dt>Máxima</dt><dd>{maxKmh}<small> km/h</small></dd></div>
          </dl>
          <div class="actions"><button type="button" class="primary" onClick={() => void stop()}>Parar y guardar</button></div>
        </>
      )}
    </section>
  )
}
