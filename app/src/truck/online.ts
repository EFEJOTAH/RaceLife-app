// Camiones de otros conductores de TruckersMP, según el rastreador público de ets2map.com.
import { useEffect, useState } from 'preact/hooks'
import type { TruckGame } from './logbook'

export interface Other { x: number; z: number; heading: number }

/** Lee la respuesta del rastreador; lo que no encaje se descarta. */
export function parseOnline(json: unknown): Other[] {
  const data = (json as { Data?: unknown } | null)?.Data
  if (!Array.isArray(data)) return []
  return data.flatMap((p: Record<string, unknown>) => {
    const x = Number(p.X ?? p.x), z = Number(p.Y ?? p.y)
    return Number.isFinite(x) && Number.isFinite(z) ? [{ x, z, heading: Number(p.Heading ?? p.heading) || 0 }] : []
  })
}

/** El número es el `mapid` de api.truckersmp.com/v2/servers, que es lo que pide el rastreador. */
export const ONLINE_SERVERS: Record<TruckGame, [id: number, name: string][]> = {
  ETS2: [[2, 'Simulation 1'], [41, 'Simulation 2'], [7, 'Arcade'], [50, 'ProMods'], [51, 'ProMods Arcade'], [15, '[US] Simulation'], [30, '[Asia] Simulation']],
  ATS: [[10, '[US] Simulation'], [8, 'Simulation (EU)'], [45, '[US] Arcade']],
}

/** Metros alrededor del camión que se piden, y cada cuántos se vuelve a centrar la zona. */
const RADIUS = 6000
const CELL = 500

/** Los camiones que hay alrededor del tuyo, cada 8 s mientras esté activado. */
export function useOnline(on: boolean, server: number, at?: { x: number; z: number }) {
  const [others, setOthers] = useState<Other[]>([])
  const [error, setError] = useState('')
  const x = at && Math.round(at.x / CELL) * CELL
  const z = at && Math.round(at.z / CELL) * CELL
  useEffect(() => {
    if (!on || x === undefined || z === undefined) { setOthers([]); setError(''); return }
    let live = true
    const load = async () => {
      try {
        // el rastreador quiere y1 > y2 (arriba del mapa primero); al revés devuelve vacío
        const res = await fetch(`https://tracker.ets2map.com/v3/area?x1=${x - RADIUS}&y1=${z + RADIUS}&x2=${x + RADIUS}&y2=${z - RADIUS}&server=${server}`)
        if (!res.ok) throw new Error(String(res.status))
        const found = parseOnline(await res.json())
        if (live) { setOthers(found); setError('') }
      } catch {
        if (live) setError('No se pudo leer TruckersMP')
      }
    }
    void load()
    const id = setInterval(() => void load(), 8000)
    return () => { live = false; clearInterval(id) }
  }, [on, server, x, z])
  return { others, error }
}
