// Tabla de tiempos: pantalla propia del menú. Eliges categoría y circuito; ves su foto y mapa y debajo la clasificación, con los sectores de la mejor vuelta de cada coche.
import { useEffect, useMemo, useState } from 'preact/hooks'
import { deleteLapTime, listActivities, listCircuits, listLapTraces, listVehicles } from '../../db/repo'
import { thirdsOf } from '../../telemetry/run'
import { fmtLapTime } from '../../domain/lapTime'
import { fmtGap, leaderboards } from '../../domain/leaderboard'
import { pageCount, pageOf } from '../../domain/paginate'
import { countryForMake } from '../../domain/countries'
import { CIRCUIT_KIND_LABEL, type Activity, type Circuit, type CircuitKind, type LapTrace, type Vehicle } from '../../domain/types'
import { Flag } from '../shared/Flag'
import { PhotoThumb } from '../shared/PhotoThumb'
import { BrandLogo, logoFile } from '../garage/BrandLogo'
import { getMode } from '../shared/mode'
import { useLive } from '../session/useLive'

/** Doce coches por tabla; a partir de ahí, una página nueva cada doce. */
const PER_PAGE = 12
const KINDS: CircuitKind[] = ['circuit', 'stage', 'road']

/** Sectores de la mejor vuelta de ese coche en ese circuito (los de la vuelta que hizo ese tiempo), si el juego los dio. */
/** La foto del coche; sin ella, el escudo de la marca: la miniatura no falta en ningún sitio. */
function Mini({ v, alt }: { v?: Vehicle; alt: string }) {
  return !v?.photoId && logoFile(v?.make ?? '') ? <BrandLogo make={v!.make} /> : <PhotoThumb photoId={v?.photoId} alt={alt} />
}

/** Número de la vuelta (dentro de su sesión) en la que ese coche hizo su mejor tiempo. */
function bestLapNo(acts: Activity[], circuitId: string, vehicleId: string, bestMs: number): number | undefined {
  for (const a of acts) {
    if (a.circuitId !== circuitId || a.vehicleId !== vehicleId) continue
    const i = a.lapTimes?.indexOf(bestMs) ?? -1
    if (i >= 0) return i + 1
  }
  return undefined
}

function bestLapSectors(acts: Activity[], circuitId: string, vehicleId: string, bestMs: number, traces: LapTrace[] = []): number[] | undefined {
  for (const a of acts) {
    if (a.circuitId !== circuitId || a.vehicleId !== vehicleId) continue
    const i = a.lapTimes?.indexOf(bestMs) ?? -1
    const s = i >= 0 ? a.sectors?.[i] : undefined
    if (s?.length) return s
  }
  // sin sectores del juego: tres tramos de igual distancia con la traza guardada de esa vuelta
  const tr = traces.find((t) => t.vehicleId === vehicleId && t.ms === bestMs)
  return tr ? thirdsOf(tr.profile, bestMs) : undefined
}

export function Challenge() {
  const circuits = useLive(listCircuits)
  const vehicles = useLive(listVehicles)
  const allActs = useLive(listActivities)
  const mode = getMode()
  const [kind, setKind] = useState<CircuitKind>('circuit')
  const [pick, setPick] = useState<string>()
  const [tab, setTab] = useState<string>()
  const [sim, setSim] = useState('') // '' = todos los simuladores
  const [page, setPage] = useState(1)
  const [q, setQ] = useState('')
  const [traces, setTraces] = useState<LapTrace[]>([])

  const acts = useMemo(() => {
    const mine = new Set(vehicles?.filter((v) => v.type === mode).map((v) => v.id))
    return vehicles && allActs ? allActs.filter((a) => mine.has(a.vehicleId)) : undefined
  }, [mode, vehicles, allActs])
  // simulador de una sesión: el suyo o, si no lo dice, el del circuito (igual que en la clasificación)
  const simOf = (a: Activity) => a.simulator?.trim() || circuits?.find((c) => c.id === a.circuitId)?.sim?.trim() || 'Sin simulador'
  const sims = useMemo(() => [...new Set((acts ?? []).filter((a) => a.lapTimes?.length).map(simOf))].sort((a, b) => a.localeCompare(b, 'es')), [acts, circuits])
  const simNow = sims.includes(sim) ? sim : ''
  // solo circuitos con tiempos de este modo (y de este simulador, si se ha elegido uno)
  const withTimes = useMemo(() => {
    const ids = new Set(acts?.filter((a) => a.lapTimes?.length && (!simNow || simOf(a) === simNow)).map((a) => a.circuitId))
    return (circuits ?? []).filter((c) => ids.has(c.id)).sort((a, b) => a.name.localeCompare(b.name, 'es'))
  }, [circuits, acts, simNow])
  const kinds = KINDS.filter((k) => withTimes.some((c) => c.kind === k))
  const kindNow = kinds.includes(kind) ? kind : kinds[0]
  const list = withTimes.filter((c) => c.kind === kindNow)
  const circuit: Circuit | undefined = list.find((c) => c.id === pick) ?? list[0]
  const boards = useMemo(() => (circuit && acts && vehicles ? leaderboards(circuit, acts, vehicles, Infinity) : []), [circuit, acts, vehicles])
  useEffect(() => { if (circuit) void listLapTraces(circuit.id).then(setTraces) }, [circuit?.id])
  const shownBoards = simNow ? boards.filter((b) => b.label === simNow) : boards
  const cur = shownBoards.find((b) => b.key === tab) ?? shownBoards[0]
  const name = (id: string) => {
    const v = vehicles?.find((x) => x.id === id)
    return v ? `${v.make} ${v.model}` : 'Vehículo'
  }

  if (!circuits || !vehicles || !acts) return <section><h1>Tabla de tiempos</h1><p class="muted">Cargando…</p></section>
  if (withTimes.length === 0) return <section><h1>Tabla de tiempos</h1><p class="empty-state">Aún no hay tiempos: da unas vueltas y aparecerán aquí.<a class="cta" href="#/ajustes/juego">Configurar mi juego</a></p></section>

  const nSec = Math.max(0, ...(cur?.entries ?? []).map((e) => bestLapSectors(acts, circuit!.id, e.vehicleId, e.bestMs, traces)?.length ?? 0))
  const found = (cur?.entries ?? []).filter((e) => !q.trim() || name(e.vehicleId).toLowerCase().includes(q.trim().toLowerCase()))
  const pages = cur ? pageCount(found.length, PER_PAGE) : 1
  const pg = Math.min(page, pages)

  return (
    <section class="challenge">
      <header class="bar"><h1>Tabla de tiempos</h1></header>
      <div class="lb-tabs" role="tablist" aria-label="Categoría">
        {kinds.map((k) => (
          <button key={k} role="tab" aria-selected={k === kindNow} class={k === kindNow ? 'on' : ''} onClick={() => { setKind(k); setPick(undefined); setTab(undefined); setPage(1) }}>
            {CIRCUIT_KIND_LABEL[k]}
          </button>
        ))}
      </div>
      {sims.length > 1 && (
        <label class="challenge-pick">Simulador
          <select value={simNow} onChange={(e) => { setSim(e.currentTarget.value); setPick(undefined); setTab(undefined); setPage(1) }}>
            <option value="">Todos</option>
            {sims.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </label>
      )}
      <label class="challenge-pick">Circuito
        <select value={circuit?.id} onChange={(e) => { setPick(e.currentTarget.value); setTab(undefined); setPage(1) }}>
          {list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>

      {circuit && (
        <>
          {cur && (
            <section class="lb" aria-label="Clasificación de tiempos">
              <div class="lb-tabs" role="tablist" aria-label="Simulador">
                {shownBoards.map((x) => (
                  <button key={x.key} role="tab" aria-selected={x.key === cur.key} class={x.key === cur.key ? 'on' : ''} onClick={() => { setTab(x.key); setPage(1) }}>{x.label}</button>
                ))}
              </div>
              <div class="gt-stats">
                <p><small>Récord</small><b>{fmtLapTime(cur.entries[0].bestMs)}</b><span>{name(cur.entries[0].vehicleId)}</span></p>
                <p><small>Coches</small><b>{cur.entries.length}</b></p>
                <p><small>Vueltas</small><b>{cur.entries.reduce((n, e) => n + e.laps, 0)}</b></p>
                {cur.entries.length > 1 && <p><small>Diferencia 1.º–{cur.entries.length}.º</small><b>{fmtGap(cur.entries[cur.entries.length - 1].gapMs)}</b></p>}
              </div>
              {cur.entries.length >= 2 && (
                <ol class="gt-podium" aria-label="Podio">
                  {[1, 0, 2].filter((i) => cur.entries[i]).map((i) => {
                    const e = cur.entries[i]
                    const v = vehicles.find((x) => x.id === e.vehicleId)
                    return (
                      <li key={e.vehicleId} class={`pod p${e.pos}`}>
                        <span class="pod-photo"><Mini v={v} alt={name(e.vehicleId)} /></span>
                        <b class="pod-pos">{e.pos}</b>
                        <strong>{name(e.vehicleId)}</strong>
                        <span class="pod-time">{fmtLapTime(e.bestMs)}</span>
                        <small>{e.pos === 1 ? 'Líder' : fmtGap(e.gapMs)}</small>
                      </li>
                    )
                  })}
                </ol>
              )}
              <input class="gt-search" type="search" placeholder="Buscar coche" aria-label="Buscar coche" value={q} onInput={(e) => { setQ(e.currentTarget.value); setPage(1) }} />
              <div class="gt-board" style={{ '--cols': `2.8rem minmax(0, 4fr) minmax(3rem, .6fr) ${'minmax(5rem, 1fr) '.repeat(nSec)}minmax(5.8rem, 1.1fr) minmax(4.8rem, 1fr) minmax(3rem, .7fr) 2.2rem` } as Record<string, string>}>
                <div class="gt-head">
                  <span>Pos.</span>
                  <span class="car">Coche</span>
                  <span class="c">Vueltas</span>
                  {Array.from({ length: nSec }, (_, k) => <span key={k} class="c">S{k + 1}</span>)}
                  <span class="c">Mejor vuelta</span>
                  <span class="c">Dif. 1.º</span>
                  <span class="c">Vuelta nº</span>
                  <span class="c" aria-hidden="true" />
                </div>
                <ol>
                  {(() => {
                    const rows = found.map((e) => ({ e, sec: bestLapSectors(acts, circuit.id, e.vehicleId, e.bestMs, traces) }))
                    const bests = Array.from({ length: nSec }, (_, k) => Math.min(...cur.entries.map((x) => bestLapSectors(acts, circuit.id, x.vehicleId, x.bestMs, traces)?.[k] ?? Infinity)))
                    return pageOf(rows, pg, PER_PAGE).map(({ e, sec }) => {
                      const v = vehicles.find((x) => x.id === e.vehicleId)
                      return (
                        <li key={e.vehicleId} class={`gt-row${e.pos <= 3 ? ` top p${e.pos}` : ''}${e.pos === 1 ? ' first' : ''}`}>
                          <b class="gt-pos">{e.pos}</b>
                          <div class="gt-car">
                            <Flag code={v?.country ?? countryForMake(v?.make)} />
                            <strong>{name(e.vehicleId)}</strong>
                            <span class="gt-photo"><Mini v={v} alt={name(e.vehicleId)} /></span>
                          </div>
                          <span class="gt-n">{e.laps}</span>
                          {Array.from({ length: nSec }, (_, k) => (
                            <span key={k} class={sec?.[k] !== undefined && sec[k] === bests[k] ? 'gt-sec best' : 'gt-sec'}>{sec?.[k] === undefined ? '—' : fmtLapTime(sec[k])}</span>
                          ))}
                          <strong class={e.pos === 1 ? 'gt-time best' : 'gt-time'}>{fmtLapTime(e.bestMs)}<i aria-hidden="true" style={{ width: `${Math.max(8, Math.round((cur.entries[0].bestMs / e.bestMs) * 100))}%` }} /></strong>
                          <span class={e.pos === 1 ? 'gt-gap lead' : e.gapMs < 500 ? 'gt-gap near' : 'gt-gap'}>{e.pos === 1 ? 'Líder' : fmtGap(e.gapMs)}</span>
                          <span class="gt-n">{bestLapNo(acts, circuit.id, e.vehicleId, e.bestMs) ?? '—'}</span>
                          <button type="button" class="gt-del" aria-label={`Borrar el tiempo ${fmtLapTime(e.bestMs)} de ${name(e.vehicleId)}`} title="Borrar este tiempo" onClick={() => { if (confirm(`¿Borrar el tiempo ${fmtLapTime(e.bestMs)} de ${name(e.vehicleId)}? No se puede deshacer.`)) void deleteLapTime(circuit.id, e.vehicleId, e.bestMs) }}>✕</button>
                        </li>
                      )
                    })
                  })()}
                </ol>
                {found.length === 0 && <p class="muted gt-none">Ningún coche con ese nombre.</p>}
              </div>
              {pages > 1 && (
                <nav class="lb-pager" aria-label="Páginas de la clasificación">
                  <button onClick={() => setPage(pg - 1)} disabled={pg <= 1}>‹ Anterior</button>
                  <span>Página {pg} de {pages}</span>
                  <button onClick={() => setPage(pg + 1)} disabled={pg >= pages}>Siguiente ›</button>
                </nav>
              )}
            </section>
          )}
        </>
      )}
    </section>
  )
}
