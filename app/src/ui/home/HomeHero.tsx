import { mostUsedVehicle, totals } from '../../domain/stats'
import { countryForMake } from '../../domain/countries'
import type { Activity, Vehicle, VehicleType } from '../../domain/types'
import { fmtHours, fmtKm } from '../../lib/format'
import { Flag } from '../shared/Flag'
import { PhotoThumb } from '../shared/PhotoThumb'

/** Cabecera del inicio: tu coche más usado en grande sobre un escenario, con sus cifras (como el garaje de un juego de carreras). */
export function HomeHero({ type, vehicles, activities }: { type: VehicleType; vehicles: Vehicle[]; activities: Activity[] }) {
  const mine = vehicles.filter((v) => v.type === type)
  const top = mostUsedVehicle(activities.filter((a) => mine.some((v) => v.id === a.vehicleId)), mine)
  const v = top?.vehicle ?? mine[0]
  if (!v) return null
  const t = totals(activities.filter((a) => a.vehicleId === v.id))
  return (
    <a class="hero" href="#/garaje" aria-label={`${v.make} ${v.model}: abrir el garaje`}>
      <span class="hero-ghost" aria-hidden="true">{v.make}</span>
      <div class="hero-car"><PhotoThumb photoId={v.photoId} alt="" /></div>
      <div class="hero-info">
        <p class="hero-kicker">{top ? 'Tu coche más usado' : 'En tu garaje'}</p>
        <p class="hero-make"><Flag code={v.country ?? countryForMake(v.make)} /> {v.make}{v.year ? ` · ${v.year}` : ''}</p>
        <h2 class="hero-model">{v.model}</h2>
        <dl class="hero-stats">
          {v.powerHp ? <div><dt>Potencia</dt><dd>{v.powerHp}<small> CV</small></dd></div> : null}
          <div><dt>Distancia</dt><dd>{fmtKm(t.km)}</dd></div>
          <div><dt>Tiempo</dt><dd>{fmtHours(t.hours)}</dd></div>
          <div><dt>Actividades</dt><dd>{t.count}</dd></div>
        </dl>
      </div>
    </a>
  )
}
