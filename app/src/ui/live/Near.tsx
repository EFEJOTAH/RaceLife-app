// A tu alrededor: los coches que llevas delante en la pista y los de detrás, de cualquier clase. Tantas filas como quepan de alto, de dos a cinco por lado, y siempre las mismas, para que nada salte.
import { classOf } from '../../domain/results'
import { dec } from '../../lib/format'
import type { Near as Close } from '../../telemetry/around'
import type { LiveCar } from '../../telemetry/live'
import { shortName } from '../../telemetry/race'
import { Roll } from './roll'

const SIDE = 5, SOON = 4 // segundos a los que un coche más rápido ya hay que tenerlo en cuenta

function Row({ n, row }: { n?: Close; row: number }) {
  if (!n) return row > 3 ? null : <li class={`r${row}`} aria-hidden="true" /> // las de sobra solo salen si hay coche
  const { car, s, laps, faster } = n, behind = s !== undefined && s <= 0
  const rel = laps === 0 ? '' : `${laps > 0 ? '+' : '−'}${Math.abs(laps)} V`
  return (
    <li class={`${classOf(car.cls).key} r${row}${faster && behind && s > -SOON ? ' coming' : ''}`}>
      <span class="chip">{car.place || '–'}</span><b title={car.name}>{shortName(car.name)}</b>
      <small title={rel && (laps > 0 ? 'Vueltas que te saca' : 'Vueltas que le sacas')}>{rel}</small>
      <em>{s === undefined ? '—' : <Roll v={s} f={(v) => (v <= 0 ? '+' : '−') + dec(Math.abs(v))} />}</em>
    </li>
  )
}

export function Near({ near, me }: { near: { ahead: Close[]; behind: Close[] }; me: LiveCar }) {
  const slots = (v: Close[]) => Array.from({ length: SIDE }, (_, i) => <Row key={v[i]?.car.id ?? `-${i}`} n={v[i]} row={i + 1} />)
  return (
    <section class="near" aria-label="Coches a tu alrededor en la pista">
      <h2>A tu alrededor</h2>
      <ol>
        {slots(near.ahead).reverse()}
        <li class={`me ${classOf(me.cls).key}`}><span class="chip">{me.place || '–'}</span><b>Tú</b><small /><em /></li>
        {slots(near.behind)}
      </ol>
    </section>
  )
}
