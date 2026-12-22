// Sesión: la carrera en directo, con el aspecto de una torre de tiempos de resistencia (WEC) y los colores de tiempos de F1:
// morado = la mejor vuelta de la sesión, verde = la mejor de ese piloto.
import { useEffect, useRef, useState } from 'preact/hooks'
import './live.css'
import { fmtLapTime } from '../../domain/lapTime'
import { classOf } from '../../domain/results'
import { BrandLogo, logoFile } from '../garage/BrandLogo'
import { coachContext, liveCar } from '../../telemetry/coach'
import { tyreAdvice, zonesOf, type CarData } from '../../telemetry/carInfo'
import { heatOf, tyreWindowFor } from '../../telemetry/tyreWindow'
import { flagKey, shownSession, subscribeLive, type LiveCar } from '../../telemetry/live'

const time = (ms: number) => (ms > 0 ? fmtLapTime(ms) : '—')

const SHORT: Record<string, string> = { hyper: 'HY', lmp2: 'LMP2', lmp3: 'LMP3' }

/** «Ferrari AF Corse 2026 #50:LM» → dorsal 50 y «Ferrari AF Corse 2026». */
function carParts(car: string): { num: string; team: string } {
  const num = /#(\d+)/.exec(car)?.[1] ?? ''
  return { num, team: car.replace(/\s*#\d+.*$/, '') || car }
}

/** La marca del coche, buscada en el modelo y en el nombre; si no hay logo (Genesis, Oreca…), sus primeras letras. */
function Make({ car }: { car: LiveCar }) {
  const words = `${car.model ?? ''} ${carParts(car.car).team}`.trim().split(/\s+/)
  const at = words.findIndex((_, i) => logoFile(words.slice(i, i + 2).join(' ')))
  const name = car.model || words.join(' ')
  return (
    <span class="make" title={name}>
      {at >= 0 ? <BrandLogo make={words.slice(at, at + 2).join(' ')} /> : <i aria-hidden="true">{words[0]?.slice(0, 3)}</i>}
      <em>{car.model ? car.model.replace(/^(Aston Martin|Alfa Romeo|\S+)\s+/i, '') : ''}</em>
    </span>
  )
}

/** El nombre como en la tele: inicial y apellido destacado. */
function Name({ name }: { name: string }) {
  const parts = name.trim().split(/\s+/)
  return parts.length > 1 ? <>{parts[0][0]}. <b>{parts.slice(1).join(' ')}</b></> : <b>{name}</b>
}

/** El neumático visto de lado, como en la retransmisión: goma negra, bandas del color del compuesto en el flanco, llanta e inicial. */
function Tyre({ name }: { name: string }) {
  if (!name) return <span class="tyre none">—</span>
  const first = name.split('/')[0].trim()
  const key = /soft|bland/i.test(first) ? 'soft' : /medi/i.test(first) ? 'medium' : /hard|dur/i.test(first) ? 'hard' : /inter/i.test(first) ? 'inter' : /wet|lluv|rain/i.test(first) ? 'wet' : 'other'
  return (
    <svg class={`tyre ${key}`} viewBox="0 0 40 40" role="img" aria-label={`Neumático ${name}`}>
      <title>{name}</title>
      <circle class="rubber" cx="20" cy="20" r="19" />
      {/* dos arcos de flanco, con hueco arriba y abajo para la marca del fabricante */}
      <path class="band" d="M16 5.55 A15 15 0 0 0 16 34.45 M24 5.55 A15 15 0 0 1 24 34.45" />
      <circle class="rim" cx="20" cy="20" r="10.5" />
      <text x="20" y="20" dy="0.36em" text-anchor="middle">{first[0]?.toUpperCase()}</text>
    </svg>
  )
}

const secs = (s: number) => s.toFixed(s < 10 ? 3 : 1)
/** Diferencia como en la torre de la tele: segundos, o vueltas si va doblado. */
const behind = (s?: number, laps?: number) => (laps && laps > 0 ? `+${laps} V` : s !== undefined && s > 0 ? `+${secs(s)}` : '—')

/** Los tres sectores de la última vuelta con los colores de F1: morado el mejor de todos, verde el mejor suyo, amarillo lo demás. */
function Sectors({ car, best }: { car: LiveCar; best: number[] }) {
  return (
    <span class="sectors">
      {[0, 1, 2].map((i) => {
        const t = car.sec?.[i] ?? 0
        const label = `Sector ${i + 1}: ${t > 0 ? (t / 1000).toFixed(3) : 'sin tiempo'}`
        return <i key={i} class={tone(car, best, i)} title={label} aria-label={label} />
      })}
    </span>
  )
}

const tone = (car: LiveCar, best: number[], i: number) => {
  const t = car.sec?.[i] ?? 0, own = car.own?.[i] ?? 0
  return t <= 0 ? 'no' : t <= best[i] ? 'purple' : own > 0 && t <= own ? 'green' : 'yellow'
}
const sector = (ms: number) => (ms <= 0 ? '—' : ms < 60_000 ? (ms / 1000).toFixed(3) : fmtLapTime(ms))

/** La goma que le queda a un rival: manda la rueda más gastada; las cuatro salen al pasar por encima. */
function Wear({ wheels }: { wheels?: number[] | null }) {
  if (!wheels?.length) return <>—</>
  const left = Math.min(...wheels)
  const all = wheels.map((w, i) => `${WHEEL_NAMES[i]}: ${w} %`).join(' · ')
  return <span class={`rival-wear ${wearTone(left)}`} title={all} aria-label={all} style={{ '--v': left }}>{left}<small>%</small></span>
}

export type TowerCar = LiveCar & { out?: string; gone?: boolean }

/** La torre de tiempos. Con `final` es una clasificación guardada: sin última vuelta, con las vueltas completadas y quién abandonó. */
export function Tower({ cars, race, final, title }: { cars: TowerCar[]; race: boolean; final?: boolean; title?: string }) {
  const [only, setOnly] = useState<string>()
  const fastest = Math.min(...cars.map((c) => (c.best > 0 ? c.best : Infinity)))
  const best = [0, 1, 2].map((i) => Math.min(...cars.flatMap((c) => [c.sec?.[i] ?? 0, c.own?.[i] ?? 0]).filter((t) => t > 0), Infinity))
  const classes = [...new Map(cars.map((c) => [classOf(c.cls).key, classOf(c.cls).label])).entries()].filter(([, label]) => label)
  const filter = classes.some(([k]) => k === only) ? only : undefined
  const shown = filter ? cars.filter((c) => classOf(c.cls).key === filter) : cars
  const hasGaps = cars.some((c) => c.gap !== undefined)
  const hasSecs = cars.some((c) => c.sec !== undefined) // aunque aún no haya tiempos: las columnas no aparecen y desaparecen
  const hasTyres = !final || cars.some((c) => c.tyre)
  const hasFuel = !final && cars.some((c) => (c.fuel ?? -1) >= 0)
  const hasWear = !final && cars.some((c) => c.wear)
  const holder = cars.find((c) => c.best > 0 && c.best === fastest)
  const inClass = new Map<string, number>()
  const multi = classes.length > 1
  // conduciendo no se puede desplazar la tabla: tu fila se mantiene centrada, salvo que la estés moviendo tú
  const box = useRef<HTMLDivElement>(null)
  const held = useRef(0)
  const hold = () => { held.current = Date.now() }
  useEffect(() => {
    const el = box.current, row = el?.querySelector<HTMLElement>('tr.me')
    if (final || !el || !row || Date.now() - held.current < 8000) return
    const h = row.offsetHeight // en saltos de fila entera: ninguna queda a medias bajo la cabecera
    el.scrollTop = Math.round((row.offsetTop - (el.clientHeight - h) / 2) / h) * h
  })
  // en prácticas y clasificación, como en la tele: cuánto más lenta es su mejor vuelta que la del líder y que la del de delante
  const delta = (c: LiveCar, ref?: LiveCar) => (ref && c.best > 0 && ref.best > 0 && c.best >= ref.best ? `+${((c.best - ref.best) / 1000).toFixed(3)}` : '—')
  return (
    <div class="tower">
      <div class="title">
        <b>{title ?? (race ? 'Carrera' : 'Prácticas y clasificación')}</b>
        {multi ? (
          <div class="classes" role="group" aria-label="Categoría">
            <button type="button" aria-pressed={!filter} onClick={() => setOnly(undefined)}>General <em>{cars.length}</em></button>
            {classes.map(([k, label]) => {
              const first = cars.find((c) => classOf(c.cls).key === k)!
              return <button type="button" key={k} class={k} aria-pressed={filter === k} title={`Líder: ${first.name}`} onClick={() => setOnly(k)}>{label} <em>{cars.filter((c) => classOf(c.cls).key === k).length}</em></button>
            })}
          </div>
        ) : <span />}
        <small>{shown.length} coches{shown.some((c) => c.pit) ? ` · ${shown.filter((c) => c.pit).length} en boxes` : ''}</small>
      </div>
      <div class="scroll" ref={box} onWheel={hold} onPointerDown={hold}>
        <table>
          <thead>
            <tr>
              <th>P</th>{multi && <th class="c-cat">Clase</th>}<th class="c-driver">Piloto</th><th class="c-make">Coche</th>{(!final || race) && <th class="c-laps">{final ? 'Vueltas' : 'Vuelta'}</th>}
              {hasGaps && <><th>Dif.</th><th class="c-int">Int.</th></>}
              {hasSecs && <><th class="c-sec">Sectores</th><th class="c-s">S1</th><th class="c-s">S2</th><th class="c-s">S3</th></>}
              {!final && <th>Última</th>}<th class="c-best">Mejor</th>{hasTyres && <th>Neum.</th>}{hasWear && <th class="c-rival">Goma</th>}{hasFuel && <th class="c-rival">Gas.</th>}
            </tr>
          </thead>
          <tbody>
            {shown.map((c) => {
              const k = classOf(c.cls), { num, team } = carParts(c.car)
              const pos = (inClass.get(k.key) ?? 0) + 1
              inClass.set(k.key, pos)
              const battle = race && !!c.int && c.int > 0 && c.int < 1 && !c.intLaps && c.place > 1
              return (
                <tr key={c.id} class={`${k.key}${c.me ? ' me' : ''}${c.pit ? ' in-pit' : ''}${c.gone ? ' gone' : ''}`}>
                  <td class="pos"><span>{filter ? pos : c.place || '–'}</span></td>
                  {multi && <td class="c-cat"><span class="cat" title={k.label}><em>{pos}<i>º</i></em><b>{SHORT[k.key] ?? (k.label.replace(/^LM(?=GT)/, '') || '—')}</b></span></td>}
                  <td class="driver"><Name name={c.name} />{c.pit && <span class="pit">PIT</span>}<small>{team}{c.stops ? ` · ${c.stops} ${c.stops === 1 ? 'parada' : 'paradas'}` : ''}</small></td>
                  <td class="c-make"><span class="car"><Make car={c} />{num && <span class="num">#{num}</span>}</span></td>
                  {(!final || race) && <td class="c-laps">{final ? c.laps : c.laps + 1}</td>}
                  {hasGaps && (
                    <>
                      <td class="t">{c.out ?? (c.place === 1 ? 'Líder' : race ? behind(c.gap, c.gapLaps) : delta(c, cars[0]))}</td>
                      <td class={`t c-int${battle ? ' battle' : ''}`}>{c.place === 1 ? '—' : race ? behind(c.int, c.intLaps) : delta(c, cars[cars.indexOf(c) - 1])}</td>
                    </>
                  )}
                  {hasSecs && (
                    <>
                      <td class="c-sec"><Sectors car={c} best={best} /></td>
                      {[0, 1, 2].map((i) => <td key={i} class={`t c-s ${tone(c, best, i)}`}><span>{sector(c.sec?.[i] ?? 0)}</span></td>)}
                    </>
                  )}
                  {!final && <td class={`t${c.last > 0 && c.last === fastest ? ' purple' : c.last > 0 && c.last === c.best ? ' green' : ''}`}><span>{time(c.last)}</span></td>}
                  <td class={`t c-best${c.best > 0 && c.best === fastest ? ' purple' : ''}`}><span>{time(c.best)}</span></td>
                  {hasTyres && <td><Tyre name={c.tyre} /></td>}
                  {hasWear && <td class="c-rival"><Wear wheels={c.wear} /></td>}
                  {hasFuel && <td class="c-rival gas">{(c.fuel ?? -1) >= 0 ? <>{Math.round(c.fuel!)}<small>L</small></> : '—'}</td>}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {holder && <p class="fastest"><b>Vuelta rápida</b><span>{holder.name}</span><em>{time(holder.best)}</em></p>}
    </div>
  )
}

/** Qué ondea (color, nombre) y qué tienes que hacer. */
const FLAGS: Record<string, [string, string, string]> = {
  formation: ['formation', 'Formación', 'Mantén tu posición'],
  start: ['formation', 'Salida', 'Atento al semáforo'],
  green: ['green', 'Bandera verde', 'Pista libre'],
  fcy: ['yellow', 'Amarilla', 'En todo el circuito: no adelantes'],
  yellow: ['yellow', 'Amarilla', 'Peligro en pista: no adelantes'],
  blue: ['blue', 'Bandera azul', 'Deja pasar al de detrás'],
  white: ['formation', 'Bandera blanca', 'Coche lento delante'],
  last: ['formation', 'Última vuelta', 'Bandera blanca'],
  black: ['black', 'Bandera negra', 'Entra en boxes'],
  repair: ['repair', 'Negra y naranja', 'Avería: entra en boxes'],
  red: ['red', 'Bandera roja', 'Sesión parada: reduce y a boxes'],
  chequered: ['chequered', 'A cuadros', 'Sesión terminada'],
}
const clock = (s: number) => `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`

const ZONES: Record<string, string> = { Ext: 'Exterior', Cen: 'Centro', Int: 'Interior' }
const WHEEL_NAMES = ['Delantera izquierda', 'Delantera derecha', 'Trasera izquierda', 'Trasera derecha']
// si el juego calla (boxes, menú, cerrado) se ve lo último en vez de desaparecer, también al reabrir la app
const CAR_KEY = 'racelife-last-car'
let lastCar: { car: CarData; laps?: number } | undefined = storedCar()
let carSavedAt = 0
function storedCar() {
  try {
    const s = JSON.parse(localStorage.getItem(CAR_KEY) ?? 'null')
    return s?.car && Array.isArray(s.car.wear) ? s : undefined
  } catch {
    return undefined
  }
}
function myCarNow() {
  const car = liveCar()
  if (!car) return lastCar
  lastCar = { car, laps: coachContext().fuelLaps }
  if (Date.now() - carSavedAt > 3000) {
    carSavedAt = Date.now()
    try { localStorage.setItem(CAR_KEY, JSON.stringify(lastCar)) } catch { /* sin almacenamiento */ }
  }
  return lastCar
}

/** La gasolina de un vistazo: vueltas en grande, una barra con la marca de lo que hace falta para acabar, y la estimación. */
function Fuel({ litres, tank, laps }: { litres: number; tank?: number; laps?: number }) {
  const level = tank && tank > 0 && litres >= 0 ? Math.min(1, litres / tank) : undefined
  const tone = (laps !== undefined && laps < 2) || (level !== undefined && level < 0.1) ? 'low' : (laps !== undefined && laps < 4) || (level !== undefined && level < 0.2) ? 'mid' : ''
  const live = shownSession(Date.now()).data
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
      <header><b>Gasolina</b>{tone === 'low' && <strong>Reposta</strong>}</header>
      <p class="big"><b>{laps !== undefined ? laps.toFixed(1) : '—'}</b><small>vueltas que quedan</small></p>
      {level !== undefined && (
        <div class="fuel-bar" role="img" aria-label={`Depósito al ${Math.round(level * 100)} %`}>
          <u style={{ width: `${level * 100}%` }} />
          {needed !== undefined && tank && needed <= tank && <s style={{ left: `${(needed / tank) * 100}%` }} title="Lo que hace falta para acabar" />}
        </div>
      )}
      <div class="stats">
        <div><small>Depósito</small><b>{litres > 0 ? `${litres.toFixed(1)} L` : '—'}</b></div>
        <div><small>Por vuelta</small><b>{perLap !== undefined ? `${perLap.toFixed(2)} L` : '—'}</b></div>
        <div><small>Autonomía</small><b>{minutes !== undefined ? `${Math.round(minutes)} min` : '—'}</b></div>
      </div>
      <p class={`estimate ${missing === undefined ? '' : missing > 0 ? 'short' : 'ok'}`}>
        {perLap === undefined ? 'La estimación sale al completar una vuelta'
          : missing === undefined ? `Con esto haces ${Math.floor(laps!)} vueltas más`
            : missing > 0 ? <>Faltan <b>{Math.ceil(missing)} L</b> para las {toGo} vueltas que quedan</>
              : <>Llegas al final, sobran <b>{Math.floor(-missing)} L</b></>}
      </p>
    </div>
  )
}

/** Goma que queda: verde, ámbar por debajo de 80 y rojo por debajo de 60. */
const wearTone = (left?: number) => (left === undefined ? 'none' : left < 60 ? 'bad' : left < 80 ? 'worn' : 'good')

/** Mis ruedas, zona por zona, alrededor del coche, y el combustible al lado. */
function MyCar() {
  const kept = myCarNow(), car = kept?.car
  if (!car) return <div class="rig empty"><b>TU COCHE</b><p>Sal a pista: aquí verás tus ruedas y el combustible.</p></div>
  const laps = kept.laps
  const num = (v: number | undefined, min: number, digits = 0) => (v !== undefined && v > min ? v.toFixed(digits) : '—')
  const wheel = (i: number) => {
    const z = zonesOf(car, i)
    const temp = car.core?.[i], wear = car.wear?.[i]
    const left = wear !== undefined && wear > 0 && wear <= 100 ? Math.round(wear) : undefined
    const shown = shownSession(Date.now()).data
    const limits = tyreWindowFor(shown?.game, `${shown?.cars.find((c) => c.me)?.cls ?? ''} ${car.car ?? ''}`)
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
    return (
      <div class={`wheel${flat ? ' flat' : ''}`} role="group" aria-label={WHEEL_NAMES[i]}>
        <header>
          <div>
            <b>{WHEEL_NAMES[i]}</b>
            <p class={notes.length ? 'warn' : 'ok'}>{notes.length ? notes.join(' · ') : z ? 'Equilibrada' : 'Sin zonas'}</p>
          </div>
          <div class={`wear ${wearTone(left)}`} style={{ '--v': left ?? 0 }} role="meter" aria-label="Goma que queda" aria-valuemin={0} aria-valuemax={100} aria-valuenow={left}>
            <span>{left === undefined ? '—' : left}<small>%</small></span>
            <i />
          </div>
        </header>
        <div class="tread">
          {bands.map(([label, t]) => (
            <div key={label} class={t !== undefined && t > 0 ? heatOf(t, limits) : 'nodata'} aria-label={`${ZONES[label] ?? label}: ${num(t, 0)} grados`}>
              <b>{num(t, 0)}°</b><small>{ZONES[label] ?? label}</small>
            </div>
          ))}
        </div>
        <div class="stats">
          <div><small>Presión</small><b>{num(car.press?.[i], 1, 1)}</b></div>
          <div><small>Freno</small><b>{num(car.brakes?.[i], 1)}°</b></div>
          <div><small>Carcasa</small><b>{num(temp, 0)}°</b></div>
          {car.deep && <div><small>Interna</small><b>{num(car.deep[i], 0)}°</b></div>}
        </div>
      </div>
    )
  }
  return (
    <div class="rig">
      <div class="wheels">{[0, 1, 2, 3].map(wheel)}</div>
      <Fuel litres={car.fuel} tank={car.tank} laps={laps} />
    </div>
  )
}

export function Live() {
  const [, setTick] = useState(0)
  useEffect(() => {
    const off = subscribeLive(() => setTick((n) => n + 1))
    const id = setInterval(() => setTick((n) => n + 1), 1000) // para darse cuenta de que han dejado de llegar datos
    return () => { off(); clearInterval(id) }
  }, [])
  const { data: live, on } = shownSession(Date.now())
  const lap = live?.cars.length ? Math.max(...live.cars.map((c) => c.laps)) + 1 : undefined
  const flag = FLAGS[flagKey((on ? live?.flag : undefined) ?? liveCar()?.flag, on ? live?.session?.phase : undefined) ?? '']
  return (
    <section class="live">
      <header class="live-head">
        {live && (
          // como en la tele: el reloj y la vuelta, arriba a la izquierda, que es donde se mira
          <div class="clocks">
            {live.session && live.session.left >= 0 ? (
              <div class="clock time"><small>{live.session.race ? 'Queda de carrera' : 'Queda de sesión'}</small><b>{live.session.race && live.session.left === 0 ? 'Última vuelta' : clock(live.session.left)}</b></div>
            ) : live.session?.race && live.session.laps && lap !== undefined ? (
              <div class="clock time"><small>Vueltas que quedan</small><b>{Math.max(0, live.session.laps - lap + 1)}</b></div>
            ) : null}
            {lap !== undefined && <div class="clock"><small>Vuelta</small><b>{lap}{live.session?.race && live.session.laps ? <em>/{live.session.laps}</em> : null}</b></div>}
          </div>
        )}
        <div class="where">
          <div class="line"><h1>Sesión</h1>{live && (on ? <span class="onair">En directo</span> : <span class="offair">Última sesión · {new Date(live.at).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>)}</div>
          {live && <p><b>{live.track || live.game}</b><small>{live.game}{live.session ? ` · Aire ${Math.round(live.session.air)} °C · Pista ${Math.round(live.session.road)} °C` : ''}</small></p>}
        </div>
      </header>
      {flag && (
        <div class={`flagbar ${flag[0]}`} role="status">
          <i aria-hidden="true" />
          <p><b>{flag[1]}</b><span>{flag[2]}</span></p>
          <i aria-hidden="true" />
        </div>
      )}
      {!live && liveCar() && <MyCar />}
      {!live ? (
        <>
          <p class="empty-state">Entra en pista y aquí verás la sesión en directo.<a class="cta" href="#/ajustes/juego">Configurar mi juego</a></p>
          <p class="muted">Tabla completa: rFactor 2, Le Mans Ultimate (con neumáticos de los rivales), RaceRoom (con neumáticos) Automobilista 2 (solo el neumático de tu coche) e iRacing (temperaturas y desgaste, al parar en box).</p>
        </>
      ) : (
        <div class="live-grid">
          {live.cars.length > 0 ? <Tower cars={live.cars} race={live.session?.race ?? false} /> : <p class="muted">{live.game} no dice quién es cada coche: no hay tabla en directo.</p>}
          <aside class="side">
            <MyCar />
          </aside>
        </div>
      )}
    </section>
  )
}
