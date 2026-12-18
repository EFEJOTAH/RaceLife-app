// Los apartados de camiones que repiten las páginas de TrucksBook sin servidor: visión general, seguimiento, entregas, actividad, perfil e info.
import { useState } from 'preact/hooks'
import {
  activity, addDays, awards, CATEGORY_LABEL, LIMIT_RACE, localDate, MODE_LABEL, realLimit, search, toCsv, totals,
  type Delivery, type Query, type TruckGame, type TruckMode,
} from '../../truck/logbook'
import { consumption, dist, money, num } from '../../truck/units'
import { saveSettings, type Driver, type Prefs, type TruckSettings } from '../../truck/store'
import { DeliveryList, download, MonthNav, RouteMap, Select, shortDate, Stat, trackJson } from './truckShared'

type Open = (id: string) => void

const GAME_OPTIONS = [['', 'Todos'], ['ETS2', 'ETS2'], ['ATS', 'ATS']] as const
const MODE_OPTIONS: [TruckMode | '', string][] = [['', 'Todos'], ...(Object.entries(MODE_LABEL) as [TruckMode, string][])]

/** Visión general de siempre y resumen de un día, como la página principal de TrucksBook. */
export function Overview({ list, settings, prefs, open }: { list: Delivery[]; settings: TruckSettings; prefs: Prefs; open: Open }) {
  const [game, setGame] = useState<TruckGame | ''>(prefs.game)
  const [mode, setMode] = useState<TruckMode | ''>(prefs.mode)
  const [day, setDay] = useState(() => localDate(Date.now()))
  const u = prefs.units
  const mine = search(list, { game: game || undefined, mode: mode || undefined })
  const all = totals(mine)
  const rows = mine.filter((d) => d.date === day)
  const t = totals(rows)
  const pinned = (settings.posts ?? []).filter((p) => p.pinned)
  return (
    <>
      {pinned.map((p) => (
        <article class="panel" key={p.id} aria-label="Publicación fijada">
          {p.text && <p class="truck-text">{p.text}</p>}
          {p.image && <img class="truck-post-img" src={p.image} alt="Foto de la publicación" />}
        </article>
      ))}
      <section class="panel" aria-label="Visión general">
        <h2>Visión general</h2>
        <div class="truck-filters">
          <Select<TruckGame | ''> label="Juego" value={game} options={GAME_OPTIONS} onChange={setGame} />
          <Select<TruckMode | ''> label="Modo" value={mode} options={MODE_OPTIONS} onChange={setMode} />
        </div>
        <dl class="truck-stats">
          <Stat label="Distancia" value={dist(all.km, u)} />
          <Stat label="Número de entregas" value={num(all.count)} />
        </dl>
      </section>
      <section class="panel" aria-label="Resumen del día">
        <h2>Resumen del día</h2>
        <div class="actions truck-month">
          <button aria-label="Día anterior" onClick={() => setDay(addDays(day, -1))}>‹</button>
          <strong>{shortDate(day)}</strong>
          <button aria-label="Día siguiente" onClick={() => setDay(addDays(day, 1))}>›</button>
          <button onClick={() => setDay(localDate(Date.now()))}>Hoy</button>
        </div>
        {rows.length === 0 ? (
          <p class="muted">No se completaron entregas ese día.</p>
        ) : (
          <p class="muted">{num(t.count)} trabajos · {dist(t.km, u)} aceptados · {num(t.hours, 1)} h al volante</p>
        )}
        <DeliveryList rows={rows} prefs={prefs} open={open} />
      </section>
    </>
  )
}

/** Todas las rutas de un mes sobre el mapa de cada juego. */
export function TruckTracking({ list }: { list: Delivery[] }) {
  const [month, setMonth] = useState(() => localDate(Date.now()).slice(0, 7))
  const rows = list.filter((d) => d.date.startsWith(month) && d.route.length > 1)
  return (
    <>
      <MonthNav month={month} onChange={setMonth} />
      {rows.length === 0 && <p class="muted">No hay recorridos este mes.</p>}
      {(['ETS2', 'ATS'] as const).map((g) => {
        const routes = rows.filter((d) => d.game === g).map((d) => d.route)
        return routes.length > 0 && (
          <section class="panel" key={g} aria-label={g}>
            <h2>{g} · {num(routes.length)} recorridos</h2>
            <RouteMap routes={routes} label={`Todas las rutas del mes en ${g}`} />
          </section>
        )
      })}
      {rows.length > 0 && (
        <div class="actions">
          <button onClick={() => download(`recorridos-${month}.json`, JSON.stringify(rows.map(trackJson)), 'application/json')}>Exportar recorridos</button>
        </div>
      )}
    </>
  )
}

const BLANK: Query = { since: '', until: '', text: '' }

/** El diario completo con cualquier filtro, y lo filtrado a CSV. */
export function TruckSearch({ list, prefs, open }: { list: Delivery[]; prefs: Prefs; open: Open }) {
  const [q, setQ] = useState<Query>(BLANK)
  const u = prefs.units
  const rows = search(list, q)
  const t = totals(rows)
  const set = (patch: Partial<Query>) => setQ((old) => ({ ...old, ...patch }))
  return (
    <>
      <section class="panel" aria-label="Filtros">
        <label>
          Buscar (ciudad, empresa, carga, camión, matrícula o nota)
          <input type="search" value={q.text} onInput={(e) => set({ text: e.currentTarget.value })} />
        </label>
        <div class="truck-filters">
          <label>
            Desde
            <input type="date" value={q.since} onChange={(e) => set({ since: e.currentTarget.value })} />
          </label>
          <label>
            Hasta
            <input type="date" value={q.until} onChange={(e) => set({ until: e.currentTarget.value })} />
          </label>
          <Select<TruckGame | ''> label="Juego" value={q.game ?? ''} options={GAME_OPTIONS} onChange={(v) => set({ game: v || undefined })} />
          <Select<TruckMode | ''> label="Modo" value={q.mode ?? ''} options={MODE_OPTIONS} onChange={(v) => set({ mode: v || undefined })} />
          <Select label="Categoría" value={q.category ?? ''} options={[['', 'Todas'], ...Object.entries(CATEGORY_LABEL)]} onChange={(v) => set({ category: (v || undefined) as Query['category'] })} />
          <Select label="Estado" value={q.status ?? ''} options={[['', 'Todos'], ['entregado', 'Entregadas'], ['cancelado', 'Canceladas']]} onChange={(v) => set({ status: (v || undefined) as Query['status'] })} />
        </div>
        <div class="actions">
          <button onClick={() => setQ(BLANK)}>Quitar filtros</button>
          <button disabled={!rows.length} onClick={() => download('camiones-busqueda.csv', toCsv(rows, prefs.csvSep, prefs.csvSkip))}>Exportar lo filtrado (CSV)</button>
        </div>
      </section>
      <p class="muted" role="status">
        {num(rows.length)} {rows.length === 1 ? 'resultado' : 'resultados'} · {dist(t.km, u)} · {num(t.tonnes)} t · {money(t.euros, 'ETS2')}{t.dollars > 0 && ` · ${money(t.dollars, 'ATS')}`} · {consumption(t.l100, u)}
      </p>
      <DeliveryList rows={rows} prefs={prefs} open={open} year />
    </>
  )
}

export function TruckActivity({ list, settings, open }: { list: Delivery[]; settings: TruckSettings; open: Open }) {
  const [shown, setShown] = useState(50)
  const feed = activity(list, settings.posts ?? [])
  return (
    <section class="panel" aria-label="Registro de actividades">
      <h2>Registro de actividades</h2>
      {feed.length === 0 && <p class="muted">Todavía no ha pasado nada.</p>}
      <ul class="truck-list">
        {feed.slice(0, shown).map((e, i) => {
          const body = (
            <span>
              <b>{e.title}</b>
              <small>{new Date(e.at).toLocaleString('es-ES')}{e.detail ? ` · ${e.detail}` : ''}</small>
            </span>
          )
          return <li key={`${e.at}-${i}`}>{e.delivery ? <button onClick={() => open(e.delivery!)}>{body}</button> : <div class="truck-row">{body}</div>}</li>
        })}
      </ul>
      {feed.length > shown && <div class="actions"><button onClick={() => setShown(shown + 50)}>Ver más</button></div>}
    </section>
  )
}

const DRIVER: [keyof Driver, string, string][] = [
  ['about', 'Sobre ti', ''], ['discord', 'Nombre en Discord', ''], ['truckersmp', 'Perfil de TruckersMP', 'https://truckersmp.com/user/…'], ['steam', 'Perfil de Steam', 'https://steamcommunity.com/…'],
]
/** Solo direcciones web: el enlace se abre fuera de la app. */
const isLink = (url: string) => /^https:\/\/\S+$/.test(url)

export function TruckProfile({ list, settings, prefs }: { list: Delivery[]; settings: TruckSettings; prefs: Prefs }) {
  const u = prefs.units
  const t = totals(list)
  const got = awards(t.km, t.count)
  const first = list.reduce((a, d) => (!a || d.date < a ? d.date : a), '')
  return (
    <>
      <section class="panel" aria-label="Ficha de conductor">
        <h2>Ficha de conductor</h2>
        <p class="muted">{first ? `Conduces desde el ${shortDate(first)}` : 'Todavía sin entregas'}{settings.company.name ? ` · ${settings.company.name}` : ''}</p>
        {DRIVER.map(([key, label, hint]) => {
          const value = settings.driver?.[key] ?? ''
          return (
            <label key={key}>
              {label}
              <input value={value} placeholder={hint} onChange={(e) => { const v = e.currentTarget.value.trim(); void saveSettings((s) => ({ driver: { about: '', discord: '', truckersmp: '', steam: '', ...s.driver, [key]: v } })) }} />
              {(key === 'steam' || key === 'truckersmp') && isLink(value) && <a href={value} target="_blank" rel="noreferrer">Abrir perfil</a>}
            </label>
          )
        })}
      </section>
      <section class="panel" aria-label="Tus cifras">
        <h2>Tus cifras</h2>
        <dl class="truck-stats">
          <Stat label="Distancia" value={dist(t.km, u)} />
          <Stat label="Entregas" value={num(t.count)} />
          {(Object.entries(MODE_LABEL) as [TruckMode, string][]).map(([mode, label]) => {
            const m = totals(search(list, { mode }))
            return m.count > 0 && <Stat key={mode} label={label} value={`${dist(m.km, u)} · ${num(m.count)}`} />
          })}
          {(['ETS2', 'ATS'] as const).map((game) => {
            const g = totals(search(list, { game }))
            return g.count > 0 && <Stat key={game} label={game} value={`${dist(g.km, u)} · ${num(g.count)}`} />
          })}
        </dl>
      </section>
      <section class="panel" aria-label="Premios">
        <h2>Premios · {got.filter((a) => a.done).length} de {got.length}</h2>
        <ul class="truck-awards">
          {got.map((a) => (
            <li key={a.label} class={a.done ? 'done' : ''}>
              <b>{a.label}</b>
              <progress max={100} value={a.pct} aria-label={a.label} />
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

export function TruckInfo() {
  const race = (game: TruckGame, mode: TruckMode) => `hasta ${realLimit(game, mode)} km/h`
  return (
    <>
      <section class="panel" aria-label="Cómo cuenta una entrega">
        <h2>Cómo cuenta una entrega</h2>
        <dl class="truck-detail">
          <div><dt>Real</dt><dd>ETS2 {race('ETS2', 'camion')} (autobús {race('ETS2', 'bus')}). ATS {race('ATS', 'camion')} (coche {race('ATS', 'coche')}).</dd></div>
          <div><dt>Carrera</dt><dd>Por encima de eso y hasta {LIMIT_RACE} km/h.</dd></div>
          <div><dt>World of Trucks</dt><dd>Los encargos externos, hasta {LIMIT_RACE} km/h.</dd></div>
          <div><dt>Inválida</dt><dd>Si pasas de {LIMIT_RACE} km/h: sale en la bitácora pero no suma.</dd></div>
          <div><dt>Kilómetros</dt><dd>Los que conduces de verdad (velocidad por tiempo al volante), no los del cuentakilómetros del juego.</dd></div>
        </dl>
      </section>
      <section class="panel" aria-label="Conectar el juego">
        <h2>Conectar el juego</h2>
        <p>Hace falta SimHub instalado, con su plugin puesto en ETS2 o ATS. Abre RaceLife en Windows y después el juego, y acepta las funciones avanzadas del SDK cuando pregunte.</p>
        <p class="muted">Todo se guarda en tu PC: no hay cuenta ni servidor, así que no hay clasificaciones de otros jugadores, mapa en vivo de compañeros ni foro.</p>
      </section>
    </>
  )
}
