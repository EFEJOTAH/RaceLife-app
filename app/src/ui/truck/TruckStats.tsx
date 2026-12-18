import { useState } from 'preact/hooks'
import {
  driven, best, CATEGORY_LABEL, cities, inFilter, lastMonths, localDate, MODE_LABEL, records, top, totals,
  type Category, type Delivery, type Filter, type TruckGame, type TruckMode,
} from '../../truck/logbook'
import { countryOf } from '../../truck/countries'
import { consumption, dist, mass, money, num, speed, volume } from '../../truck/units'
import type { Prefs } from '../../truck/store'
import { Flag } from '../shared/Flag'
import { Bars, monthName, route, Select, Stat } from './truckShared'

const COUNTRY = new Intl.DisplayNames(['es'], { type: 'region' })

export type StatsView = 'stats' | 'paises' | 'empresas' | 'conductor'

export function TruckStats({ list, prefs, view }: { list: Delivery[]; prefs: Prefs; view: StatsView }) {
  const today = localDate(Date.now())
  const u = prefs.units
  const [f, setF] = useState<Filter>({ period: today.slice(0, 7), game: prefs.game || undefined, mode: prefs.mode || undefined })
  // el mes y el año que tengan entregas, además de los actuales
  const years = [...new Set([today.slice(0, 4), ...list.map((d) => d.date.slice(0, 4))])].sort().reverse()
  const periods: [string, string][] = [[today.slice(0, 7), 'Este mes'], ...years.map((y): [string, string] => [y, y]), ['', 'Siempre']]
  const rows = list.filter((d) => inFilter(d, f))
  const t = totals(rows)
  const allTime = list.filter((d) => inFilter(d, { ...f, period: '' }))
  const tops: [string, ReturnType<typeof top>][] = view === 'empresas'
    ? [
      ['Empresas de destino', top(rows, (d) => d.toCompany, Infinity)],
      ['Empresas de origen', top(rows, (d) => d.fromCompany, Infinity)],
    ]
    : [
      ['Rutas más repetidas', top(rows, (d) => (d.from && d.to ? route(d) : ''))],
      ['Cargas', top(rows, (d) => d.cargo)],
      ['Ciudades de destino', top(rows, (d) => d.to)],
      ['Camiones', top(rows, (d) => d.truck)],
    ]
  const countries = view === 'paises' ? top(rows, (d) => (d.to ? countryOf(d.to, d.game) || '?' : ''), Infinity) : []
  const show: Record<string, (n: number, d: Delivery) => string> = {
    'Entrega más larga': (n) => dist(n, u),
    'Mejor pagada': (n, d) => money(n, d.game),
    'Carga más pesada': (n) => mass(n, u),
    'Más experiencia': (n) => `${num(n)} XP`,
    'Más rápida': (n) => speed(n, u),
  }
  const mine = records(rows)
  const rankings: [string, { key: string; count: number; km: number }[], (k: string) => string][] = [
    ['Tus mejores meses', best(allTime, 7).slice(0, 12), monthName],
    ['Tus mejores años', best(allTime, 4), (k) => k],
  ]
  return (
    <>
      <div class="truck-filters">
        <Select label="Periodo" value={f.period} options={periods} onChange={(period) => setF({ ...f, period })} />
        <Select<TruckGame | ''> label="Juego" value={f.game ?? ''} options={[['', 'Todos'], ['ETS2', 'ETS2'], ['ATS', 'ATS']]} onChange={(v) => setF({ ...f, game: v || undefined })} />
        <Select<TruckMode | ''> label="Modo" value={f.mode ?? ''} options={[['', 'Todos'], ...(Object.entries(MODE_LABEL) as [TruckMode, string][])]} onChange={(v) => setF({ ...f, mode: v || undefined })} />
        <Select<Category | ''> label="Categoría" value={f.category ?? ''} options={[['', 'Todas'], ...(Object.entries(CATEGORY_LABEL) as [Category, string][])]} onChange={(v) => setF({ ...f, category: v || undefined })} />
      </div>
      {view === 'stats' && (
      <>
      <dl class="truck-stats panel">
        <Stat label="Entregas" value={num(t.count)} />
        <Stat label="Distancia" value={dist(t.km, u)} />
        <Stat label="Media por entrega" value={dist(t.avgKm, u)} />
        <Stat label="Toneladas" value={num(t.tonnes, 1)} />
        <Stat label="Ingresos ETS2" value={money(t.euros, 'ETS2')} />
        <Stat label="Ingresos ATS" value={money(t.dollars, 'ATS')} />
        <Stat label="Experiencia" value={`${num(t.xp)} XP`} />
        <Stat label="Al volante" value={`${num(t.hours, 1)} h`} />
        <Stat label="Combustible" value={volume(t.fuelL, u)} />
        <Stat label="Consumo" value={consumption(t.l100, u)} />
        <Stat label="Velocidad media" value={speed(t.avgKmh, u)} />
        <Stat label="Velocidad máxima" value={speed(t.topKmh, u)} />
        <Stat label="Multas" value={`${t.fineCount} · ${num(t.fines)}`} />
        <Stat label="Peajes" value={num(t.tolls)} />
        <Stat label="Canceladas" value={num(t.cancelled)} />
        <Stat label="No cuentan" value={num(t.invalid)} />
        {(['ETS2', 'ATS'] as const).map((g) => {
          const n = cities(rows.filter((d) => d.status === 'entregado'), g).length
          return n > 0 && <Stat key={g} label={`Ciudades en ${g}`} value={num(n)} />
        })}
      </dl>
      <section class="panel" aria-label="Últimos doce meses">
        <h2>Distancia de los últimos 12 meses</h2>
        <Bars
          label="Distancia por mes"
          data={lastMonths(allTime, today.slice(0, 7)).map((m) => ({ key: m.key, short: monthName(m.key).slice(0, 3), value: m.km, tip: `${monthName(m.key)}: ${dist(m.km, u)} en ${m.count} entregas` }))}
        />
      </section>
      </>
      )}
      {view !== 'stats' && !rows.some((d) => d.status === 'entregado') && <p class="muted">Nada todavía con estos filtros.</p>}
      {countries.length > 0 && (
        <section class="panel" aria-label="Países">
          <h2>Países de destino</h2>
          <ol class="truck-top">
            {countries.map((x) => (
              <li key={x.name}>
                <span>{x.name === '?' ? 'Sin identificar' : <><Flag code={x.name} /> {COUNTRY.of(x.name)}</>}</span>
                <small>{x.count} · {dist(x.km, u)}</small>
              </li>
            ))}
          </ol>
        </section>
      )}
      {view === 'conductor' && mine.length > 0 && (
        <section class="panel" aria-label="Récords">
          <h2>Tus récords</h2>
          <dl class="truck-detail">
            {mine.map((r) => <div key={r.label}><dt>{r.label}</dt><dd>{show[r.label](r.label === 'Entrega más larga' ? driven(r.delivery) : r.amount, r.delivery)} · {route(r.delivery)}</dd></div>)}
          </dl>
        </section>
      )}
      {(view === 'stats' || view === 'empresas') && tops.filter(([, r]) => r.length).map(([title, r]) => (
        <section class="panel" key={title} aria-label={title}>
          <h2>{title}</h2>
          <ol class="truck-top">
            {r.map((x) => <li key={x.name}><span>{x.name}</span><small>{x.count} · {dist(x.km, u)}</small></li>)}
          </ol>
        </section>
      ))}
      {view === 'conductor' && rankings.filter(([, r]) => r.length).map(([title, r, name]) => (
        <section class="panel" key={title} aria-label={title}>
          <h2>{title}</h2>
          <ol class="truck-top">
            {r.map((m, i) => <li key={m.key}><span>{i + 1}.º {name(m.key)}</span><small>{m.count} · {dist(m.km, u)}</small></li>)}
          </ol>
        </section>
      ))}
    </>
  )
}
