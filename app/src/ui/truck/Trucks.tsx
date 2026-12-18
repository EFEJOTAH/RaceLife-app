import { useEffect, useState } from 'preact/hooks'
import {
  driven, best, CATEGORY_LABEL, cities, EVENT_LABEL, infractions, localDate, MODE_LABEL, monthDays, realLimit, toCsv, totals,
  type Delivery, type TruckGame, type TruckMode,
} from '../../truck/logbook'
import { consumption, dist, mass, money, num, speed, volume } from '../../truck/units'
import { deliveryMessage, isWebhook, postDiscord } from '../../truck/extras'
import {
  defaultPrefs, deleteDelivery, emptySettings, getPrefs, getSettings, listDeliveries, setNote, subscribeTruck, truckState,
  type Prefs, type TruckLive, type TruckSettings,
} from '../../truck/store'
import { Bars, DeliveryList, download, MonthNav, monthName, Progress, route, RouteMap, Select, shortDate, Stat, trackJson } from './truckShared'
import { Overview, TruckActivity, TruckInfo, TruckProfile, TruckSearch, TruckTracking } from './TruckPages'
import { Goals, TruckCompany } from './TruckCompany'
import { TruckConvoys, TruckDispatch } from './TruckDispatch'
import { TruckStats } from './TruckStats'
import type { Tab } from './TruckMenu'
import { TruckSettingsTab } from './TruckSettings'
import { TruckDashboard } from './TruckDashboard'
import { useLive } from '../session/useLive'
import '../../truck.css'

/** Números de Steam, para abrir el juego desde aquí. */
const STEAM: Record<TruckGame, number> = { ETS2: 227300, ATS: 270880 }
const GAMES: [TruckGame, string][] = [['ETS2', 'ETS2'], ['ATS', 'ATS']]

export function Trucks() {
  const [tab, setTab] = useState<Tab>('dashboard')
  const list = useLive(listDeliveries) ?? []
  const settings = useLive(getSettings) ?? emptySettings()
  const stored = useLive(getPrefs)
  const prefs = stored ?? defaultPrefs()
  const [open, setOpen] = useState<string>()
  // la entrega abierta tapa el apartado; al borrarla se vuelve solo
  const selected = list.find((d) => d.id === open)
  return (
    <section class="trucks">
      <h1>Camiones</h1>
      {/* el menú del dashboard se queda puesto en todos los apartados; lo de dentro cambia */}
      {stored && <TruckDashboard list={list} prefs={prefs} open={setOpen} tab={tab} go={(t) => { setTab(t); setOpen(undefined) }} page={tab === 'dashboard' && !selected ? null : <>
      {selected && <Detail d={selected} prefs={prefs} close={() => setOpen(undefined)} />}
      {/* se esconden, no se quitan: al volver del detalle el mes y los filtros siguen puestos */}
      <div hidden={!!selected}>
        {/* las pantallas esperan a tus ajustes: así los filtros salen con lo que tienes elegido */}
        {stored && tab === 'panel' && <Panel list={list} settings={settings} prefs={prefs} open={setOpen} />}
        {stored && tab === 'libro' && <Logbook list={list} prefs={prefs} open={setOpen} />}
        {stored && tab === 'seguimiento' && <TruckTracking list={list} />}
        {stored && tab === 'entregas' && <TruckSearch list={list} prefs={prefs} open={setOpen} />}
        {stored && tab === 'despacho' && <TruckDispatch list={list} settings={settings} prefs={prefs} />}
        {stored && tab === 'mapa' && <TruckMapTab list={list} prefs={prefs} />}
        {stored && (tab === 'stats' || tab === 'paises' || tab === 'empresas' || tab === 'conductor') && <TruckStats list={list} prefs={prefs} view={tab} />}
        {stored && tab === 'convoyes' && <TruckConvoys list={list} settings={settings} prefs={prefs} />}
        {stored && tab === 'actividad' && <TruckActivity list={list} settings={settings} open={setOpen} />}
        {stored && tab === 'perfil' && <TruckProfile list={list} settings={settings} prefs={prefs} />}
        {stored && tab === 'empresa' && <TruckCompany list={list} settings={settings} prefs={prefs} />}
        {stored && tab === 'ajustes' && <TruckSettingsTab prefs={prefs} />}
        {tab === 'info' && <TruckInfo />}
      </div>
      </>} />}
    </section>
  )
}

function useTruck(): TruckLive {
  const [s, set] = useState(truckState)
  useEffect(() => subscribeTruck(set), [])
  return s
}

// ── Panel ───────────────────────────────────────────────────────────────────

function Panel({ list, settings, prefs, open }: { list: Delivery[]; settings: TruckSettings; prefs: Prefs; open: (id: string) => void }) {
  const { game, sample, job, last } = useTruck()
  const [missing, setMissing] = useState('')
  const u = prefs.units
  const month = localDate(Date.now()).slice(0, 7)
  const rows = list.filter((d) => d.date.startsWith(month))
  const t = totals(rows)
  const [km, kmUnit] = dist(t.km, u).split(' ')
  const limit = sample?.limit ?? 0
  const speeding = !!sample && limit > 0 && sample.kmh > limit + 3
  const [kmh, speedUnit] = speed(sample?.kmh ?? 0, u).split(' ')
  const order = settings.orders.find((o) => o.active)
  const launch = async (app: 'truckersmp' | 'haulmp', name: string) => setMissing((await window.petrolTruck!.launch(app)) ? '' : `No encuentro ${name} en el menú Inicio.`)
  // el mapa de la portada es el del juego de la última entrega del mes: cada juego tiene su propio plano
  const routes = rows.filter((d) => d.game === rows[0]?.game).map((d) => d.route)
  return (
    <>
      {!window.petrolTelemetry && <p class="notice" role="note">Las entregas se anotan en la app de Windows. Aquí las ves después de sincronizar con el PC.</p>}
      {game && (
        <section class="panel truck-summary" aria-label="En directo">
          <div>
            <h2>{game} en marcha</h2>
            {sample && (
              <div class={`truck-figure${speeding ? ' over' : ''}`} role="status">
                <b>{kmh}</b>
                <span>{speedUnit}</span>
                {limit > 0 && <span class="truck-limit" aria-label={`Límite ${speed(limit, u)}`}>{speed(limit, u).split(' ')[0]}</span>}
              </div>
            )}
            {speeding && <p class="truck-warn">Vas por encima del límite</p>}
            {sample && sample.kmh > realLimit(game, sample.job?.mode) && <p class="truck-warn">Ya no cuenta como «real»</p>}
            {job && sample?.job ? (
              <>
                <h3>{route(job.info)}</h3>
                <p class="muted">{job.info.cargo} · {mass(job.info.massKg, u)} · {job.info.fromCompany} → {job.info.toCompany}</p>
                <Progress label="Recorrido" detail={`${dist(job.km, u)} de ${dist(job.info.plannedKm, u)}`} value={job.km} max={job.info.plannedKm} />
              </>
            ) : (
              <p class="muted">Sin encargo ahora mismo.</p>
            )}
          </div>
          {job && sample?.job && <RouteMap routes={[job.route]} events={job.events} here={[sample.x, sample.z]} label="Lo que llevas recorrido" />}
          {job && sample?.job && (
            <dl class="truck-stats">
              <Stat label="Paga" value={money(job.info.income, job.game)} />
              <Stat label="Tiempo real" value={`${num(job.activeMs / 60000)} min`} />
              <Stat label="Máxima" value={speed(job.topKmh, u)} />
              <Stat label="Daño de la carga" value={`${num(job.cargoDamage * 100, 1)} %`} />
              <Stat label="Multas" value={money(job.fines, job.game)} />
            </dl>
          )}
        </section>
      )}
      {order && <p class="notice" role="note">Encargo aceptado: {order.from || 'donde sea'} → {order.to}{order.cargo ? ` · ${order.cargo}` : ''}</p>}
      {last && <p class="notice ok" role="status">{last.status === 'entregado' ? 'Entrega anotada' : 'Encargo cancelado'}: {route(last)} · {dist(driven(last), u)}.</p>}
      <section class="panel truck-summary" aria-label="Este mes">
        <div>
          <h2>Distancia en {monthName(month)}</h2>
          <p class="truck-figure"><b>{km}</b><span>{kmUnit}</span></p>
          <Goals list={list} settings={settings} prefs={prefs} />
        </div>
        <RouteMap routes={routes} label="Rutas de este mes" />
        <dl class="truck-stats">
          <Stat label="Entregas" value={num(t.count)} />
          <Stat label="Ingresos ETS2" value={money(t.euros, 'ETS2')} />
          {t.dollars > 0 && <Stat label="Ingresos ATS" value={money(t.dollars, 'ATS')} />}
        </dl>
        {window.petrolTelemetry && !game && (
          <div class="truck-start">
            <p class="muted">Abre el juego y las entregas se anotan solas. La primera vez pregunta por las funciones avanzadas del SDK: acepta.</p>
            <div class="actions">
              {GAMES.map(([g]) => (
                <button key={g} class={g === 'ETS2' ? 'primary' : ''} onClick={() => window.open(`steam://run/${STEAM[g]}`)}>Abrir {g}</button>
              ))}
              {window.petrolTruck && (
                <>
                  <button onClick={() => void launch('truckersmp', 'TruckersMP')}>Abrir TruckersMP</button>
                  <button onClick={() => void launch('haulmp', 'HaulMP')}>Abrir HaulMP</button>
                </>
              )}
            </div>
            {missing && <p class="muted" role="status">{missing}</p>}
          </div>
        )}
      </section>
      <Overview list={list} settings={settings} prefs={prefs} open={open} />
    </>
  )
}

// ── Libro de ruta ───────────────────────────────────────────────────────────

function Logbook({ list, prefs, open }: { list: Delivery[]; prefs: Prefs; open: (id: string) => void }) {
  const [month, setMonth] = useState(() => localDate(Date.now()).slice(0, 7))
  const [mode, setMode] = useState<TruckMode | ''>(prefs.mode)
  const [allMonths, setAllMonths] = useState(false)
  const u = prefs.units
  const wanted = list.filter((d) => !mode || d.mode === mode)
  const rows = wanted.filter((d) => d.date.startsWith(month))
  const t = totals(rows)
  const csv = (items: Delivery[]) => toCsv(items, prefs.csvSep, prefs.csvSkip)
  return (
    <>
      <MonthNav month={month} onChange={setMonth} />
      <Select<TruckMode | ''> label="Modo" value={mode} options={[['', 'Todos'], ...(Object.entries(MODE_LABEL) as [TruckMode, string][])]} onChange={setMode} />
      <div class="actions"><button aria-expanded={allMonths} onClick={() => setAllMonths(!allMonths)}>Todos los meses</button></div>
      {allMonths && (
        <ul class="truck-list">
          {best(wanted, 7).sort((a, b) => b.key.localeCompare(a.key)).map((m) => (
            <li key={m.key}>
              <button onClick={() => { setMonth(m.key); setAllMonths(false) }}>
                <b>{monthName(m.key)}</b>
                <span class="truck-num">{num(m.count)} entregas · {dist(m.km, u)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p class="muted">{num(t.count)} entregas · {dist(t.km, u)} · {num(t.tonnes)} t{t.cancelled ? ` · ${t.cancelled} canceladas` : ''}</p>
      {GAMES.map(([g]) => {
        const s = totals(rows.filter((d) => d.game === g))
        return s.count > 0 && <p class="muted" key={g}>{g}: {num(s.count)} entregas · {dist(s.km, u)} · {money(g === 'ETS2' ? s.euros : s.dollars, g)} · {consumption(s.l100, u)}</p>
      })}
      {t.count > 0 && (
        <Bars
          label="Distancia por día"
          data={monthDays(rows, month).map((d) => ({ key: d.key, short: d.key.slice(8), value: d.km, tip: `${shortDate(d.key)}: ${dist(d.km, u)} en ${d.count} entregas` }))}
        />
      )}
      {rows.length === 0 && <p class="muted">No hay entregas este mes.</p>}
      <DeliveryList rows={rows} prefs={prefs} open={open} />
      {list.length > 0 && (
        <div class="actions">
          <button disabled={!rows.length} onClick={() => download(`camiones-${month}.csv`, csv(rows))}>Exportar el mes (CSV)</button>
          <button onClick={() => download('camiones-todo.csv', csv(list))}>Exportar todo</button>
        </div>
      )}
    </>
  )
}

function Detail({ d, prefs, close }: { d: Delivery; prefs: Prefs; close: () => void }) {
  const [note, setText] = useState(d.note)
  const [sent, setSent] = useState('')
  const u = prefs.units
  const faults = infractions(d)
  const rows: [string, string][] = [
    ['Estado', d.status === 'cancelado' ? 'Cancelada' : 'Entregada'],
    ['Cuenta como', CATEGORY_LABEL[d.category]],
    ['Juego y modo', `${d.game} · ${MODE_LABEL[d.mode]}`],
    ['Distancia conducida', dist(driven(d), u, 1)],
    ['Según el juego', `${dist(d.km, u, 1)} (prevista ${dist(d.plannedKm, u)})`],
    ['Carga', `${d.cargo || '—'} · ${mass(d.massKg, u)}`],
    ['Origen', `${d.from} · ${d.fromCompany}`],
    ['Destino', `${d.to} · ${d.toCompany}`],
    ['Camión', `${d.truck || '—'} ${d.plate}`],
    ['Ingresos', money(d.income, d.game)],
    ['Experiencia', `${num(d.xp)} XP`],
    ['Tiempo real', `${num(d.minutes)} min`],
    ['Velocidad máxima', speed(d.topKmh, u)],
    ['Velocidad media', d.avgKmh ? speed(d.avgKmh, u) : '—'],
    ['Combustible', d.fuelL > 0 ? `${volume(d.fuelL, u)} · ${consumption(d.km ? (d.fuelL / d.km) * 100 : 0, u)}` : '—'],
    ['Repostado', volume(d.refuelL, u)],
    ['Daño de la carga', `${num(d.cargoDamage * 100, 1)} %`],
    ['Daño del camión', `${num(d.truckDamage * 100, 1)} %`],
    ['Multas', `${d.fineCount} · ${money(d.fines, d.game)}`],
    ['Peajes y billetes', money(d.tolls, d.game)],
    ['Ferris y trenes', num(d.ferries)],
    ['Penalización', money(d.penalty, d.game)],
    ['Ayudas', [d.autoPark && 'aparcado automático', d.autoLoad && 'carga automática'].filter(Boolean).join(', ') || 'ninguna'],
  ]
  return (
    <section class="panel" aria-label="Entrega">
      <div class="actions"><button onClick={close}>Volver</button></div>
      <h2>{d.free ? 'Conducción libre' : route(d)}</h2>
      <p class="muted">{new Date(d.endedAt).toLocaleString('es-ES')}</p>
      <dl class="truck-detail">
        {rows.map(([k, v]) => (
          <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
        ))}
      </dl>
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
      <RouteMap routes={[d.route]} events={d.events} label="Ruta de la entrega" />
      {!!d.events?.length && <p class="muted">{d.events.map(([, , k]) => EVENT_LABEL[k]).join(' · ')}</p>}
      <label>
        Nota
        <textarea rows={3} value={note} onInput={(e) => setText(e.currentTarget.value)} />
      </label>
      <div class="actions">
        <button class="primary" disabled={note === d.note} onClick={() => void setNote(d.id, note.trim())}>Guardar nota</button>
        <button onClick={() => download(`recorrido-${d.date}.json`, JSON.stringify(trackJson(d)), 'application/json')}>Exportar recorrido</button>
        {isWebhook(prefs.discord[d.game]) && (
          <button onClick={async () => setSent((await postDiscord(prefs.discord[d.game], deliveryMessage(d, prefs))) ? 'Enviado a Discord.' : 'No se pudo enviar.')}>Enviar a Discord</button>
        )}
        <button onClick={() => { if (confirm(`¿Borrar la entrega ${route(d)}? No se puede deshacer.`)) void deleteDelivery(d.id).then(close) }}>Borrar entrega</button>
      </div>
      {sent && <p class="muted" role="status">{sent}</p>}
    </section>
  )
}

// ── Mapa ────────────────────────────────────────────────────────────────────

function TruckMapTab({ list, prefs }: { list: Delivery[]; prefs: Prefs }) {
  const live = useTruck()
  const [game, setGame] = useState<TruckGame>(live.game ?? (prefs.game || 'ETS2'))
  const [follow, setFollow] = useState(true)
  const here = live.game === game && live.sample ? live.sample : undefined
  const mine = list.filter((d) => d.game === game)
  const routes = [...mine.map((d) => d.route), ...(here && live.job ? [live.job.route] : [])]
  const places = cities(list, game)
  return (
    <>
      <div class="actions">
        {GAMES.map(([g, label]) => <button key={g} class={g === game ? 'primary' : ''} aria-pressed={g === game} onClick={() => setGame(g)}>{label}</button>)}
        {here && <button aria-pressed={follow} onClick={() => setFollow(!follow)}>{follow ? 'Ver todo' : 'Seguir al camión'}</button>}
      </div>
      <p class="muted">{places.length} ciudades · {mine.length} recorridos. El mapa se va dibujando con lo que conduces.</p>
      {here && <p class="muted" role="status">{speed(here.kmh, prefs.units)} · daños {num(here.truckDamage * 100, 1)} %</p>}
      <RouteMap routes={routes} places={places} here={here ? [here.x, here.z] : undefined} follow={follow} label={`Mapa de ${game}`} />
      {!routes.some((r) => r.length > 1) && <p class="muted">Todavía no hay recorridos en {game}.</p>}
    </>
  )
}
