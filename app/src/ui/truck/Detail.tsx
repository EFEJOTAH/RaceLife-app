// La ficha de una entrega: todos sus datos, la ruta, tu nota y lo que puedes hacer con ella.
import { useState } from 'preact/hooks'
import { deliveryMessage, isWebhook, postDiscord } from '../../truck/extras'
import { CATEGORY_LABEL, driven, EVENT_LABEL, infractions, MODE_LABEL, type Delivery } from '../../truck/logbook'
import { deleteDelivery, setNote, type Prefs } from '../../truck/store'
import { consumption, dist, mass, money, num, speed, volume, type Units } from '../../truck/units'
import { downloadText } from '../../lib/download'
import { RouteMap } from './MapCard'
import { route } from './truckShared'

const facts = (d: Delivery, u: Units): [string, string][] => [
  ['Cuenta como', CATEGORY_LABEL[d.category]],
  ['Juego y modo', `${d.game}, ${MODE_LABEL[d.mode]}`],
  ['Distancia conducida', dist(driven(d), u, 1)],
  ['Según el juego', `${dist(d.km, u, 1)} (prevista ${dist(d.plannedKm, u)})`],
  ['Carga', `${d.cargo || '—'}, ${mass(d.massKg, u)}`],
  ['Origen', [d.from, d.fromCompany].filter(Boolean).join(', ')],
  ['Destino', [d.to, d.toCompany].filter(Boolean).join(', ')],
  ['Camión', `${d.truck || '—'} ${d.plate}`],
  ['Ingresos', money(d.income, d.game)],
  ['Experiencia', `${num(d.xp)} XP`],
  ['Tiempo real', `${num(d.minutes)} min`],
  ['Velocidad máxima', speed(d.topKmh, u)],
  ['Velocidad media', d.avgKmh ? speed(d.avgKmh, u) : '—'],
  ['Combustible', d.fuelL > 0 ? `${volume(d.fuelL, u)}, ${consumption(d.km ? (d.fuelL / d.km) * 100 : 0, u)}` : '—'],
  ['Repostado', volume(d.refuelL, u)],
  ['Daño de la carga', `${num(d.cargoDamage * 100, 1)} %`],
  ['Daño del camión', `${num(d.truckDamage * 100, 1)} %`],
  ['Multas', d.fineCount ? `${d.fineCount}, ${money(d.fines, d.game)}` : 'Ninguna'],
  ['Peajes y billetes', money(d.tolls, d.game)],
  ['Ferris y trenes', num(d.ferries)],
  ['Penalización', money(d.penalty, d.game)],
  ['Ayudas', [d.autoPark && 'aparcado automático', d.autoLoad && 'carga automática'].filter(Boolean).join(', ') || 'ninguna'],
]

/** El recorrido de la entrega, para guardarlo aparte. */
const track = (d: Delivery) => ({ fecha: d.date, juego: d.game, origen: d.from, destino: d.to, puntos: d.route, sucesos: d.events ?? [] })

export function Detail({ d, prefs, close }: { d: Delivery; prefs: Prefs; close: () => void }) {
  const [note, setText] = useState(d.note)
  const [status, setStatus] = useState('')
  const faults = infractions(d)
  const webhook = prefs.discord[d.game]
  const send = async () => setStatus((await postDiscord(webhook, deliveryMessage(d, prefs))) ? 'Enviado a Discord.' : 'No se pudo enviar.')
  const attempt = (work: Promise<unknown>, done: () => void) => void work.then(done, () => setStatus('No se pudo guardar el cambio.'))
  return (
    <div class="tk-page">
      <div class="actions"><button type="button" onClick={close}>Volver</button></div>
      <section class="sheet tk-order" aria-label="Albarán de la entrega">
      <header>
        <h2>{d.free ? 'Conducción libre' : route(d)}</h2>
        <p>{new Date(d.endedAt).toLocaleString('es-ES', { dateStyle: 'long', timeStyle: 'short' })}</p>
        {!d.free && <span class={d.status === 'cancelado' ? 'tk-stamp' : 'tk-stamp ok'}>{d.status === 'cancelado' ? 'Cancelada' : 'Entregada'}</span>}
      </header>
      <dl class="truck-detail">{facts(d, prefs.units).map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
      {faults.length > 0 && (
        <>
          <h3>Infracciones</h3>
          <ul>{faults.map((f) => <li key={f}>{f}</li>)}</ul>
        </>
      )}
      {d.stops && (
        <>
          <h3>Paradas</h3>
          <ol>{d.stops.map((s, i) => <li key={i}>{s}</li>)}</ol>
        </>
      )}
      <RouteMap d={d} />
      {!!d.events?.length && <p class="muted">{d.events.map(([, , kind]) => EVENT_LABEL[kind]).join(', ')}</p>}
      </section>
      <section class="panel" aria-label="Nota">
      <label>
        Nota
        <textarea rows={3} value={note} onInput={(e) => setText(e.currentTarget.value)} />
      </label>
      <div class="actions">
        <button type="button" class="primary" disabled={note.trim() === d.note} onClick={() => attempt(setNote(d.id, note.trim()), () => setStatus('Nota guardada.'))}>Guardar nota</button>
        <button type="button" onClick={() => downloadText(`recorrido-${d.date}.json`, JSON.stringify(track(d)), 'application/json')}>Exportar recorrido</button>
        {isWebhook(webhook) && <button type="button" onClick={() => void send()}>Enviar a Discord</button>}
        <button type="button" onClick={() => { if (confirm(`¿Borrar la entrega ${route(d)}? No se puede deshacer.`)) attempt(deleteDelivery(d.id), close) }}>Borrar entrega</button>
      </div>
      {status && <p class="muted" role="status">{status}</p>}
      </section>
    </div>
  )
}
