// Tabla de tiempos: pantalla propia del menú. Eliges categoría, simulador y circuito, y sale la clasificación con los sectores de la mejor vuelta de cada coche.
import { useEffect, useMemo, useState } from 'preact/hooks'
import { deleteLapTime, gamePhotoId, listActivities, listCircuits, listLapTraces, listPhotoIds, listVehicles } from '../../db/repo'
import { thirdsOf } from '../../telemetry/run'
import { fmtLapTime, fmtSector } from '../../domain/lapTime'
import { fmtGap, leaderboards, type Board, type BoardEntry } from '../../domain/leaderboard'
import { lastDriven } from '../../domain/places'
import { pageCount, pageOf } from '../../domain/paginate'
import { countryCodeFromName, countryForMake } from '../../domain/countries'
import { vehicleName } from '../../domain/vehicleName'
import { CIRCUIT_KIND_LABEL, type Activity, type Circuit, type CircuitKind, type LapTrace, type Vehicle } from '../../domain/types'
import { fmtLength } from '../../lib/format'
import { fold } from '../../lib/morph'
import { projectTrace } from '../../lib/trace'
import { Flag } from '../shared/Flag'
import { PhotoThumb } from '../shared/PhotoThumb'
import { SearchBox } from '../shared/SearchBox'
import { BrandLogo, logoFile } from '../garage/BrandLogo'
import { getMode } from '../shared/mode'
import { useLive } from '../session/useLive'

/** Doce coches por tabla; a partir de ahí, una página nueva cada doce. */
const PER_PAGE = 12
const KINDS: CircuitKind[] = ['circuit', 'stage', 'road']

/** Un puesto con todo lo que enseña su fila. */
interface Row extends BoardEntry {
  vehicle?: Vehicle
  name: string
  photoId?: string
  /** número, dentro de su sesión, de la vuelta en la que hizo su mejor tiempo */
  lapNo?: number
  sectors?: number[]
}

/** La foto del coche que trae el juego; si ese juego no la da, la de su ficha y, sin ninguna, el escudo de la marca. */
function Mini({ r }: { r: Row }) {
  return r.vehicle && !r.photoId && logoFile(r.vehicle.make) ? <BrandLogo make={r.vehicle.make} /> : <PhotoThumb photoId={r.photoId} alt={r.name} />
}

/** De qué vuelta salió el mejor tiempo y sus sectores: los del juego o, si no los dio, tres tramos de igual distancia de la traza guardada. */
function bestLapOf(e: BoardEntry, acts: Activity[], traces: LapTrace[]): Pick<Row, 'lapNo' | 'sectors'> {
  let lapNo: number | undefined
  for (const a of acts) {
    const i = a.vehicleId === e.vehicleId ? (a.lapTimes?.indexOf(e.bestMs) ?? -1) : -1
    if (i < 0) continue
    lapNo ??= i + 1
    if (a.sectors?.[i]?.length) return { lapNo, sectors: a.sectors[i] }
  }
  const trace = traces.find((t) => t.vehicleId === e.vehicleId && t.ms === e.bestMs)
  return { lapNo, sectors: trace && thirdsOf(trace.profile, e.bestMs) }
}

function Tabs<T extends string>({ label, items, value, onPick }: { label: string; items: { key: T; label: string }[]; value: T; onPick: (key: T) => void }) {
  return (
    <div class="lb-tabs" role="tablist" aria-label={label}>
      {items.map((t) => (
        <button key={t.key} role="tab" aria-selected={t.key === value} class={t.key === value ? 'on' : ''} onClick={() => onPick(t.key)}>{t.label}</button>
      ))}
    </div>
  )
}

/** Los tres primeros, cada coche subido a su cajón. */
function Podium({ rows }: { rows: Row[] }) {
  return (
    <ol class="gt-podium" aria-label="Podio">
      {[1, 0, 2].flatMap((i) => rows[i] ?? []).map((r) => (
        <li key={r.vehicleId} class={`p${r.pos}`}>
          <span class="pod-photo"><Mini r={r} /></span>
          <strong>{r.name}</strong>
          <span class="pod-time">{fmtLapTime(r.bestMs)}</span>
          <b class="pod-step">{r.pos}</b>
        </li>
      ))}
    </ol>
  )
}

/** De qué circuito son los tiempos y cuál hay que batir. */
function Slate({ circuit, rows }: { circuit: Circuit; rows: Row[] }) {
  const trace = circuit.trace && projectTrace(circuit.trace, 220, 130)
  const flag = circuit.countryCode ?? countryCodeFromName(circuit.country)
  const laps = rows.reduce((n, r) => n + r.laps, 0)
  return (
    <header class={`gt-slate${trace ? ' traced' : ''}`}>
      {trace && <svg viewBox="0 0 220 130" aria-hidden="true"><path class="edge" d={trace.d} /><path class="road" d={trace.d} /><circle cx={trace.start[0]} cy={trace.start[1]} r="4.5" /></svg>}
      <div class="gt-where">
        <h2>{circuit.name}</h2>
        <p>
          {flag && <Flag code={flag} />}
          {[circuit.country, circuit.lengthKm && fmtLength(circuit.lengthKm), `${rows.length} ${rows.length === 1 ? 'coche' : 'coches'}`, `${laps} ${laps === 1 ? 'vuelta' : 'vueltas'}`].filter(Boolean).map((t) => <span key={t}>{t}</span>)}
        </p>
      </div>
      <p class="gt-record"><small>Récord</small><b>{fmtLapTime(rows[0].bestMs)}</b><span>{rows[0].name}</span></p>
    </header>
  )
}

function BoardTable({ rows, all, circuitId }: { rows: Row[]; all: Row[]; circuitId: string }) {
  const nSec = Math.max(0, ...all.map((r) => r.sectors?.length ?? 0))
  const secs = Array.from({ length: nSec }, (_, k) => Math.min(...all.map((r) => r.sectors?.[k] ?? Infinity))) // el mejor de cada sector
  const remove = (r: Row, button: Element) => {
    // con más vueltas, el coche sigue en la tabla con la siguiente: solo se pliega la fila que se va
    if (confirm(`¿Borrar el tiempo ${fmtLapTime(r.bestMs)} de ${r.name}? No se puede deshacer.`)) void fold(r.laps === 1 ? button.closest('li') : null, () => deleteLapTime(circuitId, r.vehicleId, r.bestMs))
  }
  return (
    <div class="gt-board" style={{ '--secs': nSec, '--cols': `3rem minmax(0, 4fr) minmax(3.4rem, .6fr) ${'minmax(5rem, 1fr) '.repeat(nSec)}minmax(6.4rem, 1.2fr) minmax(4.8rem, 1fr) minmax(4rem, .7fr) 2.4rem` } as Record<string, string | number>}>
      <div class="gt-head">
        <span>Pos.</span>
        <span class="car">Coche</span>
        <span class="c n">Vueltas</span>
        {secs.map((_, k) => <span key={k} class="c">S{k + 1}</span>)}
        <span class="c">Mejor vuelta</span>
        <span class="c">Dif. 1.º</span>
        <span class="c n">Vuelta nº</span>
        <span class="c" aria-hidden="true" />
      </div>
      <ol>
        {rows.map((r) => (
          <li key={r.vehicleId} class="gt-row">
            <b class="gt-pos">{r.pos}</b>
            <div class="gt-car">
              <Flag code={r.vehicle?.country ?? countryForMake(r.vehicle?.make)} />
              <strong>{r.name}</strong>
              <span class="gt-photo"><Mini r={r} /></span>
            </div>
            <span class="gt-n" data-name="Vueltas">{r.laps}</span>
            {secs.map((best, k) => {
              const ms = r.sectors?.[k]
              return <span key={k} data-name={`S${k + 1}`} class={ms !== undefined && ms === best ? 'gt-sec best' : 'gt-sec'}>{fmtSector(ms ?? 0)}</span>
            })}
            <strong class={r.pos === 1 ? 'gt-time best' : 'gt-time'}>{fmtLapTime(r.bestMs)}</strong>
            <span class={r.pos === 1 ? 'gt-gap lead' : 'gt-gap'}>{r.pos === 1 ? 'Líder' : fmtGap(r.gapMs)}</span>
            <span class="gt-n" data-name="Vuelta nº">{r.lapNo ?? '—'}</span>
            <button type="button" class="gt-del" aria-label={`Borrar el tiempo ${fmtLapTime(r.bestMs)} de ${r.name}`} title="Borrar este tiempo" onClick={(e) => remove(r, e.currentTarget)}>✕</button>
          </li>
        ))}
      </ol>
      {rows.length === 0 && <p class="muted gt-none">Ningún coche con ese nombre.</p>}
    </div>
  )
}

/** La clasificación de un circuito en un simulador (o la de los coches reales), con su buscador y sus páginas. */
function Standings({ board, circuit, acts, vehicles }: { board: Board; circuit: Circuit; acts: Activity[]; vehicles: Vehicle[] }) {
  const circuitId = circuit.id
  const [page, setPage] = useState(1)
  const [q, setQ] = useState('')
  const [traces, setTraces] = useState<LapTrace[]>([])
  useEffect(() => { void listLapTraces(circuitId).then(setTraces) }, [circuitId])
  const photos = useLive(listPhotoIds)

  const all = useMemo(() => {
    const here = acts.filter((a) => a.circuitId === circuitId)
    const byId = new Map(vehicles.map((v) => [v.id, v]))
    return board.entries.map((e): Row => {
      const vehicle = byId.get(e.vehicleId)
      const photoId = photos?.has(gamePhotoId(e.vehicleId)) ? gamePhotoId(e.vehicleId) : vehicle?.photoId
      return { ...e, vehicle, name: vehicleName(vehicle), photoId, ...bestLapOf(e, here, traces) }
    })
  }, [board, circuitId, acts, vehicles, traces, photos])

  const query = q.trim().toLowerCase()
  const found = query ? all.filter((r) => r.name.toLowerCase().includes(query)) : all
  const pages = pageCount(found.length, PER_PAGE)
  const now = Math.min(page, pages)
  return (
    <>
      <Slate circuit={circuit} rows={all} />
      {all.length > 1 && <Podium rows={all} />}
      {all.length > 3 && <SearchBox value={q} onInput={(v) => { setQ(v); setPage(1) }} label="Buscar coche" placeholder="Buscar coche…" />}
      <BoardTable rows={pageOf(found, now, PER_PAGE)} all={all} circuitId={circuitId} />
      {pages > 1 && (
        <nav class="lb-pager" aria-label="Páginas de la clasificación">
          <button onClick={() => setPage(now - 1)} disabled={now <= 1}>‹ Anterior</button>
          <span>Página {now} de {pages}</span>
          <button onClick={() => setPage(now + 1)} disabled={now >= pages}>Siguiente ›</button>
        </nav>
      )}
    </>
  )
}

export function Challenge() {
  const circuits = useLive(listCircuits)
  const vehicles = useLive(listVehicles)
  const allActs = useLive(listActivities)
  const mode = getMode()
  // #/tiempos/<circuito>: se llega desde la ficha de una localización
  const [pick, setPick] = useState<string | undefined>(() => location.hash.split('/')[2])
  const [kind, setKind] = useState<CircuitKind>()
  const [tab, setTab] = useState<string>()
  const [sim, setSim] = useState('') // '' = todos los simuladores

  // las sesiones con tiempos de este modo, con su simulador: el suyo o, si no lo dice, el del circuito (igual que en la clasificación)
  const timed = useMemo(() => {
    if (!circuits || !vehicles || !allActs) return undefined
    const mine = new Set(vehicles.filter((v) => v.type === mode).map((v) => v.id))
    const simOfCircuit = new Map(circuits.map((c) => [c.id, c.sim?.trim()]))
    return allActs
      .filter((a) => a.lapTimes?.length && a.circuitId && mine.has(a.vehicleId))
      .map((a) => ({ act: a, sim: a.simulator?.trim() || simOfCircuit.get(a.circuitId!) || 'Sin simulador' }))
  }, [mode, circuits, vehicles, allActs])
  const acts = useMemo(() => timed?.map((t) => t.act), [timed])
  const sims = useMemo(() => [...new Set(timed?.map((t) => t.sim))].sort((a, b) => a.localeCompare(b, 'es')), [timed])
  const simNow = sims.includes(sim) ? sim : ''
  const withTimes = useMemo(() => {
    const ids = new Set(timed?.filter((t) => !simNow || t.sim === simNow).map((t) => t.act.circuitId))
    return (circuits ?? []).filter((c) => ids.has(c.id)).sort((a, b) => a.name.localeCompare(b.name, 'es'))
  }, [circuits, timed, simNow])
  // de entrada, el último en el que has rodado
  const recent = useMemo(() => lastDriven(acts ?? []), [acts])
  const latest = (from: Circuit[]) => { const id = recent.find((r) => from.some((c) => c.id === r)); return from.find((c) => c.id === id) }
  const kinds = KINDS.filter((k) => withTimes.some((c) => c.kind === k))
  const wanted = kind ?? withTimes.find((c) => c.id === pick)?.kind ?? latest(withTimes)?.kind ?? 'circuit'
  const kindNow = kinds.includes(wanted) ? wanted : kinds[0]
  const list = withTimes.filter((c) => c.kind === kindNow)
  const circuit = list.find((c) => c.id === pick) ?? latest(list)
  const boards = useMemo(() => (circuit && acts && vehicles ? leaderboards(circuit, acts, vehicles, Infinity) : []), [circuit, acts, vehicles])

  if (!circuits || !vehicles || !acts) return <section><h1>Tabla de tiempos</h1><p class="muted">Cargando…</p></section>
  if (!circuit) return <section><h1>Tabla de tiempos</h1><p class="empty-state">Aún no hay tiempos: da unas vueltas y aparecerán aquí.<a class="cta" href="#/ajustes/juego">Configurar mi juego</a></p></section>

  const shown = simNow ? boards.filter((b) => b.label === simNow) : boards
  const cur = shown.find((b) => b.key === tab) ?? shown[0]
  return (
    <section class="challenge">
      <header class="bar">
        <h1>Tabla de tiempos</h1>
        {kinds.length > 1 && <Tabs label="Categoría" items={kinds.map((k) => ({ key: k, label: CIRCUIT_KIND_LABEL[k] }))} value={kindNow} onPick={(k) => { setKind(k); setPick(undefined); setTab(undefined) }} />}
      </header>
      <div class="filters">
        <label>Circuito
          <select value={circuit.id} onChange={(e) => { setPick(e.currentTarget.value); setTab(undefined) }}>
            {list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        {sims.length > 1 && (
          <label>Simulador
            <select value={simNow} onChange={(e) => { setSim(e.currentTarget.value); setPick(undefined); setTab(undefined) }}>
              <option value="">Todos</option>
              {sims.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </label>
        )}
      </div>
      {cur && (
        <section class="lb" aria-label="Clasificación de tiempos">
          {shown.length > 1 && <Tabs label="Simulador" items={shown} value={cur.key} onPick={setTab} />}
          {/* tabla nueva en cada circuito y simulador: el buscador y la página empiezan de cero */}
          <Standings key={`${circuit.id} ${cur.key}`} board={cur} circuit={circuit} acts={acts} vehicles={vehicles} />
        </section>
      )}
    </section>
  )
}
