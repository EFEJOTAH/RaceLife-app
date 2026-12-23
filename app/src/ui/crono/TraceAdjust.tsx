import { useMemo, useState } from 'preact/hooks'
import { toLatLon, toLocal } from '../../domain/gpsLap'
import type { LapTrace } from '../../domain/types'
import type { LatLon } from '../../lib/geo'
import { fitPath, svgLine } from './draw'

/** La tanda movida `dx` metros al este y `dz` al norte: el GPS del móvil suele llevar toda la tanda desviada lo mismo. */
export const shiftLaps = (laps: LapTrace[], dx: number, dz: number): LapTrace[] =>
  laps.map((l) => (l.profile.origin ? { ...l, profile: { ...l.profile, origin: toLatLon(l.profile.origin, dx, dz) } } : l))

/**
 * Corrige a mano la línea de la tanda cuando el GPS la deja corrida: se ve encima del mapa del circuito (o de tu mejor vuelta de otro día)
 * y se mueve con las flechas, metro a metro. Se mueven todas las vueltas de la tanda a la vez.
 */
export function TraceAdjust({ laps, guide, onSave }: { laps: LapTrace[]; guide: LatLon[]; onSave: (moved: LapTrace[]) => Promise<void> }) {
  const [d, setD] = useState({ x: 0, z: 0 })
  const [step, setStep] = useState(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const lap = laps[0]
  const { map, road } = useMemo(() => {
    const g = guide.map((p) => toLocal(lap.profile.origin!, p[0], p[1]))
    const map = fitPath(g.map((p) => p.x), g.map((p) => p.z))
    return { map, road: svgLine(map.path) }
  }, [lap, guide])
  const move = (x: number, z: number) => setD((v) => ({ x: v.x + x * step, z: v.z + z * step }))
  async function save() {
    setBusy(true)
    setError('')
    try {
      await onSave(shiftLaps(laps, d.x, d.z))
      setD({ x: 0, z: 0 })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar la posición.')
    } finally {
      setBusy(false)
    }
  }
  const off = Math.round(Math.hypot(d.x, d.z))

  return (
    <div class="crono-adjust">
      <div class="crono-stage">
        <svg viewBox="-6 -6 112 112" role="img" aria-label="Tu vuelta encima del mapa del circuito">
          <path class="road" d={road} />
          <path class="lap" d={svgLine(lap.profile.x.map((x, i) => map.to(x + d.x, lap.profile.z[i] + d.z)))} />
        </svg>
      </div>
      <p class="muted">La línea verde es tu vuelta y la gris, el circuito. Muévela hasta que encajen. {off ? `Movida ${off} m.` : ''}</p>
      <div class="crono-pad" role="group" aria-label="Mover la vuelta">
        <button type="button" class="up" aria-label="Mover al norte" onClick={() => move(0, 1)}>▲</button>
        <button type="button" class="left" aria-label="Mover al oeste" onClick={() => move(-1, 0)}>◀</button>
        <button type="button" class="step" aria-label={`Paso de ${step} metros`} onClick={() => setStep((s) => (s === 1 ? 5 : 1))}>{step} m</button>
        <button type="button" class="right" aria-label="Mover al este" onClick={() => move(1, 0)}>▶</button>
        <button type="button" class="down" aria-label="Mover al sur" onClick={() => move(0, -1)}>▼</button>
      </div>
      <div class="actions">
        <button type="button" class="primary" disabled={!off || busy} onClick={() => void save()}>Guardar posición</button>
        <button type="button" disabled={!off || busy} onClick={() => setD({ x: 0, z: 0 })}>Deshacer</button>
      </div>
      {error && <p class="errors" role="alert">{error}</p>}
    </div>
  )
}
