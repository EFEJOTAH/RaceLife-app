// Envíos: todas las entregas con cualquier filtro, y lo filtrado a una hoja de cálculo.
import { useState } from 'preact/hooks'
import { toCsv } from '../../truck/csv'
import type { Category, Delivery, TruckMode } from '../../truck/logbook'
import { search, totals, type Query } from '../../truck/stats'
import type { Prefs } from '../../truck/store'
import { downloadText } from '../../lib/download'
import { CATEGORY_OPTIONS, DeliveryList, MODE_OPTIONS, monthName, Select, summary } from './truckShared'

const BLANK: Query = { since: '', until: '', text: '' }

export function Search({ list, prefs, open }: { list: Delivery[]; prefs: Prefs; open: (id: string) => void }) {
  const [q, setQ] = useState<Query>(BLANK)
  const u = prefs.units
  const rows = search(list, q)
  const months = [...new Set(rows.map((d) => d.date.slice(0, 7)))]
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
          <Select<TruckMode | ''> label="Modo" value={q.mode ?? ''} options={MODE_OPTIONS} onChange={(v) => set({ mode: v || undefined })} />
          <Select<Category | ''> label="Categoría" value={q.category ?? ''} options={CATEGORY_OPTIONS} onChange={(v) => set({ category: v || undefined })} />
          <Select<Delivery['status'] | ''> label="Estado" value={q.status ?? ''} options={[['', 'Todos'], ['entregado', 'Entregadas'], ['cancelado', 'Canceladas']]} onChange={(v) => set({ status: v || undefined })} />
        </div>
        <div class="actions">
          <button type="button" onClick={() => setQ(BLANK)}>Quitar filtros</button>
          <button type="button" disabled={!rows.length} onClick={() => downloadText('camiones-busqueda.csv', toCsv(rows, prefs.csvSep, prefs.csvSkip))}>Exportar lo filtrado (CSV)</button>
        </div>
      </section>
      <p class="muted" role="status">{rows.length ? summary(totals(rows), u) : 'Nada con esos filtros.'}</p>
      {months.map((m) => <DeliveryList key={m} title={monthName(m)} rows={rows.filter((d) => d.date.startsWith(m))} units={u} open={open} />)}
    </>
  )
}
