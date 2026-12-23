// Estadísticas de camiones: las cifras del periodo elegido, el último año y lo que más se repite.
import { useState } from 'preact/hooks'
import type { Category, Delivery, TruckMode } from '../../truck/logbook'
import { cities, inFilter, lastMonths, top, totals, type Filter } from '../../truck/stats'
import type { Prefs } from '../../truck/store'
import { consumption, dist, money, num, speed, volume } from '../../truck/units'
import { isoDay } from '../../lib/format'
import { Bars, CATEGORY_OPTIONS, GAMES, MODE_OPTIONS, monthName, route, Select } from './truckShared'

export function TruckStats({ list, prefs }: { list: Delivery[]; prefs: Prefs }) {
  const month = isoDay().slice(0, 7)
  const u = prefs.units
  const [f, setF] = useState<Filter>({ period: month, mode: prefs.mode || undefined })
  const set = (patch: Partial<Filter>) => setF({ ...f, ...patch })
  // los años que tengan entregas, además del actual
  const years = [...new Set([month.slice(0, 4), ...list.map((d) => d.date.slice(0, 4))])].sort().reverse()
  const rows = list.filter((d) => inFilter(d, f))
  const t = totals(rows)
  const year = lastMonths(list.filter((d) => inFilter(d, { ...f, period: '' })), month)
  const done = rows.filter((d) => d.status === 'entregado')
  const figures: [string, string][] = [
    ['Entregas', num(t.count)], ['Distancia', dist(t.km, u)], ['Media por entrega', dist(t.avgKm, u)], ['Toneladas', num(t.tonnes, 1)],
    ['Ingresos', [t.euros > 0 || !t.dollars ? money(t.euros, 'ETS2') : '', t.dollars > 0 ? money(t.dollars, 'ATS') : ''].filter(Boolean).join(' y ')], ['Experiencia', `${num(t.xp)} XP`], ['Al volante', `${num(t.hours, 1)} h`],
    ['Combustible', volume(t.fuelL, u)], ['Consumo', consumption(t.l100, u)], ['Velocidad media', speed(t.avgKmh, u)], ['Velocidad máxima', speed(t.topKmh, u)],
    ['Multas', t.fineCount ? `${t.fineCount} (${num(t.fines)})` : '0'], ['Peajes', num(t.tolls)], ['Canceladas', num(t.cancelled)], ['No cuentan', num(t.invalid)],
    ...GAMES.map((g): [string, number] => [`Ciudades en ${g}`, cities(done, g).length]).filter(([, n]) => n > 0).map(([label, n]): [string, string] => [label, num(n)]),
  ]
  const tops = [
    { title: 'Rutas más repetidas', rows: top(rows, (d) => (d.from && d.to ? route(d) : '')) },
    { title: 'Cargas', rows: top(rows, (d) => d.cargo) },
    { title: 'Ciudades de destino', rows: top(rows, (d) => d.to) },
    { title: 'Camiones', rows: top(rows, (d) => d.truck) },
  ].filter((x) => x.rows.length)
  return (
    <>
      <div class="truck-filters">
        <Select label="Periodo" value={f.period} options={[[month, 'Este mes'], ...years.map((y): [string, string] => [y, y]), ['', 'Siempre']]} onChange={(period) => set({ period })} />
        <Select<TruckMode | ''> label="Modo" value={f.mode ?? ''} options={MODE_OPTIONS} onChange={(v) => set({ mode: v || undefined })} />
        <Select<Category | ''> label="Categoría" value={f.category ?? ''} options={CATEGORY_OPTIONS} onChange={(v) => set({ category: v || undefined })} />
      </div>
      <dl class="truck-stats panel">
        {figures.map(([label, value]) => <div key={label} class="truck-stat"><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <section class="panel" aria-label="Últimos doce meses">
        <h2>Distancia de los últimos 12 meses</h2>
        <Bars
          label="Distancia por mes"
          data={year.map((m) => ({ key: m.key, short: monthName(m.key).slice(0, 3), value: m.km, tip: `${monthName(m.key)}: ${dist(m.km, u)} en ${m.count} entregas` }))}
        />
      </section>
      <div class="tk-tops">
      {tops.map(({ title, rows: list }) => (
        <section class="panel" key={title} aria-label={title}>
          <h2>{title}</h2>
          <ol class="truck-top">
            {list.map((x) => <li key={x.name}><span>{x.name}</span><small>{x.count} {x.count === 1 ? 'vez' : 'veces'}, {dist(x.km, u)}</small></li>)}
          </ol>
        </section>
      ))}
      </div>
    </>
  )
}
