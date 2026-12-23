// Tu coche en Sesión: las cuatro ruedas zona por zona y la gasolina.
import { readLocal, writeLocal } from '../../lib/store'
import { tyreAdvice, zonesOf, type CarData } from '../../telemetry/carInfo'
import { coachContext, liveCar } from '../../telemetry/coach'
import { shownSession, type Live as LiveData } from '../../telemetry/live'
import { heatOf, tyreWindowFor } from '../../telemetry/tyreWindow'
import { WHEEL_NAMES, wearTone } from './wheels'

// el calor de la goma: azul fría, verde en su sitio, naranja pasada, rojo quemándose
const HEAT = { cold: '#1d5fae', inWindow: '#1b7a3d', warm: '#b26a00', hot: '#c22a1f', none: '#33333a' }
const ZONES: Record<string, string> = { Ext: 'Exterior', Cen: 'Centro', Int: 'Interior' }
// si el juego calla (boxes, menú, cerrado) se ve lo último en vez de desaparecer, también al reabrir la app
const CAR_KEY = 'racelife-last-car'
let lastCar: { car: CarData; laps?: number } | undefined = storedCar()
let carSavedAt = 0
function storedCar() {
  const s = readLocal(CAR_KEY) as { car: CarData; laps?: number } | null | undefined
  return s?.car && Array.isArray(s.car.wear) ? s : undefined
}
function myCarNow() {
  const car = liveCar()
  if (!car) return lastCar
  lastCar = { car, laps: coachContext().fuelLaps }
  if (Date.now() - carSavedAt > 3000) {
    carSavedAt = Date.now()
    writeLocal(CAR_KEY, lastCar)
  }
  return lastCar
}

/** La gasolina de un vistazo: vueltas en grande, una barra con la marca de lo que hace falta para acabar, y la estimación. */
function Fuel({ litres, tank, laps, live }: { litres: number; tank?: number; laps?: number; live?: LiveData }) {
  const level = tank && tank > 0 && litres >= 0 ? Math.min(1, litres / tank) : undefined
  const tone = (laps !== undefined && laps < 2) || (level !== undefined && level < 0.1) ? 'low' : (laps !== undefined && laps < 4) || (level !== undefined && level < 0.2) ? 'mid' : ''
  const me = live?.cars.find((c) => c.me)
  const lapMs = me ? (me.last > 0 ? me.last : me.best) : 0
  const perLap = laps !== undefined && laps > 0 ? litres / laps : undefined
  const minutes = laps !== undefined && lapMs > 0 ? (laps * lapMs) / 60_000 : undefined
  const session = live?.session
  // vueltas que quedan de carrera: las que caben en el tiempo, más la que se hace al acabarse
  const toGo = !session?.race ? undefined
    : session.left > 0 && lapMs > 0 ? Math.ceil((session.left * 1000) / lapMs) + 1
      : session.left < 0 && session.laps && me ? Math.max(0, session.laps - me.laps) : undefined
  const needed = toGo !== undefined && perLap !== undefined ? toGo * perLap : undefined
  const missing = needed !== undefined ? needed - litres : undefined
  return (
    <div class={`fuel ${tone}`} role="group" aria-label="Gasolina">
      <header><h2>Gasolina</h2>{tone === 'low' && <strong>Reposta</strong>}</header>
      {laps !== undefined
        ? <p class="big"><b>{laps.toFixed(1)}</b><span>vueltas te quedan</span></p>
        : <p class="big"><b>{litres > 0 ? litres.toFixed(1) : '—'}</b><span>litros en el depósito</span></p>}
      {level !== undefined && (
        <div class="fuel-bar" role="img" aria-label={`Depósito al ${Math.round(level * 100)} %`}>
          <u style={{ width: `${level * 100}%` }} />
          {needed !== undefined && tank && needed <= tank && <s style={{ left: `${(needed / tank) * 100}%` }} title="Lo que hace falta para acabar" />}
        </div>
      )}
      <dl>
        {laps !== undefined && <div><dt>Depósito</dt><dd>{litres > 0 ? `${litres.toFixed(1)} L` : '—'}</dd></div>}
        {perLap !== undefined && <div><dt>Por vuelta</dt><dd>{perLap.toFixed(2)} L</dd></div>}
        {minutes !== undefined && <div><dt>Autonomía</dt><dd>{Math.round(minutes)} min</dd></div>}
        {laps === undefined && level !== undefined && <div><dt>Caben</dt><dd>{Math.round(tank!)} L</dd></div>}
      </dl>
      <p class={`estimate ${missing === undefined ? '' : missing > 0 ? 'short' : 'ok'}`}>
        {perLap === undefined ? 'La estimación sale al completar una vuelta'
          : missing === undefined ? `Con esto haces ${Math.floor(laps!)} vueltas más`
            : missing > 0 ? <>Faltan <b>{Math.ceil(missing)} L</b> para las {toGo} vueltas que quedan</>
              : <>Llegas al final, sobran <b>{Math.floor(-missing)} L</b></>}
      </p>
    </div>
  )
}

/** Mis ruedas, zona por zona, alrededor del coche, y el combustible al lado. */
export function MyCar() {
  const kept = myCarNow(), car = kept?.car
  if (!car) return <div class="rig empty"><b>TU COCHE</b><p>Sal a pista: aquí verás tus ruedas y el combustible.</p></div>
  const laps = kept.laps
  const live = shownSession(Date.now()).data
  const limits = tyreWindowFor(live?.game, `${live?.cars.find((c) => c.me)?.cls ?? ''} ${car.car ?? ''}`)
  const num = (v: number | undefined, min: number, digits = 0) => (v !== undefined && v > min ? v.toFixed(digits) : '—')
  const wheel = (i: number) => {
    const side = i % 2 ? 'right' : ''
    const z = zonesOf(car, i)
    const temp = car.core?.[i], wear = car.wear?.[i]
    const left = wear !== undefined && wear > 0 && wear <= 100 ? Math.round(wear) : undefined
    const advice = z && tyreAdvice(z, limits, temp, car.press?.[i])
    // como se ve el coche desde arriba: la zona interior de cada rueda, hacia el centro
    const bands: [string, number | undefined][] = z
      ? i % 2 === 0 ? [['Ext', z.outer], ['Cen', z.middle], ['Int', z.inner]] : [['Int', z.inner], ['Cen', z.middle], ['Ext', z.outer]]
      : [['Goma', temp]]
    const flat = car.flat?.[i]
    const notes = flat === 2 ? ['Arrancada'] : flat === 1 ? ['Pinchazo'] : advice?.cold ? ['Goma fría'] : [
      advice?.pressure && `${advice.pressure === 'sobra' ? 'Sobra' : 'Falta'} presión`,
      advice?.camber && `${advice.camber === 'mucha' ? 'Mucha' : 'Poca'} caída`,
    ].filter(Boolean)
    const heat = (n: number) => HEAT[bands[n]?.[1] ? heatOf(bands[n][1]!, limits) : 'none']
    return (
      <>
        <header class={side}>
          <b>{WHEEL_NAMES[i]}</b>
          <p class={notes.length ? 'warn' : 'ok'}>{notes.length ? notes.join(', ') : z ? 'Equilibrada' : 'Sin zonas'}</p>
          <div class={`wear ${wearTone(left)}`} style={{ '--v': left ?? 0 }}>
            <span role="meter" aria-label={`Goma que queda, ${WHEEL_NAMES[i]}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={left}>{left === undefined ? '—' : left}<small>%</small></span>
            <i />
          </div>
        </header>
        <div class={`tread ${side} ${flat ? 'flat' : ''}`} style={{ '--a': heat(0), '--b': heat(bands.length > 1 ? 1 : 0), '--c': heat(bands.length > 1 ? 2 : 0) }}>
          {bands.map(([label, t]) => <div key={label} aria-label={`${ZONES[label] ?? label}: ${num(t, 0)} grados`}><b>{num(t, 0)}°</b><small>{ZONES[label] ?? label}</small></div>)}
        </div>
      </>
    )
  }
  const rows: [string, number[] | undefined, number, number, string][] = [
    ['Presión', car.press, 1, 1, ''], ['Freno', car.brakes, 1, 0, '°'], ['Carcasa', car.core, 0, 0, '°'], ...(car.deep ? [['Interna', car.deep, 0, 0, '°'] as [string, number[], number, number, string]] : []),
  ]
  const axle = (l: number) => (
    <div class="axle" key={l}>
      {wheel(l)}
      <table>
        <tbody>
          {rows.map(([label, v, min, digits, unit]) => <tr key={label}><td>{num(v?.[l], min, digits)}{unit}</td><th scope="row">{label}</th><td>{num(v?.[l + 1], min, digits)}{unit}</td></tr>)}
        </tbody>
      </table>
      {wheel(l + 1)}
    </div>
  )
  return (
    <div class="rig">
      <div class="wheels">{axle(0)}{axle(2)}</div>
      <Fuel litres={car.fuel} tank={car.tank} laps={laps} live={live} />
    </div>
  )
}
