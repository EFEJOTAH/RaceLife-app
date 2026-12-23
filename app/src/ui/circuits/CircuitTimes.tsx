// Los tiempos de un circuito: resumen con la vuelta óptima, la gráfica de progreso y el enlace a su Tabla de tiempos.
import { useMemo } from 'preact/hooks'
import type { CircuitReport } from '../../domain/circuitStats'
import { fmtLapTime } from '../../domain/lapTime'
import { fmtGap } from '../../domain/leaderboard'
import { type Activity, type VehicleType } from '../../domain/types'
import { fmtDate } from '../../lib/format'
import { TimeBars } from '../activities/charts'

const lap = (ms?: number) => (ms === undefined ? '—' : fmtLapTime(ms))

interface Props { circuitId: string; report: CircuitReport; type: VehicleType; activities: Activity[]; name: (vehicleId: string) => string }

export function CircuitTimes({ circuitId, report, type, activities, name }: Props) {
  const rows = useMemo(() => {
    const byId = new Map(activities.map((a) => [a.id, a]))
    return report.rows.filter((r) => r.type === type).map((r) => {
      const sectors = byId.get(r.activityId)?.sectors?.[r.lap - 1]
      return { ...r, sectors: sectors?.length ? sectors : undefined }
    })
  }, [report, type, activities])
  const progress = useMemo(() => report.progress[type].map((p) => ({ label: fmtDate(p.date), ms: p.bestMs })), [report, type])
  if (!rows.length) return <p class="empty-state">Aún no hay tiempos.</p>

  const best = Math.min(...rows.map((r) => r.timeMs))
  // una columna por sector (tantas como la vuelta con más), con el mejor de cada uno
  const cols = Array.from({ length: Math.max(0, ...rows.map((r) => r.sectors?.length ?? 0)) }, (_, k) => Math.min(...rows.map((r) => r.sectors?.[k] ?? Infinity)))
  // la vuelta óptima solo tiene sentido si todas las vueltas se parten igual
  const optimal = cols.length && rows.every((r) => !r.sectors || r.sectors.length === cols.length) ? cols : []
  const s = report[type]
  const ideal = optimal.reduce((a, b) => a + b, 0)
  const top = rows[0]
  return (
    <>
      <section class="lap-sum" aria-label="Resumen de tiempos">
        <p class="lap-record"><small>Récord</small><b>{lap(s.best)}</b><span>{name(top.vehicleId)}, {fmtDate(top.date)}</span></p>
        {optimal.length > 0 && (
          <figure>
            <figcaption>Vuelta óptima <b>{lap(ideal)}</b> {ideal < best ? `${fmtGap(best - ideal).replace('+', '')} por ganar juntando tus mejores sectores` : 'tu récord ya junta tus mejores sectores'}</figcaption>
            <ol>{optimal.map((ms, k) => <li key={k} style={{ flexGrow: ms }}><small>S{k + 1}</small><b>{lap(ms)}</b></li>)}</ol>
          </figure>
        )}
        <p><small>Media</small><b>{lap(s.average)}</b></p>
        <p><small>Vueltas</small><b>{s.laps}</b></p>
      </section>

      <a class="button lap-board" href={`#/tiempos/${circuitId}`}>Ver en Tabla de tiempos</a>

      {progress.length > 0 && (
        <>
          <h2 class="section-title">Mejor vuelta de cada tanda</h2>
          <TimeBars data={progress} />
        </>
      )}
    </>
  )
}
