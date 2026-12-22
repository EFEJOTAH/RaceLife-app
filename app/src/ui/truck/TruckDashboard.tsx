// Panel de ETS2 y ATS con dos pantallas: Dashboard (cómo te va) y Seguimiento (el encargo que llevas ahora, con el mapa del juego).
import { useEffect, useRef, useState } from 'preact/hooks'
import { gameMapUrl, mapOffset, toLatLon } from '../../truck/gameMap'
import { truckQueries, usePhoto } from '../../truck/photos'
import { addDays, localDate, search, totals, type Delivery, type TruckGame } from '../../truck/logbook'
import { dist, mass, money, num, speed } from '../../truck/units'
import { subscribeTruck, truckState, type Prefs, type TruckLive } from '../../truck/store'
import { countryOf } from '../../truck/countries'
import { companyColor, trailerFor } from '../../truck/look'
import { shortDate } from './truckShared'
import { TruckArt } from './TruckArt'
import { TruckArtSetup } from './TruckArtSetup'
import { gameCompany, gameTruck, gameTruck3d, hasGameArt } from '../../truck/gameArt'
import { Drivers } from './Drivers'
import { SYNC_GAMES } from '../../telemetry/sync'
import { useSync } from '../shared/SyncGuide'
import type { ComponentChildren } from 'preact'
import { TABS, type Tab } from './TruckMenu'
import { TruckIcon, type IconName } from './TruckIcon'
import { Milestone, Performance, Week } from './TruckInsights'
import { Cluster, fitZoom, ONLINE_SERVERS, RouteOverlay, useOnline } from './TruckGps'
import { cityNames, cityPos } from '../../truck/destination'
import './truckDashboard.css'

/** Cambio de los últimos 7 días frente a los 7 anteriores, en %; undefined si antes no hubo nada. */
export function weekChange(list: Delivery[], today: string, value: (rows: Delivery[]) => number): number | undefined {
  const between = (from: number, to: number) => value(list.filter((d) => d.date > addDays(today, from) && d.date <= addDays(today, to)))
  const before = between(-14, -7)
  return before ? Math.round(((between(-7, 0) - before) / before) * 100) : undefined
}

function Kpi({ icon, label, value, change }: { icon: IconName; label: string; value: string; change?: number }) {
  return (
    <div class="td-kpi">
      <i aria-hidden="true"><TruckIcon name={icon} /></i>
      <div>
        <b>{value}{change !== undefined && <em class={change < 0 ? 'down' : ''}>{change > 0 ? '+' : ''}{change} % {change < 0 ? '↘' : '↗'}</em>}</b>
        <span>{label}</span>
      </div>
    </div>
  )
}

/** Ingresos de cada uno de los últimos 6 meses, en una curva. */
function Profit({ rows, game, today }: { rows: Delivery[]; game: TruckGame; today: string }) {
  const [y, m] = today.split('-').map(Number)
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(y, m - 6 + i, 1)
    return { key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: d.toLocaleDateString('es', { month: 'short' }) }
  })
  const values = months.map(({ key }) => rows.filter((r) => r.status === 'entregado' && r.date.startsWith(key)).reduce((s, r) => s + r.income, 0))
  const max = Math.max(...values, 1)
  const pts = values.map((v, i) => [i * 60, 100 - (v / max) * 88] as const)
  const line = pts.map(([px, py], i) => (i ? `C${px - 30} ${pts[i - 1][1]} ${px - 30} ${py} ${px} ${py}` : `M${px} ${py}`)).join('')
  return (
    <section class="td-card td-profit">
      <h3>Ingresos en el tiempo</h3>
      <p class="td-big">{money(values.reduce((a, b) => a + b, 0), game)}<small>últimos 6 meses</small></p>
      <svg viewBox="0 0 300 104" preserveAspectRatio="none" role="img" aria-label={months.map((mo, i) => `${mo.label}: ${money(values[i], game)}`).join(', ')}>
        <path d={`${line}L300 104L0 104Z`} style={{ fill: 'var(--lime, #c6f22e)', fillOpacity: .16 }} />
        <path d={line} fill="none" style={{ stroke: 'var(--lime, #c6f22e)' }} stroke-width="2" vector-effect="non-scaling-stroke" />
      </svg>
      <div class="td-axis">{months.map((mo) => <span key={mo.key}>{mo.label}</span>)}</div>
    </section>
  )
}

/** Lo que se puede deslizar el mapa antes de volver a centrarlo; el iframe sobresale 260 px por cada lado (CSS). */
const SLIDE_PX = 190

/**
 * El mapa del juego. Entre muestra y muestra se desliza con CSS, que es fluido; la página de dentro solo se recentra
 * (con location.replace, para no llenar el historial) al acercarse al borde o al cambiar el zoom.
 */
function GameMap({ lat, lon, zoom }: { lat: number; lon: number; zoom: number }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [first] = useState(() => gameMapUrl(lat, lon, zoom))
  const anchor = useRef({ lat, lon, zoom })
  useEffect(() => {
    const el = frame.current
    if (!el) return
    const a = anchor.current
    const [x, y] = mapOffset([a.lat, a.lon], [lat, lon], zoom)
    if (a.zoom === zoom && Math.abs(x) < SLIDE_PX && Math.abs(y) < SLIDE_PX) {
      el.style.transition = 'transform .25s linear'
      el.style.transform = `translate(${-x}px, ${-y}px)`
      return
    }
    anchor.current = { lat, lon, zoom }
    el.contentWindow?.location.replace(gameMapUrl(lat, lon, zoom))
    // un momento para que el mapa de dentro pinte el centro nuevo antes de quitar el desplazamiento
    const t = setTimeout(() => { el.style.transition = 'none'; el.style.transform = '' }, 60)
    return () => clearTimeout(t)
  }, [lat, lon, zoom])
  return <iframe ref={frame} src={first} title="Mapa del juego" referrerpolicy="no-referrer" sandbox="allow-scripts allow-same-origin" />
}

/** Logo de la empresa en el juego; si no está, sus iniciales con su color. */
function CompanyBadge({ name }: { name: string }) {
  const [missing, setMissing] = useState<string>()
  return name && missing !== name
    ? <img class="td-logo" src={gameCompany(name)} alt={name} onError={() => setMissing(name)} />
    : <i class="td-logo" style={{ background: companyColor(name) }}>{(name || '?').slice(0, 2).toUpperCase()}</i>
}

/** Encargos inventados para ver cómo queda sin tener el juego abierto. No se guardan. */
const DEMOS: { game: TruckGame; brand: string; model: string; cargo: string; company: string; from: string; to: string; at: [number, number] }[] = [
  { game: 'ETS2', brand: 'Scania', model: 'S 730', cargo: 'Naranjas', company: 'Posped', from: 'Valencia', to: 'Lyon', at: [45.764, 4.8357] },
  { game: 'ETS2', brand: 'Volvo', model: 'FH16', cargo: 'Diesel', company: 'Eurogoodies', from: 'Madrid', to: 'Bilbao', at: [43.263, -2.935] },
  { game: 'ETS2', brand: 'MAN', model: 'TGX', cargo: 'Excavadora', company: 'Stokes', from: 'Berlín', to: 'Praga', at: [50.075, 14.437] },
  { game: 'ATS', brand: 'Peterbilt', model: '579', cargo: 'Troncos', company: 'Deepgrove', from: 'Portland', to: 'Boise', at: [43.615, -116.202] },
  { game: 'ATS', brand: 'Kenworth', model: 'W900', cargo: 'Coches', company: 'Voltison', from: 'Reno', to: 'Phoenix', at: [33.448, -112.074] },
]
function demoLive(i: number): TruckLive {
  const d = DEMOS[i]
  const info = { mode: 'camion' as const, from: d.from, fromCompany: d.company, to: d.to, toCompany: d.company, cargo: d.cargo, cargoId: d.cargo === 'Excavadora' ? 'excavator' : undefined, massKg: 19400, plannedKm: 620, income: 18650, market: '' }
  const common = { brand: d.brand, model: d.model, plate: 'EJEMPLO', cargoDamage: 0.012, truckDamage: 0 }
  return {
    game: d.game,
    sample: { type: 'truck', game: d.game, paused: false, kmh: 86, limit: 90, odo: 0, fuel: 400, x: 0, z: 0, job: info, ...common },
    job: { key: 'ejemplo', game: d.game, info, startedAt: 0, activeMs: 0, lastAt: 0, km: 415, topKmh: 89, fuelL: 142, fines: 400, fineCount: 1, tolls: 86, ferries: 0, refuelL: 0, route: [], step: 100, ...common },
  }
}
function demoList(today: string): Delivery[] {
  return Array.from({ length: 24 }, (_, i) => {
    const d = DEMOS[i % DEMOS.length]
    return {
      id: `ejemplo-${i}`, updatedAt: 0, game: d.game, mode: 'camion', status: i % 9 === 8 ? 'cancelado' : 'entregado',
      startedAt: 0, endedAt: 0, date: addDays(today, -i * 7), minutes: 60, km: 420 + ((i * 137) % 700), plannedKm: 600,
      cargo: d.cargo, massKg: 19400, from: d.from, fromCompany: d.company, to: d.to, toCompany: d.company, market: '',
      truck: `${d.brand} ${d.model}`, plate: 'EJEMPLO', income: 9000 + ((i * 4391) % 16000), xp: 0, penalty: 0,
      cargoDamage: i % 5 === 3 ? 0.06 : 0, truckDamage: 0, topKmh: 89, fuelL: 140, fines: 0, fineCount: 0, tolls: 0, ferries: 0, refuelL: 0,
    } as unknown as Delivery
  })
}

type View = 'panel' | 'ruta' | 'flota'

export function TruckDashboard({ list, prefs, open, go, tab, page }: { list: Delivery[]; prefs: Prefs; open: (id: string) => void; go: (t: Tab) => void; tab: Tab; page: ComponentChildren }) {
  const show = (v: View) => { setView(v); go('dashboard') }
  const at_ = (v: View) => (!page && view === v ? 'page' as const : undefined)
  const [real, setReal] = useState(truckState)
  useEffect(() => subscribeTruck(setReal), [])
  const [demo, setDemo] = useState<number>()
  const [view, setView] = useState<View>(real.job ? 'ruta' : 'panel')
  const live = demo === undefined ? real : demoLive(demo)
  const [picked, setGame] = useState<TruckGame>(real.game ?? (prefs.game || 'ETS2'))
  const game = demo === undefined ? picked : DEMOS[demo].game
  const [text, setText] = useState('')
  const { busy, result, run, dialog } = useSync()
  const sync = busy ? 'busy' as const : result
  const connect = () => void run(SYNC_GAMES.find((g) => g.name === (game === 'ATS' ? 'American Truck Simulator' : 'Euro Truck Simulator 2'))!)
  const u = prefs.units
  const today = localDate(Date.now())
  const mine = (demo === undefined ? list : demoList(today)).filter((d) => d.game === game)
  const jobs = mine.filter((d) => !d.free)
  const t = totals(mine)
  const delivered = jobs.filter((d) => d.status === 'entregado')

  const sample = live.game === game ? live.sample : undefined
  const job = sample?.job ? live.job : undefined
  const info = job?.info
  const pct = job && info?.plannedKm ? Math.min(100, Math.round((job.km / info.plannedKm) * 100)) : 0
  const last = jobs[0]
  const trip = info ?? last
  const truck = sample ? `${sample.brand} ${sample.model}`.trim() : last?.truck ?? ''
  const plate = sample?.plate || last?.plate || ''
  const kind = info && info.mode === 'camion' ? trailerFor(sample?.trailer ?? '', info.cargo) : undefined
  // en «Carga del camión» va siempre con remolque, haya encargo o no; del portacoches no hay modelo
  const loaded = kind ?? trailerFor(sample?.trailer ?? '', trip?.cargo ?? '')
  const kind3d = loaded === 'coches' ? 'plataforma' : loaded
  const cerrado = !!sample?.trailer && !['plataforma', 'gondola', 'contenedor', 'madera'].includes(loaded)
  const [art, setArt] = useState<boolean>()
  useEffect(() => { void hasGameArt().then(setArt) }, [])
  const truckArt = art ? gameTruck(truck) : undefined
  const truckPhoto = usePhoto(art === undefined || truckArt ? [] : truckQueries(truck))
  const truckImg = truckArt ?? truckPhoto?.thumbUrl
  const at = demo !== undefined ? DEMOS[demo].at : sample ? toLatLon(game, sample.x, sample.z) : undefined
  // con camión el mapa va fijado a él: si se arrastrara o se hiciera zoom dentro, el marcador se quedaría en otro sitio
  const [mapZoom, setMapZoom] = useState(10)
  // el juego no manda el GPS que marcas a mano: se elige aquí la ciudad y manda sobre la del encargo
  const [manual, setManual] = useState(() => localStorage.getItem('racelife.truck.dest') ?? '')
  const pickDest = (v: string) => { setManual(v); if (v) localStorage.setItem('racelife.truck.dest', v); else localStorage.removeItem('racelife.truck.dest') }
  const destName = manual && cityPos(game, manual) ? manual : info?.to
  const dest = demo === undefined && destName ? cityPos(game, destName) : undefined
  const [onlineOn, setOnlineOn] = useState(() => localStorage.getItem('racelife.truck.online') === '1')
  const [servers, setServers] = useState<Record<string, number>>(() => { try { return JSON.parse(localStorage.getItem('racelife.truck.servers') || '{}') } catch { return {} } })
  const server = servers[game] ?? ONLINE_SERVERS[game][0][0]
  const { others, error: onlineError } = useOnline(onlineOn && demo === undefined, server, sample)
  const [lat, lon] = at ?? (game === 'ATS' ? [38.5, -114] : [48.5, 9])

  const damaged = delivered.filter((d) => d.cargoDamage > 0.01).length
  const clean = delivered.length - damaged
  const cancelled = jobs.length - delivered.length
  const share = (n: number) => (jobs.length ? (n / jobs.length) * 100 : 0)
  const countries = Object.entries(delivered.reduce<Record<string, number>>((acc, d) => {
    const c = countryOf(d.to, game)
    if (c) acc[c] = (acc[c] ?? 0) + d.km
    return acc
  }, {})).sort((a, b) => b[1] - a[1]).slice(0, 5)
  const found = search(jobs, { text }).slice(0, 8)
  // «cargado» lo dice el juego: hasta entonces vas de vacío a por la mercancía
  const loading = !!job && sample?.job?.loaded === false
  const stage = job ? (loading ? 2 : pct >= 95 ? 4 : 3) : last?.status === 'entregado' ? 5 : 0
  const steps: [string, string][] = [
    ['Aceptado', trip ? `${trip.cargo || 'Encargo'} en ${trip.fromCompany || trip.from}` : ''],
    [loading ? 'Recoger la carga' : 'Cargado', trip ? trip.from : ''],
    ['En ruta', job && info && !loading ? `${dist(job.km, u)} recorridos${info.plannedKm ? `, faltan ${dist(Math.max(0, info.plannedKm - job.km), u)}` : ''}` : ''],
    ['Llegando', trip ? trip.to : ''],
    ['Entregado', trip ? trip.toCompany : ''],
  ]

  return (
    <div class="td-shell">
      {dialog}
      <aside class="td td-side">
        <p class="td-hello"><span aria-hidden="true"><TruckIcon name="camion" /></span><span>Hola,<b>conductor</b></span></p>
        <div class="td-games" role="group" aria-label="Juego">
          {(['ETS2', 'ATS'] as const).map((g) => (
            <button key={g} type="button" aria-pressed={g === game} onClick={() => { setDemo(undefined); setGame(g) }}>{g}</button>
          ))}
        </div>
        <nav aria-label="Apartados de camiones">
          <button type="button" aria-current={at_('panel')} onClick={() => show('panel')}><i aria-hidden="true"><TruckIcon name="dashboard" /></i>Dashboard</button>
          <button type="button" aria-current={at_('ruta')} onClick={() => show('ruta')}><i aria-hidden="true"><TruckIcon name="ruta" /></i>Seguimiento</button>
          <button type="button" aria-current={at_('flota')} onClick={() => show('flota')}><i aria-hidden="true"><TruckIcon name="camioneros" /></i>Camioneros</button>
          {TABS.map(([key, icon, label]) => (
            <button key={key} type="button" aria-current={key === tab ? 'page' : undefined} onClick={() => go(key)}><i aria-hidden="true"><TruckIcon name={icon} /></i>{label}</button>
          ))}
        </nav>
        <button type="button" class="td-cta" disabled={sync === 'busy'} onClick={connect}>{sync === 'busy' ? 'Conectando…' : 'Conectar telemetría'}</button>
        {sync && sync !== 'busy' && <p class={`td-sync${sync.ok ? ' ok' : ''}`} role="status">{sync.text}</p>}
        <p class={`td-live${sample ? ' on' : ''}`}>{demo !== undefined ? '● Datos de ejemplo' : sample ? `● En directo, ${speed(sample.kmh, u)}` : '○ Juego cerrado'}</p>
        {demo === undefined
          ? !sample && <button type="button" class="td-ghost" onClick={() => setDemo(0)}>Ver un ejemplo</button>
          : (
            <div class="td-demo">
              <button type="button" class="td-ghost" onClick={() => setDemo((demo + 1) % DEMOS.length)}>Otro camión</button>
              <button type="button" class="td-ghost" onClick={() => setDemo(undefined)}>Salir del ejemplo</button>
            </div>
          )}
      </aside>

      {page ? <div class="truck-page td-classic">{page}</div> : <div class="td td-body">
      {view === 'flota' ? <Drivers game={game} units={u} /> : view === 'panel' ? (
        <div class="td-main td-panel">
          <h2 class="td-title">Dashboard</h2>
          <div class="td-kpis">
            <Kpi icon="entregado" label="Entregas" value={num(t.count)} change={weekChange(mine, today, (r) => totals(r).count)} />
            <Kpi icon="distancia" label="Distancia" value={dist(t.km, u)} change={weekChange(mine, today, (r) => totals(r).km)} />
            <Kpi icon="ingresos" label="Ingresos" value={money(game === 'ETS2' ? t.euros : t.dollars, game)} change={weekChange(mine, today, (r) => { const x = totals(r); return x.euros + x.dollars })} />
          </div>
          <section class="td-card td-eff">
            <h3>Cómo van tus entregas</h3>
            <div class="td-eff-row">
              <div class="td-donut" style={{ '--a': `${share(clean)}%`, '--b': `${share(clean + damaged)}%`, '--c': jobs.length ? '#f47067' : '#2a2f2c' }}><span><b>{jobs.length}</b>encargos</span></div>
              <ul>
                <li><i style={{ background: 'var(--lime, #c6f22e)' }} />Sin daños<b>{clean}</b></li>
                <li><i style={{ background: '#f8c51c' }} />Con daños<b>{damaged}</b></li>
                <li><i style={{ background: '#f47067' }} />Canceladas<b>{cancelled}</b></li>
              </ul>
            </div>
          </section>
          <section class="td-card td-onroad">
            <h3>{job ? 'Tu camión está en ruta' : 'Tu camión'}</h3>
            <p class="td-big">{job ? `${pct} %` : truck || 'Sin camión todavía'}{job && <small>del viaje a {info?.to}</small>}</p>
            <button type="button" class="td-cta" onClick={() => setView('ruta')}>Ver seguimiento</button>
            {art === false && <TruckArtSetup />}
            {truckArt
              ? <iframe class="td-3d" key={truckArt} src={gameTruck3d(truckArt)} title={truck} tabIndex={-1} />
              : truckImg && <img src={truckImg} alt={truck} title={truckPhoto?.credit} />}
          </section>
          <Profit rows={jobs} game={game} today={today} />
          <Performance rows={mine} game={game} prefs={prefs} />
          <Week rows={mine} today={today} prefs={prefs} />
          <Milestone rows={mine} />
          <section class="td-card td-countries">
            <h3>Kilómetros por país</h3>
            {countries.length ? (
              <ul>
                {countries.map(([c, km]) => (
                  <li key={c}><span>{c}</span><i style={{ '--w': `${(km / countries[0][1]) * 100}%` }} /><b>{dist(km, u)}</b></li>
                ))}
              </ul>
            ) : <p class="td-muted">Saldrán con tus primeras entregas.</p>}
          </section>
          <section class="td-card td-table">
            <div class="td-table-head">
              <h3>Tus envíos</h3>
              <input type="search" placeholder="Ciudad, empresa, carga…" aria-label="Buscar entrega" value={text} onInput={(e) => setText(e.currentTarget.value)} />
            </div>
            {found.length ? (
              <div class="td-scroll">
                <table>
                  <thead><tr><th>Ruta</th><th>Carga</th><th>Peso</th><th>Estado</th><th>Paga</th><th>Fecha</th></tr></thead>
                  <tbody>
                    {found.map((d) => (
                      <tr key={d.id}>
                        <td>{demo === undefined ? <button type="button" onClick={() => open(d.id)}>{d.from || '?'} → {d.to || '?'}</button> : `${d.from} → ${d.to}`}</td>
                        <td>{d.cargo || '—'}</td>
                        <td>{mass(d.massKg, u)}</td>
                        <td><span class={`td-state${d.status === 'cancelado' ? ' bad' : ''}`}>{d.status === 'cancelado' ? 'Cancelada' : 'Entregada'}</span></td>
                        <td>{money(d.income, game)}</td>
                        <td>{shortDate(d.date)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p class="td-muted">{text ? 'Nada con ese nombre.' : `Todavía no hay entregas en ${game}.`}</p>}
          </section>
        </div>
      ) : (
        <div class="td-main td-ruta">
          <section class={`td-mapcard${at ? ' follow' : ''}`}>
            <GameMap key={game} lat={lat} lon={lon} zoom={at ? mapZoom : 4} />
            {at && (
              <>
                <RouteOverlay game={game} at={[lat, lon]} zoom={mapZoom} route={demo === undefined && live.job ? live.job.route : []} others={others} dest={dest} destName={destName} />
                <span class="td-pin" aria-hidden="true">
                  <svg viewBox="0 0 48 60">
                    <path d="M24 58.5C24 58.5 3 38 3 23a21 21 0 0 1 42 0c0 15-21 35.5-21 35.5z" fill="#2f80ed" style={{ fill: 'var(--lime, #c6f22e)' }} stroke="#10140a" stroke-width="2.5" stroke-linejoin="round" />
                    <path d="M14.5 12a4 4 0 0 1 4-4h11a4 4 0 0 1 4 4v20.500h-19zM15.500 32h4v4h-4zM28.500 32h4v4h-4zM10.500 14h2.500v7h-2.500zM35 14h2.500v7H35z" fill="#fff" />
                    <path d="M17.500 12.500h13v8.500h-13z" style={{ fill: 'var(--lime, #c6f22e)' }} />
                    <path d="M19.500 25h9M19.500 28h9" style={{ stroke: 'var(--lime, #c6f22e)' }} stroke-width="1.600" stroke-linecap="round" />
                  </svg>
                </span>
                {demo === undefined && (
                  <div class="td-tools">
                  <div class="td-online td-dest-pick">
                    <label>Destino <input list="td-cities" value={manual} placeholder={info?.to || 'Ciudad'} onChange={(e) => pickDest((e.currentTarget as HTMLInputElement).value)} /></label>
                    <datalist id="td-cities">{cityNames(game).map((c) => <option key={c} value={c} />)}</datalist>
                    {manual && <button type="button" onClick={() => pickDest('')}>Quitar</button>}
                  </div>
                  <div class="td-online">
                    <label><input type="checkbox" checked={onlineOn} onChange={(e) => { const v = (e.currentTarget as HTMLInputElement).checked; setOnlineOn(v); localStorage.setItem('racelife.truck.online', v ? '1' : '0') }} /> Camiones online</label>
                    {onlineOn && (
                      <select aria-label="Servidor de TruckersMP" value={server} onChange={(e) => { const next = { ...servers, [game]: Number((e.currentTarget as HTMLSelectElement).value) }; setServers(next); localStorage.setItem('racelife.truck.servers', JSON.stringify(next)) }}>
                        {ONLINE_SERVERS[game].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                      </select>
                    )}
                    {onlineOn && <small>{onlineError || `${others.length} cerca`}</small>}
                  </div>
                  </div>
                )}
                <div class="td-zoom">
                  <button type="button" aria-label="Acercar" disabled={mapZoom >= 13} onClick={() => setMapZoom(mapZoom + 1)}>+</button>
                  {dest && sample && <button type="button" aria-label="Ver el destino" title="Ver camión y destino" onClick={() => setMapZoom(fitZoom(game, [sample.x, sample.z], dest, 900, 520))}>⤢</button>}
                  <button type="button" aria-label="Alejar" disabled={mapZoom <= 4} onClick={() => setMapZoom(mapZoom - 1)}>−</button>
                </div>
              </>
            )}
            <h2 class="td-title">Encargo actual</h2>
            {job && info ? (
              <>
                <p class="td-arrival"><span>Hasta el destino</span><b>{dist(sample?.ind && sample.ind.navKm > 0 ? sample.ind.navKm : Math.max(0, info.plannedKm - job.km), u)}</b></p>
                <p class="td-od"><span><small>Origen</small>{info.from}</span><i aria-hidden="true"><TruckIcon name="camion" /></i><span><small>Destino</small>{info.to}</span></p>
              </>
            ) : <p class="td-wait">Abre {game} y coge un encargo: aquí verás tu camión moverse por el mapa.</p>}
            <small class="td-attr">Mapa: © Trucker Mudgeon</small>
          </section>
          {sample && <Cluster s={sample} u={u} job={job} />}
          <section class="td-card td-load">
            <h3>Carga del camión</h3>
            <dl>
              <div><dt>Camión</dt><dd>{truck || '—'}</dd></div>
              <div><dt>Matrícula</dt><dd>{plate || '—'}</dd></div>
              <div><dt>Peso</dt><dd>{trip ? mass(trip.massKg, u) : '—'}</dd></div>
            </dl>
            {truckArt ? (
              <>
                <div class="td-stage">
                  <iframe class="td-3d" key={truckArt + kind3d + trip?.fromCompany + info?.cargoId + cerrado} src={gameTruck3d(truckArt, kind3d, trip?.fromCompany, info?.cargoId, cerrado)} title={`${truck} con remolque de ${kind3d}`} tabIndex={-1} />
                </div>
                {job && <div class="td-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} style={{ '--p': `${pct}%` }}><b>{pct} % del viaje</b></div>}
              </>
            ) : truckPhoto ? (
              <img class="td-photo" src={truckPhoto.thumbUrl} alt={truck} title={truckPhoto.credit} />
            ) : (
              <TruckArt truck={truck} game={game} company={info?.fromCompany ?? ''} cargo={info?.cargo ?? ''} pct={pct} trailer={kind} />
            )}
            {art === false && <TruckArtSetup />}
          </section>
          <section class="td-card td-info">
            <h3>Estado del encargo</h3>
            <ol>
              {steps.map(([name, detail], i) => (
                <li key={name} class={i < stage ? (i === stage - 1 && job ? 'now' : 'done') : ''}><b>{name}</b><span>{detail}</span></li>
              ))}
            </ol>
          </section>
          <section class="td-card td-order">
            <h3>Detalles</h3>
            {trip ? (
              <>
                <p class="td-party"><CompanyBadge name={trip.fromCompany} /><span><small>Recoges en</small>{trip.fromCompany || trip.from}</span></p>
                <p class="td-party"><CompanyBadge name={trip.toCompany} /><span><small>Entregas en</small>{trip.toCompany || trip.to}</span></p>
                <dl>
                  <div><dt>Carga</dt><dd>{trip.cargo || '—'}</dd></div>
                  <div><dt>Paga</dt><dd>{money(trip.income, game)}</dd></div>
                </dl>
              </>
            ) : <p class="td-muted">Sin encargo.</p>}
          </section>
          <section class="td-card td-costs">
            <h3>Gastos del viaje</h3>
            <dl>
              <div><dt>Combustible</dt><dd>{job ? `${num(job.fuelL)} l` : last ? `${num(last.fuelL)} l` : '—'}</dd></div>
              <div><dt>Peajes</dt><dd>{job || last ? money((job ?? last).tolls, game) : '—'}</dd></div>
              <div><dt>Multas</dt><dd>{job || last ? money((job ?? last).fines, game) : '—'}</dd></div>
              <div><dt>Daño de la carga</dt><dd>{job || last ? `${num((job ?? last).cargoDamage * 100, 1)} %` : '—'}</dd></div>
            </dl>
          </section>
        </div>
      )}
      </div>}
    </div>
  )
}
