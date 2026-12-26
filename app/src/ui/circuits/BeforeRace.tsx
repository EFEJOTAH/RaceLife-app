// Antes de correr: tu ritmo en este circuito con el coche que elijas, y las vueltas y litros de la carrera que elijas.
import { useMemo, useState } from 'preact/hooks'
import { briefing, carsHere, forRace } from '../../domain/briefing'
import { fmtLapTime } from '../../domain/lapTime'
import type { Activity } from '../../domain/types'
import { dec } from '../../lib/format'

const RACES = [15, 20, 30, 45, 60, 120, 360, 1440]

export function BeforeRace({ sessions, name }: { sessions: Activity[]; name: (vehicleId: string) => string }) {
  const cars = useMemo(() => carsHere(sessions), [sessions]), [car, setCar] = useState<string>(), id = car && cars.includes(car) ? car : cars[0]
  const b = useMemo(() => briefing(sessions, id), [sessions, id]), [minutes, setMinutes] = useState(30)
  if (!b) return null
  const race = forRace(b, minutes)
  return (
    <section class="before">
      <div class="before-pick">
        <h2>Antes de correr</h2>
        <label class="field">Coche
          <select value={id} onChange={(e) => setCar(e.currentTarget.value)}>{cars.map((c) => <option key={c} value={c}>{name(c)}</option>)}</select>
        </label>
      </div>
      <dl>
        <div><dt>Tu mejor vuelta</dt><dd>{fmtLapTime(b.best)}</dd></div>
        <div><dt>Tu ritmo</dt><dd>{fmtLapTime(b.pace)}</dd></div>
        <div><dt>Regularidad</dt><dd>±{dec(b.swing / 1000, 2)} s</dd></div>
        {b.litres && <div><dt>Gasto</dt><dd>{dec(b.litres, 2)} L por vuelta</dd></div>}
      </dl>
      <div class="race-need">
        <label class="field">Carrera de
          <select value={minutes} onChange={(e) => setMinutes(Number(e.currentTarget.value))}>
            {RACES.map((m) => <option key={m} value={m}>{m < 60 ? `${m} minutos` : m === 60 ? '1 hora' : `${m / 60} horas`}</option>)}
          </select>
        </label>
        <p><b>{race.laps}</b> {race.laps === 1 ? 'vuelta' : 'vueltas'}{race.litres ? <> y <b>{race.litres}</b> litros, con una vuelta de margen</> : <small>Este juego no ha dado el gasto: no se calcula la gasolina.</small>}</p>
      </div>
    </section>
  )
}
