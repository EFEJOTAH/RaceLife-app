import type { ComponentChildren } from 'preact'
import { lastDriven } from '../../domain/places'
import { byMake } from '../../domain/stats'
import { fmtLapTime } from '../../domain/lapTime'
import type { Activity, Circuit, Vehicle } from '../../domain/types'
import { vehicleNamer } from '../../domain/vehicleName'
import { fmtKm, isoDay } from '../../lib/format'
import { BrandLogo } from '../garage/BrandLogo'

const DAY = ['D', 'L', 'M', 'X', 'J', 'V', 'S']

/** Los kilómetros de cada uno de los últimos 14 días. */
export function Fortnight({ activities }: { activities: Activity[] }) {
  const kmByDay = new Map<string, number>()
  for (const a of activities) kmByDay.set(a.date, (kmByDay.get(a.date) ?? 0) + (a.distanceKm ?? 0))
  const today = new Date()
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(today)
    d.setDate(d.getDate() - (13 - i))
    const key = isoDay(d)
    return { key, label: DAY[d.getDay()], km: kmByDay.get(key) ?? 0 }
  })
  const max = Math.max(1, ...days.map((d) => d.km))
  const total = days.reduce((sum, d) => sum + d.km, 0)
  return (
    <section class="panel">
      <h2>Últimos 14 días: {fmtKm(total)}</h2>
      <div class="hd-bars" role="img" aria-label={`Kilómetros por día en los últimos 14 días, ${fmtKm(total)} en total`}>
        {days.map((d) => (
          <div class="hd-bar" key={d.key} title={`${d.key}: ${fmtKm(d.km)}`}>
            <i style={{ height: `${Math.max(d.km ? 8 : 3, (d.km / max) * 100)}%` }} class={d.km ? 'on' : ''} />
            <span>{d.label}</span>
          </div>
        ))}
      </div>
    </section>
  )
}

/** Debajo del menú: marcas más usadas, récords por circuito y lo que le pase Inicio. Los totales ya están en el pase. */
export function HomeDash({ vehicles, activities, circuits, children }: { vehicles: Vehicle[]; activities: Activity[]; circuits: Circuit[]; children: ComponentChildren }) {
  const carName = vehicleNamer(vehicles)
  const brands = byMake(activities, vehicles).slice(0, 5)
  const use = (b: { km: number; count: number }) => (brands[0].km ? b.km / brands[0].km : b.count / brands[0].count) // la barra dice lo mismo que la cifra

  const best = new Map<string, { ms: number; vehicleId: string }>()
  for (const a of activities) {
    if (!a.circuitId) continue
    for (const ms of a.lapTimes ?? []) if (ms < (best.get(a.circuitId)?.ms ?? Infinity)) best.set(a.circuitId, { ms, vehicleId: a.vehicleId })
  }
  // los últimos en los que has rodado: por orden alfabético, con más de cinco circuitos el de hoy podía no salir
  const records = lastDriven(activities).flatMap((id) => { const circuit = circuits.find((c) => c.id === id); return circuit ? [{ circuit, ...best.get(id)! }] : [] }).slice(0, 5)

  return (
    <div class="hd">
      <section class="panel">
        <h2>Marcas más usadas</h2>
        {brands.length === 0 ? (
          <p class="muted">Aún no hay actividad.</p>
        ) : (
          <ol class="hd-tower">
            {brands.map((b, i) => (
              <li key={b.make}>
                <span class="pos">{i + 1}</span>
                <span class="car"><BrandLogo make={b.make} />{b.make}</span>
                <span class="tw-bar"><i style={{ '--v': use(b) }} /></span>
                <span class="km">{fmtKm(b.km)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section class="panel">
        <h2>Récords por circuito</h2>
        {records.length === 0 ? (
          <p class="muted">Tus mejores vueltas saldrán aquí.</p>
        ) : (
          <ul class="hd-records">
            {records.map((r) => (
              <li key={r.circuit.id}>
                <span class="c">{r.circuit.name}<small>{carName(r.vehicleId)}</small></span>
                <b>{fmtLapTime(r.ms)}</b>
              </li>
            ))}
          </ul>
        )}
      </section>

      {children}
    </div>
  )
}
