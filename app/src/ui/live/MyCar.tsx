// Tu coche en Sesión: las cuatro ruedas zona por zona y la gasolina.
import { dec } from '../../lib/format'
import { damageReport, tyreAdvice, zonesOf, type CarData } from '../../telemetry/carInfo'
import type { Live } from '../../telemetry/live'
import type { Wall } from '../../telemetry/pitwall'
import { lapMsOf, shortName, fuelPlan, supply, WORN, type FuelPlan, type RaceView } from '../../telemetry/race'
import { tyreWindowFor, type TyreWindow } from '../../telemetry/tyreWindow'
import { Roll } from './roll'
import { WHEEL_NAMES, wearTone } from './wheels'

const RUBBER = '#26282b', GOOD = '#1d8344', COLD = '#1b62b8', WARM = '#c47600', HOT = '#d4301f'
/** El color de la goma: verde en su sitio, azul fría, naranja pasada y roja a los 30° de más; negra si no hay dato. */
function heat(t: number | undefined, w: TyreWindow): string {
  if (!t) return RUBBER
  const mix = (a: string, b: string, p: number) => `color-mix(in oklab, ${b} ${Math.round(Math.min(1, Math.max(0, p)) * 100)}%, ${a})`
  return t < w.lowC ? mix(GOOD, COLD, (w.lowC - t) / 15) : t <= w.highC + 15 ? mix(GOOD, WARM, (t - w.highC) / 12) : mix(WARM, HOT, (t - w.highC - 15) / 15)
}
const SPAN = 25 // grados que se ven a cada lado de su sitio
/** La temperatura de las dos ruedas de un eje, contra la que les va bien. */
function HeatScale({ temps, w }: { temps: (number | undefined)[]; w: TyreWindow }) {
  const at = (t: number) => Math.min(100, Math.max(0, ((t - w.lowC + SPAN) / (w.highC - w.lowC + 2 * SPAN)) * 100))
  if (!temps.some(Boolean)) return null
  return (
    <div class="heat" role="group" aria-label="Temperatura de las ruedas">
      <small>Buena: {w.lowC} a {w.highC}°</small>
      {temps.map((t, i) => <p key={i}><span>{i ? 'Der.' : 'Izq.'}</span><i class={!t ? 'none' : t < w.lowC ? 'cold' : t > w.highC + 15 ? 'hot' : t > w.highC ? 'warm' : ''} style={{ '--from': at(w.lowC), '--to': at(w.highC), '--at': t ? at(t) : 0 }} role="img" aria-label={t ? `${Math.round(t)} grados` : 'Sin dato'} /></p>)}
    </div>
  )
}
const ZONES: Record<string, string> = { Ext: 'Exterior', Cen: 'Centro', Int: 'Interior' }
/** Lo que queda de carrera en una línea: hasta dónde llegas con lo que llevas y el tramo en el que cabe la parada. */
function Stint({ plan, lap, done, toGo, laps, unit }: { plan: FuelPlan; lap: number; done: number; toGo: number; laps: number; unit: string }) {
  const at = (l: number) => Math.min(100, Math.max(0, ((l - lap) / toGo) * 100)), open = lap >= plan.from, soon = open && plan.to - lap <= 3
  return (
    <div class={`stint${soon ? ' soon' : ''}`} style={{ '--have': at(lap + done + laps), '--from': at(plan.from), '--to': at(plan.to) }}>
      <p>{plan.from === plan.to ? <>Para en la vuelta <b>{plan.to}</b></> : open ? <>Puedes parar hasta la vuelta <b>{plan.to}</b></> : <>Para entre las vueltas <b>{plan.from}</b> y <b>{plan.to}</b></>}</p>
      <i role="presentation" />
      <small><span>Vuelta {lap + 1}</span><span>Meta: vuelta {lap + toGo}</span></small>
      {plan.save && <p class="save">Gastando <b>{dec(plan.save, 2)} {unit}</b> por vuelta {plan.stops > 1 ? 'te quitas una parada' : 'llegas sin parar'}</p>}
    </div>
  )
}

/** La gasolina, o la energía virtual si se acaba antes, contada en vueltas: las que quedan en grande, el depósito partido en vueltas con la marca de la meta, y si llegas. */
function Fuel({ car, fuelLaps, live, race }: { car: CarData; fuelLaps?: number; live?: Live; race: RaceView }) {
  const { energy, have: litres, tank, laps, unit } = supply(car, fuelLaps, race), other = !car.energy ? undefined : energy ? { name: 'Gasolina', v: car.fuel, unit: 'L' } : { name: 'Energía', v: car.energy, unit: '%' }
  const level = tank && tank > 0 && litres >= 0 ? Math.min(1, litres / tank) : undefined
  const me = live?.cars.find((c) => c.me)
  const lapMs = lapMsOf(me)
  const perLap = laps !== undefined && laps > 0 ? litres / laps : undefined
  const full = tank && perLap ? tank / perLap : undefined
  const minutes = laps !== undefined && lapMs > 0 ? (laps * lapMs) / 60_000 : undefined
  const { toGo, stop, done = 0 } = race, used = energy ? race.energy?.used : race.used
  const spare = toGo !== undefined && laps !== undefined ? laps - (toGo - done) : undefined
  const ends = spare !== undefined && spare >= 0
  const lap = me?.laps ?? 0
  const plan = perLap !== undefined && toGo ? fuelPlan({ litres, tank, laps: laps!, toGo, lap, done }) : undefined
  const tone = ends ? '' : (laps !== undefined && laps < 2) || (level !== undefined && level < 0.1) ? 'low' : (laps !== undefined && laps < 4) || (level !== undefined && level < 0.2) ? 'mid' : ''
  const scale = full ?? (laps === undefined ? undefined : Math.max(laps, toGo ?? 0))
  const step = scale === undefined ? 0 : scale <= 24 ? 1 : scale <= 60 ? 2 : 5 // cuántas vueltas es cada tramo del depósito
  const fill = level ?? (scale ? laps! / scale : undefined)
  const part = (k: number) => <Roll v={laps ?? Math.max(0, litres)} f={(v) => dec(v).split(',')[k]} />
  const n = (v: number) => { const t = dec(v).replace(',0', ''); return `${t} ${t === '1' ? 'vuelta' : 'vueltas'}` }
  return (
    <div class={`fuel ${tone}`} role="group" aria-label={energy ? 'Energía' : 'Gasolina'}>
      <header><h2>{energy ? 'Energía' : 'Gasolina'}</h2>{tone === 'low' && <strong>Reposta</strong>}</header>
      <p class="big"><b class={laps === undefined && litres <= 0 ? 'nil' : ''}>{laps === undefined && litres <= 0 ? '—' : <>{part(0)}<i>,{part(1)}</i></>}</b><span>{laps !== undefined ? 'vueltas te quedan' : 'litros en el depósito'}</span></p>
      {fill !== undefined && (
        <div class="tank" role="img" aria-label={`${energy ? 'Energía' : 'Depósito'} al ${Math.round(fill * 100)} %${full ? `; lleno da para ${Math.floor(full)} vueltas` : ''}`} style={{ '--level': fill, '--parts': scale ? scale / step : 10, '--goal': scale && toGo !== undefined ? (toGo - done) / scale : undefined }}>
          <u />
          {scale !== undefined && toGo !== undefined && toGo > 0 && toGo <= scale && <s><span>Meta</span></s>}
        </div>
      )}
      <p class={`estimate ${ends ? 'ok' : plan && lap >= plan.to - 2 ? 'short' : ''}`}>
        {perLap === undefined ? 'Da una vuelta y te digo cuántas quedan.'
          : spare === undefined ? (me && me.laps >= 0 ? <>Entra a boxes como tarde en la vuelta <b>{me.laps + Math.max(1, Math.floor(laps!))}</b>.</> : <>Te da para <b>{Math.floor(laps!)}</b> vueltas enteras.</>)
            : ends ? <>Llegas a meta y te sobran <b>{n(spare)}</b>.</>
              : plan!.stops > 1 ? <>Te quedan <b>{plan!.stops} paradas</b>: {energy ? 'carga toda la energía' : 'llena el depósito'}.</>
                : <>Te queda una parada: echa <b>{plan!.add} {unit}</b>.</>}
      </p>
      {plan && plan.stops > 0 && <Stint plan={plan} lap={lap} done={done} toGo={toGo!} laps={laps!} unit={unit} />}
      <dl>
        {laps !== undefined && <div><dt>{energy ? 'Queda' : 'Depósito'}</dt><dd>{litres > 0 ? <Roll v={litres} f={dec} /> : '—'}<small>{unit}</small></dd></div>}
        {perLap !== undefined && <div><dt>Por vuelta</dt><dd>{dec(perLap, 2)}<small>{unit}</small></dd></div>}
        {other ? <div><dt>{other.name}</dt><dd><Roll v={other.v} f={dec} /><small>{other.unit}</small></dd></div> : minutes !== undefined && <div><dt>Te dura</dt><dd>{Math.round(minutes)}<small>min</small></dd></div>}
        {plan && used !== undefined && <div><dt>Última vuelta</dt><dd class={used > perLap! * 1.03 ? 'over' : used < perLap! * 0.97 ? 'under' : ''}>{dec(used, 2)}<small>{unit}</small></dd></div>}
        {full !== undefined && !(plan && used !== undefined) && <div><dt>Lleno</dt><dd>{Math.floor(full)}<small>vueltas</small></dd></div>}
        {laps === undefined && level !== undefined && <div><dt>Caben</dt><dd>{Math.round(tank!)}<small>L</small></dd></div>}
      </dl>
      {stop && (
        <p class="stop-now" title={`Medido en ${stop.seen} ${stop.seen === 1 ? 'parada' : 'paradas'} de esta carrera`}><span>Si paras ahora pierdes {Math.round(stop.loss)} s</span><b>Sales {stop.place}º{stop.clsPlace !== stop.place && <small>{stop.clsPlace}º de tu clase</small>}</b>
          {(stop.ahead || stop.behind) && <span>{stop.ahead && stop.behind ? <>Entre {shortName(stop.ahead)} y {shortName(stop.behind)}</> : stop.ahead ? <>Detrás de {shortName(stop.ahead)}</> : <>Delante de {shortName(stop.behind!)}</>}</span>}</p>
      )}
    </div>
  )
}

/** Mis ruedas, zona por zona, alrededor del coche, y el combustible al lado. */
export function MyCar({ wall: { live, car, fuelLaps, race } }: { wall: Wall }) {
  if (!car) return <div class="rig empty"><b>Tu coche</b><p>Sal a pista: aquí verás tus ruedas y el combustible.</p></div>
  const limits = tyreWindowFor(live?.game, `${live?.cars.find((c) => c.me)?.cls ?? ''} ${car.car ?? ''}`)
  const hurt = car.damage?.length === 5 && car.damage.every((d) => d >= 0 && d < 1000) && car.damage.some((d) => d >= 3)
  const rolling = (v: number | undefined, min: number, digits = 0, unit = '') => (v !== undefined && v > min ? <Roll v={v} f={(n) => dec(n, digits) + unit} /> : '—')
  const tempOf = (i: number) => { const z = zonesOf(car, i); return car.core?.[i] || (z && (z.inner + z.middle + z.outer) / 3) || undefined }
  const lap = live?.cars.find((c) => c.me)?.laps ?? 0, has = supply(car, fuelLaps, race), plan = race.toGo && has.laps ? fuelPlan({ litres: has.have, tank: has.tank, laps: has.laps, toGo: race.toGo, lap, done: race.done }) : undefined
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
    const lasts = race.wheels?.[i]
    const tint = (n: number) => heat(bands[n]?.[1], limits)
    return (
      <>
        <header class={side}>
          <b>{WHEEL_NAMES[i]}</b>
          <p class={notes.length ? 'warn' : 'ok'}>{notes.length ? notes.join(', ') : z && 'Equilibrada'}</p>
          {left !== undefined && <div class={`wear ${wearTone(left)}`} style={{ '--v': left }}>
            <span role="meter" aria-label={`Goma que queda, ${WHEEL_NAMES[i]}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={left}>{left}<small>%</small></span>
            {lasts !== undefined && <em class={lasts <= 3 ? 'soon' : ''}>{lasts === 0 ? 'Cámbiala' : `${lasts} ${lasts === 1 ? 'vuelta' : 'vueltas'}`}</em>}
            <i />
          </div>}
        </header>
        <div class={`tread ${side} ${flat ? 'flat' : ''}`} style={{ '--a': tint(0), '--b': tint(bands.length > 1 ? 1 : 0), '--c': tint(bands.length > 1 ? 2 : 0) }}>
          {bands.map(([label, t]) => <div key={label} aria-label={`${ZONES[label] ?? label}: ${t ? Math.round(t) : 'sin dato'} grados`}><b>{rolling(t, 0, 0, '°')}</b><small>{ZONES[label] ?? label}</small></div>)}
        </div>
      </>
    )
  }
  const rows: [string, number[] | undefined, number, number, string][] = [
    ['Presión', car.press, 1, 1, ''], ['Freno', car.brakes, 1, 0, '°'], [car.deepMid ? 'Media' : 'Carcasa', car.core, 0, 0, '°'], ...(car.deepMid ? [['Superficie', car.middle, 0, 0, '°'] as [string, number[], number, number, string]] : []),
  ]
  const first = race.tyre && WHEEL_NAMES[race.tyre.wheel].toLowerCase()
  const axle = (l: number) => (
    <div class="axle" key={l}>
      {wheel(l)}
      <HeatScale temps={[tempOf(l), tempOf(l + 1)]} w={limits} />
      <table>
        <tbody>
          {rows.filter(([, v, min]) => v?.some((x) => x > min)).map(([label, v, min, digits, unit]) => <tr key={label}><td>{rolling(v?.[l], min, digits, unit)}</td><th scope="row">{label}</th><td>{rolling(v?.[l + 1], min, digits, unit)}</td></tr>)}
        </tbody>
      </table>
      {wheel(l + 1)}
    </div>
  )
  return (
    <div class="rig">
      <div class="wheels">
        {axle(0)}{axle(2)}
        {(race.tyre || hurt) && (
          <p class="outlook">
            {race.tyre && <span>Baja <b>{dec(race.tyre.perLap)} %</b> por vuelta. {race.tyre.until === undefined ? <>La <b>{first}</b> ya está por debajo del {WORN} %.</>
              : race.toGo !== undefined && race.tyre.until >= lap + race.toGo ? <><b>Llega a meta</b> sin cambiarla.</>
                : plan?.stops && race.tyre.until >= plan.to ? <><b>Aguanta hasta tu parada</b>.</>
                  : <>La {first} aguanta hasta la vuelta <b>{race.tyre.until}</b>{plan?.stops && race.tyre.until < plan.from ? <>, antes de tu parada</> : ''}.</>}</span>}
            {hurt && <span class="hurt">{damageReport(car.damage)}</span>}
          </p>
        )}
      </div>
      <Fuel car={car} fuelLaps={fuelLaps} live={live} race={race} />
    </div>
  )
}
