import type { Totals } from '../../domain/stats'
import { TYPE_LABEL, type VehicleType } from '../../domain/types'
import { fmtHours, fmtKm } from '../../lib/format'

/** Totales de un tipo de vehículo. Real y virtual van siempre en bloques separados. */
export function TotalsBlock({ type, t, vehicles }: { type: VehicleType; t: Totals; vehicles: number }) {
  const stats: Array<[string, string]> = [
    ['Kilómetros', fmtKm(t.km)],
    ['Horas', fmtHours(t.hours)],
    ['Actividades', String(t.count)],
    ['Vueltas', String(t.laps)],
    ['Etapas', String(t.stages)],
    ['Vehículos', String(vehicles)],
  ]
  return (
    <section class="panel" aria-label={`Totales ${TYPE_LABEL[type]}`}>
      <h2><span class={`tag ${type}`}>{TYPE_LABEL[type]}</span></h2>
      <dl class="stat-grid">
        {stats.map(([label, value]) => (
          <div class="stat">
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
