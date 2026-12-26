// Calculadora de carrera: con lo que gastas a ritmo en ese circuito, cuánto cargar, cuántas vueltas salen, cuándo parar y cuánto debe quedarte en cada vuelta.
import { useEffect, useState } from 'preact/hooks'
import { listActivities, listCircuits, listVehicles } from '../../db/repo'
import { combos, fuelPlan, levelAt, levels, paceFuel, perKm, stopSaver, type Combo, type FuelLap, type FuelRace } from '../../domain/fuel'
import { fmtLapTime, parseLapTime } from '../../domain/lapTime'
import { vehicleName } from '../../domain/vehicleName'
import { dec, parseNum } from '../../lib/format'
import { putRecord, readRecord, writeLocal } from '../../lib/store'
import { TANKS_KEY } from '../../telemetry/keeper'
import { useLive } from '../session/useLive'
import { Dial } from './Dial'
import { LapDots } from './LapDots'
import { Stint } from './Stint'
import './fuel.css'

const RACE_KEY = 'racelife-race'
const RACE = { by: 'time', min: '30', count: '15', reserve: '1', formation: '', stops: '0', pit: '' }
const LENGTHS = [20, 30, 45, 60, 90, 120]
const several = (n: number, one: string, many: string) => `${dec(n, n % 1 ? 1 : 0)} ${n === 1 ? one : many}`
/** 1:02 h, o 38 min si no llega a la hora. */
const clock = (ms: number) => { const m = Math.round(ms / 60_000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} h` }

function Switch({ label, options, value, onChange }: { label: string; options: [string, string][]; value: string; onChange: (v: string) => void }) {
  return (
    <div class="type-switch" role="group" aria-label={label}>
      {options.map(([k, text]) => <button type="button" key={k} aria-pressed={k === value} onClick={() => onChange(k)}>{text}</button>)}
    </div>
  )
}

export function FuelCalc() {
  const acts = useLive(listActivities), vehicles = useLive(listVehicles), circuits = useLive(listCircuits)
  const cars = new Map(vehicles?.filter((v) => v.type === 'virtual').map((v) => [v.id, v])), tracks = new Map(circuits?.map((c) => [c.id, c]))
  const all = combos(acts ?? []).filter((c) => cars.has(c.vehicleId) && tracks.has(c.circuitId))
  const [picked, setPicked] = useState<{ car: string; track?: string }>()
  // de entrada, lo último que condujiste con el consumo medido; al elegir coche, lo último suyo
  const latest = (list: Combo[]) => list.find((c) => c.laps.length) ?? list.find((c) => c.average) ?? list[0]
  const first = latest(picked ? all.filter((c) => c.vehicleId === picked.car) : all), carId = picked?.car ?? first?.vehicleId, trackId = picked?.track ?? first?.circuitId
  const mine = all.filter((c) => c.vehicleId === carId), combo = mine.find((c) => c.circuitId === trackId), key = `${carId}|${trackId}`
  const carOrder = [...new Set([...all.map((c) => c.vehicleId), ...cars.keys()])]
  const others = [...tracks.values()].filter((t) => t.kind !== 'stage' && !mine.some((c) => c.circuitId === t.id)).sort((a, b) => a.name.localeCompare(b.name, 'es'))

  const km = trackId ? tracks.get(trackId)?.lengthKm : undefined, name = (id: string) => tracks.get(id)!.name
  const pace = combo && paceFuel(combo.laps), three = combo && combo.laps.length > 2 ? levels(combo.laps) : undefined
  // en un circuito sin medir: lo que ese coche gasta por kilómetro en los demás, y el mejor tiempo de otro coche tuyo de su categoría
  const rate = pace || combo?.average || !km ? undefined : perKm(mine, (id) => tracks.get(id)?.lengthKm)
  const rival = combo ? undefined : all.filter((c) => c.circuitId === trackId && cars.get(c.vehicleId)!.category === cars.get(carId!)?.category).sort((a, b) => a.best - b.best)[0]
  const [chosen, setChosen] = useState<FuelLap>()
  const [typedFuel, setFuel] = useState<string>(), [typedLap, setLap] = useState<string>(), [typedTank, setTank] = useState<string>()
  const [race, setRace] = useState(() => ({ ...RACE, ...readRecord<string>(RACE_KEY) }))
  const set = (part: Partial<typeof RACE>) => setRace((r) => { const next = { ...r, ...part }; writeLocal(RACE_KEY, next); return next })
  const [moved, setMoved] = useState<(number | undefined)[]>([])
  const measured = () => { setChosen(undefined); setFuel(undefined); setLap(undefined) }
  // otro coche u otro circuito: lo escrito a mano era del anterior
  useEffect(() => { measured(); setTank(undefined) }, [key])

  const own = chosen?.litres ?? pace?.litres ?? combo?.average ?? (rate && km ? rate.litres * km : undefined), ownMs = chosen?.ms ?? pace?.ms ?? combo?.best ?? rival?.best
  const fuel = typedFuel ?? (own ? dec(own, 2) : ''), lap = typedLap ?? (ownMs ? fmtLapTime(ownMs) : '')
  const known = carId ? readRecord<number>(TANKS_KEY)[carId] : undefined, tankText = typedTank ?? (known ? dec(known, known % 1 ? 1 : 0) : '')
  const perLap = parseNum(fuel), lapMs = parseLapTime(lap), tank = parseNum(tankText) || undefined, reserve = parseNum(race.reserve) ?? 0, byLaps = race.by === 'laps'
  const ask: FuelRace = {
    ...(byLaps ? { raceLaps: parseNum(race.count) } : { raceMin: parseNum(race.min) }),
    fuelPerLap: perLap, lapMs, reserveLaps: reserve, tank, formation: !!race.formation, minStops: parseNum(race.stops), pitSec: parseNum(race.pit), at: moved,
  }
  const plan = fuelPlan(ask), stops = plan?.stops ?? [], save = plan && stops.length ? stopSaver(ask, plan) : undefined
  // si cambian las vueltas o las paradas, lo que se movió a mano ya no vale
  useEffect(() => setMoved([]), [key, plan?.laps, stops.length, plan?.perTank])
  const load = plan && (stops.length || plan.start < plan.litres ? plan.start : Math.min(tank ?? Infinity, Math.ceil(plan.start - 1e-9)))
  // yendo a tu mejor tiempo puede entrar una vuelta más antes de que se acabe el reloj
  const extra = plan && !byLaps && combo && lapMs && combo.best < lapMs ? (fuelPlan({ ...ask, lapMs: combo.best })?.laps ?? 0) - plan.laps : 0
  const keepTank = (v: string) => { setTank(v); const n = parseNum(v); if (carId && n && n > 0) putRecord(TANKS_KEY, carId, n, 200) }
  const level = (l: FuelLap) => typedFuel === undefined && typedLap === undefined && (chosen ? chosen === l || (chosen.litres === l.litres && chosen.ms === l.ms) : l === three?.high)

  // la chuleta: cada cuántas vueltas apuntar para que quepa de un vistazo
  const every = plan ? ([1, 2, 5, 10, 20, 50].find((n) => plan.laps / n <= 14) ?? 100) : 1
  const marks = plan ? [...new Set([...Array.from({ length: Math.ceil(plan.laps / every) - 1 }, (_, i) => (i + 1) * every), ...stops.map((s) => s.lap), plan.laps])].sort((a, b) => a - b) : []
  const facts: [string, string, string?][] = plan ? [
    ['Vueltas', String(plan.laps), plan.ms ? `en ${clock(plan.ms)}` : undefined],
    ['Gasolina en total', `${Math.ceil(plan.litres - 1e-9)} L`, stops.length ? several(stops.length, 'parada', 'paradas') : 'sin parar'],
    ...(plan.perTank ? [['Un depósito lleno', several(plan.perTank, 'vuelta', 'vueltas'), lapMs ? clock(plan.perTank * lapMs) : undefined] as [string, string, string?]] : []),
    ...(km ? [['A los 100 km', `${dec((perLap! / km) * 100, 0)} L`] as [string, string]] : []),
  ] : []

  // sin vueltas medidas que enseñar, lo que pediría cada duración con lo que gastas
  const lengths = pace || byLaps || !plan ? [] : LENGTHS.flatMap((m) => { const p = fuelPlan({ ...ask, raceMin: m, at: undefined }); return p ? [{ m, p }] : [] })

  const source = chosen ? undefined
    : pace && combo ? (pace.used.length === combo.laps.length ? 'Manda la que más gasta, para no quedarte corto.' : `Cuentan las rápidas, ${pace.used.length} de ${combo.laps.length}. Las lentas gastan menos y no entran.`)
      : combo?.average ? 'Es la media de sesiones antiguas y puede quedarse corta. En cuanto des una vuelta se mide bien.'
        : rate ? 'Aún no lo has medido aquí: es una estimación con lo que gasta por kilómetro donde sí.'
          : 'Aún no hay consumo medido aquí. Da una vuelta con la telemetría o escríbelo.'

  return (
    <section class="fuel-page">
      <header class="bar">
        <h1>Calculadora</h1>
        {carId && (
          <div class="which">
            <label><span class="only-sr">Coche</span>
              <select value={carId} onChange={(e) => setPicked({ car: e.currentTarget.value })}>{carOrder.map((id) => <option key={id} value={id}>{vehicleName(cars.get(id)!)}</option>)}</select>
            </label>
            <label><span class="only-sr">Circuito</span>
              <select value={trackId ?? ''} onChange={(e) => setPicked({ car: carId, track: e.currentTarget.value })}>
                {!trackId && <option value="">Elige circuito</option>}
                {mine.length > 0 && <optgroup label="Donde has rodado con él">{mine.map((c) => <option key={c.circuitId} value={c.circuitId}>{name(c.circuitId)}</option>)}</optgroup>}
                {others.length > 0 && <optgroup label="Los demás">{others.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>}
              </select>
            </label>
          </div>
        )}
      </header>

      <section class="panel load" aria-label="Lo que tienes que cargar">
        <div class="say" aria-live="polite">
          <h2>Sal con</h2>
          <p class="big"><b key={load}>{load === undefined ? '—' : dec(load, load % 1 ? 1 : 0)}</b><small>L</small></p>
          {plan && tank && <p class="gauge" style={{ '--v': Math.min(1, load! / tank) }}><i /><span>{load! >= tank - 0.05 ? 'Depósito lleno' : `${Math.round((load! / tank) * 100)} % del depósito`}</span></p>}
          {plan ? (
            <>
              <p>{several(plan.laps, 'vuelta', 'vueltas')}{race.formation && ', la de formación'}{reserve > 0 && ` y ${several(reserve, 'de reserva', 'de reserva')}`}, a {dec(perLap!, 2)} L cada una.</p>
              {plan.spare < reserve - 0.05 && <p class="warn">Con el depósito lleno te sobran {several(plan.spare, 'vuelta', 'vueltas')}, no {several(reserve, 'vuelta', 'vueltas')}.</p>}
              {extra > 0 && <p class={reserve < extra ? 'warn' : ''}>Si ruedas en {fmtLapTime(combo!.best)} entra una vuelta más{reserve < extra ? ': sube la reserva' : ', y la reserva la cubre'}.</p>}
            </>
          ) : <p>{perLap && tank && tank < perLap * (race.formation ? 2 : 1) ? 'En ese depósito no cabe ni una vuelta.' : !perLap ? 'Escribe lo que gastas por vuelta y sale solo.' : !byLaps && !lapMs ? 'Escribe tu tiempo de vuelta, o cambia la carrera a vueltas.' : 'Falta lo que dura la carrera.'}</p>}
        </div>
        {plan && <Stint plan={plan} perLap={perLap!} tank={tank} onMove={(i, at) => setMoved((m) => { const next = [...m]; next[i] = at; return next })} />}
        {plan && <dl class="facts">{facts.map(([t, v, note]) => <div key={t}><dt>{t}</dt><dd><b key={v}>{v}</b>{note && <small>{note}</small>}</dd></div>)}</dl>}
      </section>

      {plan && stops.length > 0 && (
        <section class="panel boxes" aria-label="Paradas">
          <header><h2>{stops.length === 1 ? 'Tu parada' : 'Tus paradas'}</h2>{moved.some((m) => m !== undefined) && <button type="button" onClick={() => setMoved([])}>Volver a lo calculado</button>}</header>
          <ol>
            {stops.map((s, i) => (
              <li key={i}>
                <span>Al acabar la vuelta <b key={s.lap}>{s.lap}</b></span>
                <strong key={s.litres}>{s.litres < 0.05 ? 'Sin repostar' : `+${Math.ceil(s.litres - 1e-9)} L`}</strong>
                <small>{s.from === s.to ? 'No hay margen: ni antes ni después.' : `Puedes parar desde la ${s.from} hasta la ${s.to}.`}</small>
              </li>
            ))}
          </ol>
          {save && (
            <div class="save">
              <p><b>Con {dec(save.perLap, 2)} L por vuelta te ahorras una parada.</b> Son {dec(save.less, 2)} L menos, un {dec(save.share * 100, save.share < 0.1 ? 1 : 0)} %.{save.worth !== undefined && ` Compensa si por ahorrar pierdes menos de ${dec(save.worth)} s por vuelta.`}</p>
              <button type="button" onClick={() => setFuel(dec(save.perLap, 2))}>Hacer el plan así</button>
            </div>
          )}
          {!byLaps && !ask.pitSec && <p class="muted">Pon abajo lo que pierdes en cada parada y se descuenta del reloj.</p>}
        </section>
      )}

      <div class="pair">
        <section class="panel" aria-label="La carrera">
          <header><h2>La carrera</h2><Switch label="La carrera va por" options={[['time', 'Tiempo'], ['laps', 'Vueltas']]} value={race.by} onChange={(by) => set({ by })} /></header>
          {byLaps ? <Dial label="Vueltas" unit="vueltas" value={race.count} onChange={(count) => set({ count })} step={1} min={1} /> : (
            <>
              <Dial label="Duración" unit="min" value={race.min} onChange={(min) => set({ min })} step={5} min={5} />
              <div class="chips" role="group" aria-label="Duraciones habituales">
                {LENGTHS.map((m) => <button type="button" key={m} class={`chip${parseNum(race.min) === m ? ' on' : ''}`} aria-pressed={parseNum(race.min) === m} onClick={() => set({ min: String(m) })}>{m}</button>)}
              </div>
            </>
          )}
          <Dial label="Reserva" unit={reserve === 1 ? 'vuelta' : 'vueltas'} value={race.reserve} onChange={(v) => set({ reserve: v })} step={0.5} />
          <Dial label="Depósito" unit="L" value={tankText} onChange={keepTank} step={5} first={60} />
          <Dial label="Paradas obligatorias" unit={parseNum(race.stops) === 1 ? 'parada' : 'paradas'} value={race.stops} onChange={(v) => set({ stops: v })} step={1} />
          <Dial label="Pierdes en cada parada" unit="s" value={race.pit} onChange={(pit) => set({ pit })} step={5} first={30} />
          <div class="dial"><span>Vuelta de formación</span><Switch label="Vuelta de formación" options={[['', 'No'], ['1', 'Sí']]} value={race.formation} onChange={(formation) => set({ formation })} /></div>
        </section>

        <section class="panel" aria-label="Tu consumo">
          <header><h2>Tu consumo</h2>{(typedFuel !== undefined || typedLap !== undefined || chosen) && own !== undefined && <button type="button" onClick={measured}>Usar lo medido</button>}</header>
          <div class="typed">
            <label>Por vuelta<span><input inputMode="decimal" enterkeyhint="done" value={fuel} placeholder="2,61" onInput={(e) => setFuel(e.currentTarget.value)} /><small>L</small></span></label>
            <label>Tiempo de vuelta<span><input inputMode="text" enterkeyhint="done" autocomplete="off" value={lap} placeholder="1:48.967" onInput={(e) => setLap(e.currentTarget.value)} /></span></label>
          </div>
          {three && three.high.litres - three.low.litres > 0.02 && (
            <div class="paces" role="group" aria-label="Cómo vas a correr">
              {([['Ahorrando', three.low], ['Media', three.mid], ['A tope', three.high]] as const).map(([text, l]) => (
                <button type="button" key={text} aria-pressed={level(l)} onClick={() => { setFuel(undefined); setLap(undefined); setChosen(l === three.high ? undefined : l) }}><span>{text}</span><b>{dec(l.litres, 2)}</b><small>{fmtLapTime(l.ms)}</small></button>
              ))}
            </div>
          )}
          {pace && combo && <LapDots laps={combo.laps} used={pace.used} top={pace.litres} chosen={combo.laps.find((l) => l === chosen)} onPick={(l) => { setFuel(undefined); setLap(undefined); setChosen(l) }} />}
          {rate && (
            <ol class="rates">
              {rate.from.map(({ id, rate: r }) => <li key={id}><span>{name(id)}</span><b>{dec(r * 100, 0)} L<small>a los 100 km</small></b><i style={{ '--v': r / Math.max(...rate.from.map((x) => x.rate)) }} /></li>)}
            </ol>
          )}
          {lengths.length > 0 && (
            <table class="lengths">
              <thead><tr><th>Si dura</th><th>Vueltas</th><th>Gasolina</th>{tank && <th>Paradas</th>}</tr></thead>
              <tbody>{lengths.map(({ m, p }) => <tr key={m} class={parseNum(race.min) === m ? 'on' : ''}><th>{m} min</th><td>{p.laps}</td><td>{Math.ceil(p.litres - 1e-9)} L</td>{tank && <td>{p.stops.length}</td>}</tr>)}</tbody>
            </table>
          )}
          {source && <p class="muted">{source}{rival && ` El tiempo es el de tu ${vehicleName(cars.get(rival.vehicleId)!)}.`}</p>}
        </section>
      </div>

      {plan && plan.laps > 1 && (
        <section class="panel sheet crib" aria-label="Chuleta para la carrera">
          <h2>Lo que debe quedarte</h2>
          <p>Litros al pasar por meta. Si llevas menos, estás gastando de más.</p>
          <ol>
            {marks.map((n) => {
              const s = stops.find((q) => q.lap === n)
              return <li key={n}><span>{n === plan.laps ? 'Meta' : `Vuelta ${n}`}</span><b>{dec(Math.max(0, levelAt(plan, perLap!, n)), 1)}</b>{s && <mark>{s.litres < 0.05 ? 'para' : `echa ${Math.ceil(s.litres - 1e-9)} L`}</mark>}</li>
            })}
          </ol>
        </section>
      )}
    </section>
  )
}
