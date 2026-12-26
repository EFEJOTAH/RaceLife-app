// La torre de tiempos, con el aspecto de las de resistencia (WEC) y los colores de tiempos de F1:
// morado = la mejor vuelta de la sesión, verde = la mejor de ese piloto. La usan Sesión y los resultados guardados.
import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { fmtLapTime, fmtSector } from '../../domain/lapTime'
import { classOf } from '../../domain/results'
import { dec } from '../../lib/format'
import { apart, type LiveCar } from '../../telemetry/live'
import type { RaceView } from '../../telemetry/race'
import { BrandLogo, logoFile } from '../garage/BrandLogo'
import { useProfile } from '../home/ProfileCard'
import { Roll } from './roll'
import { WHEEL_NAMES, wearTone } from './wheels'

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
export function Tyre({ name }: { name: string }) {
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

/** La placa de clase: el puesto sobre su color y el nombre al lado. */
export function ClassPlate({ place, cls }: { place: number; cls: string }) {
  const k = classOf(cls)
  return <span class="cat" title={k.label}><em>{place}<i>º</i></em><b>{SHORT[k.key] ?? (k.label.replace(/^LM(?=GT)/, '') || '—')}</b></span>
}

const PIT = <b class="pit">PIT</b>
const secs = (s: number) => dec(s, s < 10 ? 3 : 1)
/** Diferencia como en la torre de la tele: segundos, o vueltas si va doblado. */
const behind = (s?: number, laps?: number) => (laps && laps > 0 ? `+${laps} V` : s !== undefined && s > 0 ? <Roll v={s} f={(n) => `+${secs(n)}`} /> : '—')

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

/** La goma que le queda a un rival: manda la rueda más gastada; las cuatro salen al pasar por encima. */
function Wear({ wheels }: { wheels?: number[] | null }) {
  if (!wheels?.length) return <>—</>
  const left = Math.min(...wheels)
  const all = wheels.map((w, i) => `${WHEEL_NAMES[i]}: ${w} %`).join(' · ')
  return <span class={`rival-wear ${wearTone(left)}`} title={all} aria-label={all} style={{ '--v': left }}>{left}<small>%</small></span>
}

/** Lo que un coche es más lento o más rápido que tú por vuelta. */
function Pace({ rate }: { rate?: number }) {
  if (rate === undefined) return <>—</>
  const text = `${dec(Math.abs(rate), 2)} s por vuelta más ${rate < 0 ? 'rápido' : 'lento'} que tú`
  return <span class={Math.abs(rate) < 0.05 ? '' : rate < 0 ? 'faster' : 'slower'} title={text} aria-label={text}>{rate < 0 ? '−' : '+'}{dec(Math.abs(rate), 2)}</span>
}
/** Puestos ganados o perdidos desde la salida. */
function Move({ n }: { n?: number }) {
  if (!n) return null
  const text = `${Math.abs(n)} ${Math.abs(n) === 1 ? 'puesto' : 'puestos'} ${n > 0 ? 'ganados' : 'perdidos'} desde la salida`
  return <span class={n > 0 ? 'up' : 'down'} title={text} aria-label={text}>{n > 0 ? '▲' : '▼'}{Math.abs(n)}</span>
}
/** La distancia de cada coche contigo: con − los que llevas delante, con + los de detrás. */
function toMe(c: LiveCar, me: LiveCar): { text: ComponentChildren; close: boolean } {
  const { laps, s } = apart(me, c)
  if (laps) return { text: `${laps < 0 ? '−' : '+'}${Math.abs(laps)} V`, close: false }
  if (s === undefined) return { text: '—', close: false }
  const sign = c.place < me.place ? '−' : '+'
  return { text: <Roll v={Math.abs(s)} f={(n) => sign + secs(n)} />, close: Math.abs(s) < 1 }
}

const ROW = 42, ROW_MIN = 37 // alto de una fila y lo más que se aprieta
export type TowerCar = LiveCar & { out?: string; gone?: boolean }

/** La torre de tiempos. Con `final` es una clasificación guardada: sin última vuelta, con las vueltas completadas y quién abandonó. */
export function Tower({ cars: given, race, final, title, view }: { cars: TowerCar[]; race: boolean; final?: boolean; title?: string; view?: Pick<RaceView, 'rates' | 'moves'> }) {
  const [only, setOnly] = useState<string>(), pilot = useProfile()?.name
  const cars = pilot ? given.map((c) => (c.me ? { ...c, name: pilot } : c)) : given // en mi fila, el nombre que me he puesto en la app
  const fastest = Math.min(...cars.map((c) => (c.best > 0 ? c.best : Infinity)))
  const best = [0, 1, 2].map((i) => Math.min(...cars.flatMap((c) => [c.sec?.[i] ?? 0, c.own?.[i] ?? 0]).filter((t) => t > 0), Infinity))
  const classes = [...new Map(cars.map((c) => [classOf(c.cls).key, classOf(c.cls).label])).entries()].filter(([, label]) => label)
  const filter = classes.some(([k]) => k === only) ? only : undefined
  const shown = filter ? cars.filter((c) => classOf(c.cls).key === filter) : cars
  const hasGaps = cars.some((c) => c.gap !== undefined)
  // corriendo, lo que manda es la distancia contigo; la del líder sigue ahí tocando la cabecera
  const [fromLead, setFromLead] = useState(false)
  const me = cars.find((c) => c.me), chase = race && !final && hasGaps && me?.gap !== undefined, mine = chase && !fromLead
  const hasSecs = cars.some((c) => c.sec !== undefined) // aunque aún no haya tiempos: las columnas no aparecen y desaparecen
  const hasTyres = !final || cars.some((c) => c.tyre)
  const hasFuel = !final && cars.some((c) => !c.me && (c.fuel ?? -1) >= 0)
  const hasWear = !final && cars.some((c) => !c.me && c.wear)
  const holder = cars.find((c) => c.best > 0 && c.best === fastest)
  const inClass = new Map<string, number>()
  const multi = classes.length > 1
  // conduciendo no se puede desplazar la tabla: tu fila se mantiene centrada, salvo que la estés moviendo tú
  const box = useRef<HTMLDivElement>(null)
  const held = useRef(0)
  const hold = () => { held.current = Date.now() }
  // si no caben todas, el alto de fila se ajusta para que entren filas enteras y ninguna quede a medias
  const fit = () => {
    const el = box.current, rows = el ? [...el.querySelectorAll('tbody tr')] : []
    if (final || !el || !rows.length) return
    el.style.removeProperty('--row')
    const room = el.clientHeight - el.querySelector('thead')!.offsetHeight
    if (rows.length * ROW <= room + 1) return
    const h = room / Math.max(1, Math.floor(room / ROW_MIN)), at = rows.findIndex((r) => r.classList.contains('me'))
    el.style.setProperty('--row', `${h}px`)
    if (at >= 0 && Date.now() - held.current >= 8000) el.scrollTop = Math.round((at + 0.5) - room / h / 2) * h
  }
  useLayoutEffect(fit)
  useEffect(() => {
    const seen = new ResizeObserver(fit)
    if (box.current) seen.observe(box.current)
    return () => seen.disconnect()
  }, [])
  // quien cambia de puesto se desliza hasta su fila nueva, para que veas quién ha pasado a quién
  const rows = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    if (final || !box.current) return
    const had = rows.current, now = new Map<string, number>(), still = matchMedia('(prefers-reduced-motion: reduce)').matches
    for (const tr of box.current.querySelectorAll<HTMLElement>('tbody tr')) {
      const id = `${filter ?? ''}|${tr.dataset.id}`, was = had.get(id), top = tr.offsetTop
      now.set(id, top)
      if (was !== undefined && was !== top && !still) tr.animate([{ transform: `translateY(${was - top}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' })
    }
    rows.current = now
  })
  // en prácticas y clasificación, como en la tele: cuánto más lenta es su mejor vuelta que la del líder y que la del de delante
  const delta = (c: LiveCar, ref?: LiveCar) => (ref && c.best > 0 && ref.best > 0 && c.best >= ref.best ? `+${dec((c.best - ref.best) / 1000, 3)}` : '—')
  return (
    <div class={`tower${chase ? ' chase' : ''}${final ? ' final' : ''}`}>
      <div class="title">
        <h2>{title ?? (race ? 'Carrera' : 'Tiempos')}</h2>
        {multi ? (
          <div class="classes" role="group" aria-label="Categoría">
            <button type="button" aria-pressed={!filter} onClick={() => setOnly(undefined)}>General <em>{cars.length}</em></button>
            {classes.map(([k, label]) => {
              const first = cars.find((c) => classOf(c.cls).key === k)!
              return <button type="button" key={k} class={k} aria-pressed={filter === k} title={`Líder: ${first.name}`} onClick={() => setOnly(k)}>{label} <em>{cars.filter((c) => classOf(c.cls).key === k).length}</em></button>
            })}
          </div>
        ) : <span />}
        <small>{[!multi && `${shown.length} coches`, shown.some((c) => c.pit) && `${shown.filter((c) => c.pit).length} en boxes`].filter(Boolean).join(', ')}</small>
        {holder && <p class="fastest" title={`Vuelta rápida de ${holder.name}`}><b>Vuelta rápida</b><span>{holder.name}</span><em>{time(holder.best)}</em></p>}
      </div>
      <div class="scroll" ref={box} onWheel={hold} onPointerDown={hold}>
        <table>
          <thead>
            <tr>
              <th>P</th>{multi && <th class="c-cat">Clase</th>}<th class="c-driver">Piloto</th><th class="c-make">Coche</th>{chase ? <th class="c-move" aria-label="Puestos ganados" /> : (!final || race) && <th class="c-laps">{final ? 'Vueltas' : 'Vuelta'}</th>}
              {hasGaps && <>{chase ? <th class="c-gap"><button type="button" title="Cambiar entre la distancia contigo y con el líder" onClick={() => setFromLead(!fromLead)}>{mine ? 'Contigo' : 'Líder'}</button></th> : <th>Dif.</th>}{chase && <th class="c-pace" title="Segundos por vuelta contra ti en las últimas vueltas, solo en tu clase">Ritmo</th>}<th class="c-int">Int.</th></>}
              {hasSecs && <><th class="c-sec">Sectores</th><th class="c-s">S1</th><th class="c-s">S2</th><th class="c-s">S3</th></>}
              {!final && <th class="c-last">Última</th>}<th class="c-best">Mejor</th>{hasTyres && <th>Neum.</th>}{hasWear && <th class="c-rival">Goma</th>}{hasFuel && <th class="c-rival">Gas.</th>}
            </tr>
          </thead>
          <tbody>
            {shown.map((c) => {
              const k = classOf(c.cls), { num, team } = carParts(c.car)
              const pos = (inClass.get(k.key) ?? 0) + 1
              inClass.set(k.key, pos)
              const battle = race && !!c.int && c.int > 0 && c.int < 1 && !c.intLaps && c.place > 1
              return (
                <tr key={c.id} data-id={c.id} class={`${k.key}${c.me ? ' me' : ''}${c.pit ? ' in-pit' : ''}${c.gone ? ' gone' : ''}`}>
                  <td class="pos"><span>{filter ? pos : c.place || '–'}</span></td>
                  {multi && <td class="c-cat"><ClassPlate place={pos} cls={c.cls} /></td>}
                  <td class="c-driver" title={c.name}>{c.me ? <b>{c.name}</b> : <Name name={c.name} />}{c.pit && !hasGaps && <> {PIT}</>}<small>{team}{c.stops ? `, ${c.stops} ${c.stops === 1 ? 'parada' : 'paradas'}` : ''}</small></td>
                  <td class="c-make"><span class="car"><Make car={c} />{num && <span class="num">#{num}</span>}</span></td>
                  {chase ? <td class="c-move"><Move n={view?.moves?.[c.id]} /></td> : (!final || race) && <td class="c-laps">{final ? c.laps : c.laps + 1}</td>}
                  {hasGaps && (
                    <>
                      {mine ? <td class={`t c-gap${!c.me && toMe(c, me!).close ? ' battle' : ''}`}>{c.me ? 'Tú' : toMe(c, me!).text}</td> : <td class="t c-gap">{c.out ?? (c.place === 1 ? 'Líder' : race ? behind(c.gap, c.gapLaps) : delta(c, cars[0]))}</td>}
                      {chase && <td class="t c-pace">{c.me ? '' : <Pace rate={view?.rates?.[c.id]} />}</td>}
                      <td class={`t c-int${battle ? ' battle' : ''}`}>{c.pit ? PIT : c.place === 1 ? '—' : race ? behind(c.int, c.intLaps) : delta(c, cars[cars.indexOf(c) - 1])}</td>
                    </>
                  )}
                  {hasSecs && (
                    <>
                      <td class="c-sec"><Sectors car={c} best={best} /></td>
                      {[0, 1, 2].map((i) => <td key={i} class={`t c-s ${tone(c, best, i)}`}><span>{fmtSector(c.sec?.[i] ?? 0)}</span></td>)}
                    </>
                  )}
                  {!final && <td class={`t c-last${c.last > 0 && c.last === fastest ? ' purple' : c.last > 0 && c.last === c.best ? ' green' : ''}`}><span>{time(c.last)}</span></td>}
                  <td class={`t c-best${c.best > 0 && c.best === fastest ? ' purple' : ''}`}><span>{time(c.best)}</span></td>
                  {hasTyres && <td><Tyre name={c.tyre} /></td>}
                  {hasWear && <td class="c-rival"><Wear wheels={c.wear} /></td>}
                  {hasFuel && <td class="c-rival">{(c.fuel ?? -1) >= 0 ? <>{Math.round(c.fuel!)}<small>L</small></> : '—'}</td>}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
