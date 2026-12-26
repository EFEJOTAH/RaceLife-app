// El duelo: una recta con los coches de tu clase puestos por segundos y, debajo, el de detrás, tú y el de delante: quién gana a quién y cuándo os juntáis.
import { fmtLapTime } from '../../domain/lapTime'
import { classOf } from '../../domain/results'
import { dec } from '../../lib/format'
import type { Near } from '../../telemetry/around'
import type { Wall } from '../../telemetry/pitwall'
import { out, shortName, type Rival } from '../../telemetry/race'
import { ClassPlate, Tyre } from './Tower'
import { road } from './road'
import { Roll } from './roll'

const time = (ms: number) => (ms > 0 && Number.isFinite(ms) ? fmtLapTime(ms) : '—')
const vueltas = (n: number) => `${n} ${n === 1 ? 'vuelta' : 'vueltas'}`

/** Cómo ha ido la diferencia vuelta a vuelta: si la línea baja, os acercáis. */
function Trail({ v, good }: { v: number[]; good: boolean }) {
  const top = Math.max(...v), low = Math.min(...v), span = Math.max(top - low, 0.3)
  const at = v.map((g, i) => `${((i / (v.length - 1)) * 100).toFixed(1)} ${(34 - ((g - low) / span) * 28).toFixed(1)}`)
  return (
    <figure class={`trail ${good ? 'good' : 'bad'}`} role="img" aria-label={`Hace ${vueltas(v.length - 1)} os separaban ${dec(v[0])} segundos y ahora ${dec(v.at(-1)!)}`}>
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><path class="area" d={`M${at.join('L')}V40H0Z`} /><path class="line" d={`M${at.join('L')}`} /></svg>
      <figcaption>Hace {vueltas(v.length - 1)}, {dec(v[0])} s</figcaption>
    </figure>
  )
}

/** La recta: tú en el centro y cada coche a los segundos que os separan. Los que van hacia la derecha son los de delante. */
function Road({ wall, race, chaser }: { wall: Wall; race: boolean; chaser?: Near }) {
  const { cars: mates, span, step } = road(wall.live?.cars ?? [], wall.race, race, -(chaser?.s ?? 0))
  // con la azul, también quien te dobla, con el color de su clase
  const cars = chaser ? [...mates.filter((c) => c.id !== chaser.car.id), { id: chaser.car.id, place: chaser.car.place, me: false, at: chaser.s! }] : mates
  if (cars.length < 2) return null
  const ticks = Array.from({ length: Math.ceil(span / step - 1e-9) - 1 }, (_, i) => Math.round((i + 1) * step * 10) / 10)
  return (
    <div class="road" role="img" aria-label={cars.filter((c) => !c.me).map((c) => `${c.place}º a ${dec(Math.abs(c.at))} s por ${c.at > 0 ? 'delante' : 'detrás'}`).join(', ')}>
      {race && <i class={`reach${cars.some((c) => !c.me && Math.abs(c.at) < 1) ? ' hot' : ''}`} style={{ '--x': 1 / span }} />}
      {ticks.flatMap((t) => [-t, t]).map((t) => <i class="tick" key={t} style={{ '--x': t / span }}><small>{dec(Math.abs(t)).replace(',0', '')} s</small></i>)}
      {cars.map((c) => <b key={c.id} class={c.me ? 'me' : c.id === chaser?.car.id ? `lapper ${classOf(chaser.car.cls).key}` : ''} style={{ '--x': c.at / span, zIndex: c.me ? 999 : Math.round(500 - Math.abs(c.at) * 10) }}><span>{c.place}</span></b>)}
    </div>
  )
}

function Side({ r, front, race, multi, on }: { r?: Rival; front: boolean; race: boolean; multi: boolean; on: boolean }) {
  const label = `${front ? 'Delante' : 'Detrás'}${multi ? ' en tu clase' : ''}`
  if (!r) return <div class={`side-car none ${front ? 'front' : 'back'}`}><p>{front ? 'Vas primero' : 'Nadie por detrás'}{multi && <small>en tu clase</small>}</p></div>
  // que el hueco baje es bueno delante y malo detrás
  const rate = r.rate ?? 0, even = Math.abs(rate) < 0.05
  const pace = !race ? (r.gap === undefined ? 'Falta una vuelta con tiempo' : front ? 'Lo que te falta para su puesto' : 'Lo que le falta para el tuyo')
    : r.pit ? 'Está en boxes' : r.gap === undefined && !r.laps ? 'Sin distancia todavía' : r.laps ? 'No es por puesto directo' : r.rate === undefined ? (on ? 'Midiendo su ritmo' : '') : even ? 'Vais al mismo ritmo'
      : rate > 0 ? `Le ganas ${dec(rate, 2)} s por vuelta` : `Te gana ${dec(-rate, 2)} s por vuelta`
  return (
    <div class={`side-car ${front ? 'front' : 'back'}${race && !r.laps && r.gap !== undefined && r.gap < 1 ? ' close' : ''}`} key={r.id} role="group" aria-label={label}>
      <p class="who"><span class="pos"><span>{r.place || '–'}</span></span><b title={r.name}>{shortName(r.name)}</b>{r.tyre && <Tyre name={r.tyre} />}{r.pit ? <em class="pit">PIT</em> : race && r.stops ? <small>{r.stops} {r.stops === 1 ? 'parada' : 'paradas'}</small> : null}</p>
      <p class="gap">{r.laps ? <><b>{r.laps}</b><small>{r.laps === 1 ? 'vuelta' : 'vueltas'}</small></> : r.gap === undefined ? <b class="nil">—</b> : <><b>{race ? <Roll v={r.gap} f={dec} /> : dec(r.gap, 3)}</b><small>s</small></>}</p>
      <p class={`pace ${even || !race || r.rate === undefined ? '' : rate > 0 ? 'good' : 'bad'}`}>{pace}{race && r.meet !== undefined && r.meet < 100 && <b>{front ? 'Lo pillas' : 'Te pilla'} en {vueltas(r.meet)}</b>}</p>
      {r.trail.length > 2 && <Trail v={r.trail} good={front === r.trail.at(-1)! < r.trail[0]} />}
      <dl><div><dt>{race ? 'Última' : 'Mejor'}</dt><dd>{time(race ? r.last : r.best)}</dd></div></dl>
    </div>
  )
}

/** Tus últimas vueltas: cuanto más alta la barra, más rápida. */
function Laps({ laps, top }: { laps: Wall['race']['laps']; top: boolean }) {
  const times = laps.filter((l) => l.ms > 0 && !l.pit).map((l) => l.ms), best = Math.min(...times), span = Math.max(600, Math.min(best * 0.03, Math.max(...times) - best))
  return (
    <ol class="my-laps" aria-label="Tus últimas vueltas">
      {laps.map((l) => {
        const time = l.ms > 0 ? fmtLapTime(l.ms) : 'sin tiempo'
        return (
          <li key={l.n} class={l.pit ? 'box' : l.ms === best ? (top ? 'purple' : 'green') : ''} title={`Vuelta ${l.n}: ${time}${l.pit ? ', con parada' : ''}`} aria-label={`Vuelta ${l.n}: ${time}`}>
            <i style={{ '--v': l.pit || l.ms <= 0 ? 0.16 : Math.max(0.16, 1 - ((l.ms - best) / span) * 0.8) }} /><small>{l.n}</small>
          </li>
        )
      })}
    </ol>
  )
}

/** La vuelta en curso contra tu mejor vuelta: la barra sale del centro, verde si vas ganando y roja si vas perdiendo. */
function Delta({ d }: { d: NonNullable<Wall['delta']> }) {
  const s = d.ms / 1000, ahead = s <= 0
  return (
    <div class={`delta ${ahead ? 'good' : 'bad'}`}>
      <span>Esta vuelta</span><b><Roll v={s} f={(n) => (n <= 0 ? '−' : '+') + dec(Math.abs(n), 2)} /></b><small>Acabas en <Roll v={d.ref + d.ms} f={(n) => fmtLapTime(Math.round(n))} /></small>
      <i style={{ '--v': Math.min(1, Math.abs(s)) * (ahead ? 1 : -1) }} />
    </div>
  )
}

export function Duel({ wall, chaser }: { wall: Wall; chaser?: Near }) {
  const { live, race, delta } = wall, cars = live?.cars ?? [], me = cars.find((c) => c.me), racing = live?.session?.race ?? live?.kind === 'race'
  const multi = new Set(cars.map((c) => classOf(c.cls).key)).size > 1, last = me ? me.last : race.laps.at(-1)?.ms ?? 0
  const best = me ? me.best : Math.min(Infinity, ...race.laps.map((l) => l.ms)), session = Math.min(Infinity, ...cars.map((c) => (c.best > 0 ? c.best : Infinity)))
  if (!me && !race.laps.length && !delta) return null
  const same = me ? cars.filter((c) => classOf(c.cls).key === classOf(me.cls).key) : []
  return (
    <section class={`duel${me ? '' : ' alone'}`} aria-label="Tu carrera">
      {me && <Road wall={wall} race={racing} chaser={chaser} />}
      {me && <Side r={race.behind} front={false} race={racing} multi={multi} on={wall.on} />}
      <div class={`you ${me ? classOf(me.cls).key : ''}`}>
        {me && (
          <header>
            <p class="rank"><b key={me.place}>{me.place || '–'}<i>º</i></b><small>de {racing ? cars.filter((c) => c.me || !out(c)).length : cars.length}</small></p>
            <div>{multi && <ClassPlate place={same.indexOf(me) + 1} cls={me.cls} />}
            {racing && !!race.gained && <p title="Puestos desde la salida" class={`gained ${race.gained > 0 ? 'good' : 'bad'}`}>{race.gained > 0 ? '▲' : '▼'} {Math.abs(race.gained)}</p>}</div>
          </header>
        )}
        <dl>
          <div><dt>Última</dt><dd key={last} class={last > 0 && last === session ? 'purple' : last > 0 && last === best ? 'green' : ''}>{time(last)}</dd></div>
          <div><dt>Mejor</dt><dd class={best === session ? 'purple' : ''}>{time(best)}</dd></div>
          {race.ideal && race.ideal.ms < best && <div><dt>Ideal</dt><dd>{time(race.ideal.ms)}</dd></div>}
        </dl>
        {delta && <Delta d={delta} />}
        {race.laps.filter((l) => l.ms > 0 && !l.pit).length > 1 && <Laps laps={race.laps} top={best === session} />}
      </div>
      {me && <Side r={race.ahead} front race={racing} multi={multi} on={wall.on} />}
    </section>
  )
}
