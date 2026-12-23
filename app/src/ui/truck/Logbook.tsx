// Bitácora: las entregas de un mes, con su gráfica por días y su hoja de cálculo.
import { useState } from 'preact/hooks'
import { toCsv } from '../../truck/csv'
import type { Delivery, TruckMode } from '../../truck/logbook'
import { monthDays, months, totals } from '../../truck/stats'
import type { Prefs } from '../../truck/store'
import { dist, num } from '../../truck/units'
import { downloadText } from '../../lib/download'
import { isoDay } from '../../lib/format'
import { Bars, DeliveryList, MODE_OPTIONS, MonthNav, monthName, Select, shortDate, summary } from './truckShared'

export function Logbook({ list, prefs, open }: { list: Delivery[]; prefs: Prefs; open: (id: string) => void }) {
  const [month, setMonth] = useState(() => isoDay().slice(0, 7))
  const [mode, setMode] = useState<TruckMode | ''>(prefs.mode)
  const [allMonths, setAllMonths] = useState(false)
  const u = prefs.units
  const wanted = list.filter((d) => !mode || d.mode === mode)
  const rows = wanted.filter((d) => d.date.startsWith(month))
  const t = totals(rows)
  const save = (name: string, items: Delivery[]) => downloadText(`camiones-${name}.csv`, toCsv(items, prefs.csvSep, prefs.csvSkip))
  return (
    <>
      <div class="tk-bar">
        <MonthNav month={month} onChange={setMonth} />
        <Select<TruckMode | ''> label="Modo" value={mode} options={MODE_OPTIONS} onChange={setMode} />
        <button type="button" aria-expanded={allMonths} onClick={() => setAllMonths(!allMonths)}>Todos los meses</button>
      </div>
      {allMonths && (
        <ul class="tk-months">
          {months(wanted).map((m) => (
            <li key={m.key}>
              <button type="button" onClick={() => { setMonth(m.key); setAllMonths(false) }}><b>{monthName(m.key)}</b><span>{num(m.count)} entregas, {dist(m.km, u)}</span></button>
            </li>
          ))}
        </ul>
      )}
      {t.km > 0 && (
        <section class="panel" aria-label="Distancia por día">
          <h2>Distancia por día</h2>
          <Bars
            label="Distancia por día"
            data={monthDays(rows, month).map((d) => ({ key: d.key, short: String(Number(d.key.slice(8))), value: d.km, tip: `${shortDate(d.key)}: ${dist(d.km, u)} en ${d.count} entregas` }))}
          />
        </section>
      )}
      {rows.length === 0 ? <p class="muted">No hay entregas este mes.</p>
        : <DeliveryList title={monthName(month)} note={summary(t, u)} rows={rows} units={u} open={open} />}
      {list.length > 0 && (
        <div class="actions">
          <button type="button" disabled={!rows.length} onClick={() => save(month, rows)}>Exportar el mes (CSV)</button>
          <button type="button" onClick={() => save('todo', list)}>Exportar todo</button>
        </div>
      )}
    </>
  )
}
