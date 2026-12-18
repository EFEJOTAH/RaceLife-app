// Despacho (encargos que te repartes) y agenda de convoyes.
import { useState } from 'preact/hooks'
import { driven, localDate, type Delivery, type TruckGame } from '../../truck/logbook'
import { dist } from '../../truck/units'
import { convoyMessage, isWebhook, orderMessage, postDiscord } from '../../truck/extras'
import { expired, saveSettings, SERVERS, type Convoy, type Order, type Prefs, type TruckSettings } from '../../truck/store'
import { route, Select, shortDate } from './truckShared'

interface Props { list: Delivery[]; settings: TruckSettings; prefs: Prefs }

const unique = (values: string[]) => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'))

function Field({ label, value, onInput, type = 'text', required, list }: { label: string; value: string; onInput: (v: string) => void; type?: 'text' | 'date' | 'number' | 'datetime-local'; required?: boolean; list?: string }) {
  return (
    <label>
      {label}
      <input type={type as 'text'} list={list} value={value} required={required} onInput={(e) => onInput(e.currentTarget.value)} />
    </label>
  )
}

function useSend() {
  const [sent, setSent] = useState('')
  return [sent, async (url: string, text: string) => setSent((await postDiscord(url, text)) ? 'Enviado a Discord.' : 'No se pudo enviar.')] as const
}

const BLANK_ORDER = { game: '' as TruckGame | '', from: '', to: '', cargo: '', km: '', expires: '', note: '' }

export function TruckDispatch({ list, settings, prefs }: Props) {
  const [form, setForm] = useState(BLANK_ORDER)
  const [sent, send] = useSend()
  const set = (key: keyof typeof BLANK_ORDER) => (v: string) => setForm((f) => ({ ...f, [key]: v }))
  const orders = settings.orders
  const add = (e: Event) => {
    e.preventDefault()
    if (!form.to.trim()) return
    const order: Order = {
      id: crypto.randomUUID(), from: form.from.trim(), to: form.to.trim(), cargo: form.cargo.trim(),
      ...(form.game ? { game: form.game } : {}), ...(Number(form.km) > 0 ? { km: Number(form.km) } : {}),
      ...(form.expires ? { expires: form.expires } : {}), ...(form.note.trim() ? { note: form.note.trim() } : {}),
    }
    void saveSettings((s) => ({ orders: [order, ...s.orders] }))
    setForm(BLANK_ORDER)
  }
  const copy = (id: string) => {
    const d = list.find((x) => x.id === id)
    if (d) setForm({ ...BLANK_ORDER, game: d.game, from: d.from, to: d.to, cargo: d.cargo, km: d.plannedKm ? String(Math.round(d.plannedKm)) : '' })
  }
  const accept = (id: string, active: boolean) => void saveSettings((s) => ({ orders: s.orders.map((o) => ({ ...o, active: o.id === id && active })) }))
  const state = (o: Order) => (o.doneBy ? 'Hecho' : expired(o) ? 'Caducado' : o.active ? 'En marcha' : 'Disponible')
  return (
    <>
      <section class="panel" aria-label="Nuevo encargo">
        <h2>Nuevo encargo</h2>
        <p class="muted">Apúntate trabajos y acepta el que vayas a hacer: sale en el panel y en el cartel del juego, y se da por hecho al entregarlo.</p>
        {list.length > 0 && (
          <Select label="Copiar de una entrega" value="" options={[['', 'No copiar'], ...list.slice(0, 30).map((d): [string, string] => [d.id, `${route(d)} · ${d.cargo}`])]} onChange={copy} />
        )}
        <form onSubmit={add}>
          <Select<TruckGame | ''> label="Juego" value={form.game} options={[['', 'Cualquiera'], ['ETS2', 'ETS2'], ['ATS', 'ATS']]} onChange={(v) => set('game')(v)} />
          <Field label="Origen (opcional)" value={form.from} onInput={set('from')} list="truck-cities" />
          <Field label="Destino" value={form.to} onInput={set('to')} required list="truck-cities" />
          <Field label="Carga (opcional)" value={form.cargo} onInput={set('cargo')} list="truck-cargos" />
          <Field label="Distancia prevista (km)" value={form.km} onInput={set('km')} type="number" />
          <Field label="Vale hasta (opcional)" value={form.expires} onInput={set('expires')} type="date" />
          <Field label="Descripción" value={form.note} onInput={set('note')} />
          <datalist id="truck-cities">{unique(list.flatMap((d) => [d.from, d.to])).map((c) => <option key={c} value={c} />)}</datalist>
          <datalist id="truck-cargos">{unique(list.map((d) => d.cargo)).map((c) => <option key={c} value={c} />)}</datalist>
          <div class="actions"><button class="primary" type="submit">Añadir encargo</button></div>
        </form>
      </section>
      <section class="panel" aria-label="Encargos">
        <h2>Encargos</h2>
        {orders.length === 0 && <p class="muted">Todavía no tienes ninguno.</p>}
        <ul class="truck-top">
          {orders.map((o) => (
            <li key={o.id} class="truck-order">
              <span>
                <b>{o.from || 'Donde sea'} → {o.to}</b>
                <small>
                  {[o.game, o.cargo, o.km && dist(o.km, prefs.units), o.expires && `hasta el ${shortDate(o.expires)}`, o.note].filter(Boolean).join(' · ')}
                </small>
              </span>
              <span>
                <span class={`tag${o.doneBy ? ' real' : ''}`}>{state(o)}</span>
                {!o.doneBy && !expired(o) && <button onClick={() => accept(o.id, !o.active)}>{o.active ? 'Soltar' : 'Aceptar'}</button>}
                {!o.doneBy && isWebhook(prefs.discord[o.game ?? 'ETS2']) && <button onClick={() => void send(prefs.discord[o.game ?? 'ETS2'], orderMessage(o))}>Anunciar</button>}
                <button aria-label={`Quitar el encargo a ${o.to}`} onClick={() => void saveSettings((s) => ({ orders: s.orders.filter((x) => x.id !== o.id) }))}>✕</button>
              </span>
            </li>
          ))}
        </ul>
        {sent && <p class="muted" role="status">{sent}</p>}
      </section>
    </>
  )
}

const BLANK_CONVOY = { name: '', at: '', game: 'ETS2' as TruckGame, server: 'Oficial', from: '', to: '', about: '', people: '' }
const HOUR = 3_600_000

/** Lo entregado en ese juego desde una hora antes del convoy hasta un día después. */
export const convoyDeliveries = (c: Convoy, list: Delivery[]) => {
  const at = new Date(c.at).getTime()
  return list.filter((d) => d.game === c.game && d.endedAt >= at - HOUR && d.endedAt <= at + 24 * HOUR)
}

export function TruckConvoys({ list, settings, prefs }: Props) {
  const [form, setForm] = useState(BLANK_CONVOY)
  const [when, setWhen] = useState<'next' | 'past'>('next')
  const [game, setGame] = useState<TruckGame | ''>('')
  const [server, setServer] = useState('')
  const [sent, send] = useSend()
  const set = (key: keyof typeof BLANK_CONVOY) => (v: string) => setForm((f) => ({ ...f, [key]: v }))
  const convoys = settings.convoys ?? []
  const today = localDate(Date.now())
  const shown = convoys
    .filter((c) => (when === 'next' ? c.at.slice(0, 10) >= today : c.at.slice(0, 10) < today) && (!game || c.game === game) && (!server || c.server === server))
    .sort((a, b) => (when === 'next' ? a.at.localeCompare(b.at) : b.at.localeCompare(a.at)))
  const add = (e: Event) => {
    e.preventDefault()
    if (!form.name.trim() || !form.at) return
    const convoy: Convoy = { ...form, id: crypto.randomUUID(), name: form.name.trim(), from: form.from.trim(), to: form.to.trim(), about: form.about.trim(), people: form.people.trim() }
    void saveSettings((s) => ({ convoys: [...(s.convoys ?? []), convoy] }))
    setForm(BLANK_CONVOY)
  }
  const servers = SERVERS.map((s): [string, string] => [s, s])
  return (
    <>
      <section class="panel" aria-label="Convoyes">
        <h2>Convoyes</h2>
        <p class="muted">{convoys.filter((c) => c.at.startsWith(today)).length} hoy · {convoys.filter((c) => c.at.startsWith(today.slice(0, 7))).length} este mes · {convoys.length} en total</p>
        <div class="truck-filters">
          <Select<'next' | 'past'> label="Cuándo" value={when} options={[['next', 'Próximos'], ['past', 'Pasados']]} onChange={setWhen} />
          <Select<TruckGame | ''> label="Juego" value={game} options={[['', 'Todos'], ['ETS2', 'ETS2'], ['ATS', 'ATS']]} onChange={setGame} />
          <Select label="Servidor" value={server} options={[['', 'Todos'], ...servers]} onChange={setServer} />
        </div>
        {shown.length === 0 && <p class="muted">No hay convoyes {when === 'next' ? 'a la vista' : 'pasados'}.</p>}
        {shown.map((c) => {
          const done = convoyDeliveries(c, list)
          return (
            <article class="truck-convoy" key={c.id}>
              <h3>{c.name}</h3>
              <p class="muted">{new Date(c.at).toLocaleString('es-ES')} · {c.game} · {c.server}{c.from || c.to ? ` · ${route(c)}` : ''}</p>
              {c.about && <p>{c.about}</p>}
              {c.people && <p class="muted">Participantes: {c.people}</p>}
              {done.length > 0 && <p class="muted">Entregas del convoy: {done.map((d) => `${route(d)} (${dist(driven(d), prefs.units)})`).join(', ')}</p>}
              <div class="actions">
                {isWebhook(prefs.discord[c.game]) && <button onClick={() => void send(prefs.discord[c.game], convoyMessage(c))}>Anunciar en Discord</button>}
                <button onClick={() => { if (confirm(`¿Borrar el convoy «${c.name}»?`)) void saveSettings((s) => ({ convoys: (s.convoys ?? []).filter((x) => x.id !== c.id) })) }}>Borrar</button>
              </div>
            </article>
          )
        })}
        {sent && <p class="muted" role="status">{sent}</p>}
      </section>
      <section class="panel" aria-label="Nuevo convoy">
        <h2>Nuevo convoy</h2>
        <form onSubmit={add}>
          <Field label="Nombre" value={form.name} onInput={set('name')} required />
          <Field label="Día y hora" value={form.at} onInput={set('at')} type="datetime-local" required />
          <Select<TruckGame> label="Juego" value={form.game} options={[['ETS2', 'ETS2'], ['ATS', 'ATS']]} onChange={(v) => set('game')(v)} />
          <Select label="Servidor" value={form.server} options={servers} onChange={set('server')} />
          <Field label="Salida" value={form.from} onInput={set('from')} />
          <Field label="Llegada" value={form.to} onInput={set('to')} />
          <Field label="Participantes" value={form.people} onInput={set('people')} />
          <label>
            Descripción
            <textarea rows={3} value={form.about} onInput={(e) => set('about')(e.currentTarget.value)} />
          </label>
          <div class="actions"><button class="primary" type="submit">Añadir convoy</button></div>
        </form>
      </section>
    </>
  )
}
