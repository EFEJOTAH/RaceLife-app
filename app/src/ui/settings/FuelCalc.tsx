// Herramienta «Calculadora de combustible»: consumo por vuelta, tiempo de vuelta y duración de la carrera → vueltas y litros.
import { useState } from 'preact/hooks'
import { listActivities } from '../../db/repo'
import { fuelPlan } from '../../domain/fuel'
import { fmtLapTime, parseLapTime } from '../../domain/lapTime'
import { sessionStats } from '../../domain/session'
import { useLive } from '../session/useLive'

export function FuelCalc() {
  const acts = useLive(listActivities)
  // de partida, el consumo y el ritmo de tu última sesión con telemetría; todo se puede escribir a mano
  const last = acts?.filter((a) => a.fuelPerLap !== undefined).sort((a, b) => b.date.localeCompare(a.date))[0]
  const s = last ? sessionStats(last) : undefined
  const [typedFuel, setFuel] = useState<string>()
  const [typedLap, setLap] = useState<string>()
  const fuel = typedFuel ?? (last?.fuelPerLap !== undefined ? String(last.fuelPerLap) : '')
  const lap = typedLap ?? (s?.avgMs ? fmtLapTime(s.avgMs) : '')
  const [min, setMin] = useState('30')
  const [reserve, setReserve] = useState('1')
  const plan = fuelPlan({ fuelPerLap: Number(fuel.replace(',', '.')), lapMs: parseLapTime(lap), raceMin: Number(min), reserveLaps: Number(reserve) })
  return (
    <section>
      <header class="bar"><h1>Calculadora de combustible</h1></header>
      <div class="panel ses-fuel">
        <label class="field">Consumo (L por vuelta)
          <input inputMode="decimal" value={fuel} onInput={(e) => setFuel((e.currentTarget as HTMLInputElement).value)} placeholder="2,61" />
        </label>
        <label class="field">Tiempo de vuelta
          <input value={lap} onInput={(e) => setLap((e.currentTarget as HTMLInputElement).value)} placeholder="1:48.967" />
        </label>
        <label class="field">Duración de la carrera (min)
          <input inputMode="numeric" value={min} onInput={(e) => setMin((e.currentTarget as HTMLInputElement).value)} />
        </label>
        <div class="chips" role="group" aria-label="Duraciones habituales">
          {[25, 45, 65].map((m) => (
            <button type="button" key={m} class={`chip${min === String(m) ? ' on' : ''}`} onClick={() => setMin(String(m))}>{m} min</button>
          ))}
        </div>
        <label class="field">Vueltas de reserva
          <input inputMode="numeric" value={reserve} onInput={(e) => setReserve((e.currentTarget as HTMLInputElement).value)} />
        </label>
        <dl class="ses-kv ses-result">
          <div><dt>Vueltas necesarias</dt><dd>{plan ? plan.laps : '—'}</dd></div>
          <div><dt>Combustible necesario</dt><dd class="t-green">{plan ? `${plan.litres.toFixed(2)} L` : '—'}</dd></div>
        </dl>
        {!last && <p class="muted">Aún no hay consumo medido por la telemetría: escríbelo a mano.</p>}
      </div>
    </section>
  )
}
