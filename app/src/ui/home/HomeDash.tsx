import { byMake, totals } from '../../domain/stats'
import { streakStats } from '../../domain/streaks'
import { fmtLapTime } from '../../domain/lapTime'
import type { Activity, Circuit, Vehicle } from '../../domain/types'
import { fmtHours, fmtKm } from '../../lib/format'
import { BrandLogo } from '../garage/BrandLogo'

export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const DAY = ['D', 'L', 'M', 'X', 'J', 'V', 'S']

/** Cuadro de mandos del inicio: cifras clave, actividad de las últimas 2 semanas, torre de tiempos de coches y récords. */
export function HomeDash({ vehicles, activities, circuits }: { vehicles: Vehicle[]; activities: Activity[]; circuits: Circuit[] }) {
  const tot = totals(activities)
  const todayD = new Date()
  const streak = streakStats(activities, iso(todayD))
  const carName = (id: string) => {
    const v = vehicles.find((x) => x.id === id)
    return v ? `${v.make} ${v.model}` : 'Vehículo'
  }

  // km de cada uno de los últimos 14 días
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(todayD)
    d.setDate(d.getDate() - (13 - i))
    const key = iso(d)
    return { key, label: DAY[d.getDay()], km: activities.filter((a) => a.date === key).reduce((s, a) => s + (a.distanceKm ?? 0), 0) }
  })
  const maxDay = Math.max(1, ...days.map((d) => d.km))

  const brands = byMake(activities, vehicles).slice(0, 5)
  const maxCount = Math.max(1, ...brands.map((b) => b.count))

  // mejor vuelta de cada circuito
  const records = circuits
    .map((c) => {
      let best: { ms: number; vehicleId: string } | undefined
      for (const a of activities) if (a.circuitId === c.id) for (const ms of a.lapTimes ?? []) if (!best || ms < best.ms) best = { ms, vehicleId: a.vehicleId }
      return best ? { circuit: c, ...best } : undefined
    })
    .filter((r): r is NonNullable<typeof r> => !!r)
    .sort((a, b) => a.circuit.name.localeCompare(b.circuit.name))
    .slice(0, 5)
  const bestAll = records.length ? Math.min(...records.map((r) => r.ms)) : undefined

  const kpis: Array<[string, string, string?]> = [
    ['Distancia', fmtKm(tot.km)],
    ['Al volante', fmtHours(tot.hours)],
    ['Vueltas', String(streak.totalLaps)],
    ['Mejor vuelta', bestAll ? fmtLapTime(bestAll) : '—', 'best'],
    ['Racha', `${streak.currentStreak} ${streak.currentStreak === 1 ? 'día' : 'días'}`],
  ]

  return (
    <div class="hd">
      <div class="hd-kpis">
        {kpis.map(([k, v, cls], i) => (
          <div class={`hd-kpi ${cls ?? ''}`} style={{ '--i': i } as Record<string, number>}>
            <small>{k}</small>
            <b>{v}</b>
          </div>
        ))}
      </div>

      <section class="hd-card hd-wide" aria-label="Actividad de los últimos 14 días">
        <h3>Actividad · 14 días</h3>
        <div class="hd-bars" role="img" aria-label="Kilómetros por día">
          {days.map((d) => (
            <div class="hd-bar" key={d.key} title={`${d.key}: ${fmtKm(d.km)}`}>
              <i style={{ height: `${Math.max(d.km ? 8 : 3, (d.km / maxDay) * 100)}%` }} class={d.km ? 'on' : ''} />
              <span>{d.label}</span>
            </div>
          ))}
        </div>
      </section>

      <section class="hd-card hd-half" aria-label="Marcas más usadas">
        <h3>Marcas más usadas</h3>
        {brands.length === 0 ? (
          <p class="muted">Aún no hay actividad.</p>
        ) : (
          <ol class="hd-tower">
            {brands.map((b, i) => (
              <li key={b.make}>
                <span class="pos">{i + 1}</span>
                <span class="car"><BrandLogo make={b.make} />{b.make}</span>
                <span class="tw-bar"><i style={{ width: `${(b.count / maxCount) * 100}%` }} /></span>
                <span class="km">{b.count} act. · {fmtKm(b.km)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section class="hd-card hd-half" aria-label="Récords por circuito">
        <h3>Récords</h3>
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

    </div>
  )
}
