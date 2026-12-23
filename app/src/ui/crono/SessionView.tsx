import { useMemo, useState } from 'preact/hooks'
import { deleteActivity, saveActivity, saveLapTrace } from '../../db/repo'
import { toLatLon, toVbo } from '../../domain/gpsLap'
import { fmtLapTime } from '../../domain/lapTime'
import { sessionRows, sessionStats } from '../../domain/session'
import type { Activity, Circuit, LapTrace, Vehicle } from '../../domain/types'
import { vehicleNamer } from '../../domain/vehicleName'
import { shareOrDownload } from '../../lib/download'
import { fmtDate, fmtSec } from '../../lib/format'
import type { LatLon } from '../../lib/geo'
import { fmtDelta, shareCard } from './draw'
import { LapReplay } from './LapReplay'
import { TraceAdjust } from './TraceAdjust'
import { VideoStudio } from './VideoStudio'

/** Una tanda guardada: vueltas y sectores, repetición en el mapa, vídeo, tarjeta y exportación. */
export function SessionView({ act, circuits, vehicles, traces, onBack }: { act: Activity; circuits: Circuit[]; vehicles: Vehicle[]; traces: LapTrace[]; onBack: () => void }) {
  const [tool, setTool] = useState<'replay' | 'video' | 'adjust'>('replay')
  const [videoLap, setVideoLap] = useState<string>()
  const [error, setError] = useState('')
  const circuit = circuits.find((c) => c.id === act.circuitId)
  const carName = vehicleNamer(vehicles)(act.vehicleId)
  const rows = useMemo(() => sessionRows(act), [act])
  const stats = useMemo(() => sessionStats(act), [act])
  const gps = traces.filter((t) => t.profile.origin)
  const mine = gps.filter((t) => t.activityId === act.id).sort((a, b) => a.ms - b.ms)
  // para comparar también valen las mejores vueltas de otros días en el mismo circuito
  const comparable = [...mine, ...gps.filter((t) => t.activityId !== act.id && t.circuitId === act.circuitId).sort((a, b) => a.ms - b.ms)]
  const lap = mine.find((t) => t.id === videoLap) ?? mine[0]
  const name = act.name ?? circuit?.name ?? 'Circuito'
  // contra qué se encaja la línea: el mapa del circuito o, si no tiene, tu mejor vuelta de otro día
  const other = comparable.find((t) => t.activityId !== act.id)
  const guide = useMemo<LatLon[] | undefined>(() => (circuit?.trace?.length
    ? circuit.trace
    : other?.profile.x.map((x, i) => toLatLon(other.profile.origin!, x, other.profile.z[i]))), [circuit?.trace, other])
  const [renaming, setRenaming] = useState<string>()

  async function rename(e: Event) {
    e.preventDefault()
    const { updatedAt: _, name: __, ...rest } = act
    const next = renaming?.trim()
    try {
      await saveActivity(next ? { ...rest, name: next } : rest)
      setRenaming(undefined)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar el nombre.')
    }
  }
  async function remove() {
    if (!confirm(`¿Borrar la tanda «${name}» del ${fmtDate(act.date)}? Se borran sus ${rows.length} vueltas y no se puede deshacer.`)) return
    try {
      await deleteActivity(act.id)
      onBack()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo borrar la tanda.')
    }
  }

  async function card() {
    try {
      await shareOrDownload(`mejor-vuelta-${act.date}.png`, await shareCard({ circuit: name, car: carName, date: act.date, lap: mine[0], laps: rows.length, maxKmh: act.maxKmh, sectors: rows.find((r) => r.best)?.sectors ?? [] }))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo crear la tarjeta.')
    }
  }
  const vbo = () => void shareOrDownload(`tanda-${act.date}.vbo`, new Blob([toVbo([...mine].sort((a, b) => a.at - b.at).map((t) => ({ profile: t.profile, startedAt: t.at - t.ms })))], { type: 'text/plain' }))

  return (
    <section class="crono">
      <header class="bar">
        <div>
          <h1>{name}</h1>
          <p class="muted">{fmtDate(act.date)}, {carName}{act.name && circuit ? `, ${circuit.name}` : ''}</p>
        </div>
        <div class="bar-actions"><button type="button" onClick={onBack}>Volver</button></div>
      </header>
      {error && <p class="errors" role="alert">{error}</p>}
      <div class="crono-session">
        <div>
          <dl class="crono-marks">
            <div><dt>Mejor</dt><dd>{stats.bestMs ? fmtLapTime(stats.bestMs) : '—'}</dd></div>
            <div><dt>Óptima</dt><dd>{stats.optimalMs ? fmtLapTime(stats.optimalMs) : '—'}</dd></div>
            <div><dt>Máxima</dt><dd>{act.maxKmh ? `${Math.round(act.maxKmh)} km/h` : '—'}</dd></div>
          </dl>
          <div class="table-wrap lap-table">
            <table>
              <thead><tr><th>Vuelta</th><th>S1</th><th>S2</th><th>S3</th><th>Tiempo</th><th>Dif.</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.lap} class={r.best ? 'best' : ''}>
                    <td>{r.lap}</td>
                    {[0, 1, 2].map((i) => <td class={r.bestSector[i] ? 'sec-best' : 'sec'}>{r.sectors[i] !== undefined ? fmtSec(r.sectors[i]) : '—'}</td>)}
                    <td><b>{fmtLapTime(r.ms)}</b></td>
                    <td class="gap">{r.deltaMs === 0 ? '—' : fmtDelta(r.deltaMs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {renaming === undefined ? (
            <div class="actions">
              <button type="button" onClick={() => setRenaming(act.name ?? '')}>Cambiar nombre</button>
              <button type="button" onClick={() => void remove()}>Borrar tanda</button>
            </div>
          ) : (
            <form class="actions" onSubmit={(e) => void rename(e)}>
              <label class="field">Nombre de la tanda
                <input value={renaming} maxLength={60} placeholder={circuit?.name ?? 'Tanda de la mañana'} autoFocus onInput={(e) => setRenaming(e.currentTarget.value)} />
              </label>
              <button type="submit" class="primary">Guardar</button>
              <button type="button" onClick={() => setRenaming(undefined)}>Cancelar</button>
            </form>
          )}
        </div>
        <div>
          {!lap ? (
            <p class="panel muted">Las trazas de esta tanda no están aquí: se quedan en el móvil con el que rodaste, y de cada coche y circuito solo se guardan las 3 mejores vueltas y la última.</p>
          ) : (
            <>
              <div class="lb-tabs" role="group" aria-label="Qué hacer con la vuelta">
                <button type="button" aria-pressed={tool === 'replay'} onClick={() => setTool('replay')}>Repetición</button>
                <button type="button" aria-pressed={tool === 'video'} onClick={() => setTool('video')}>Vídeo con datos</button>
                {guide && <button type="button" aria-pressed={tool === 'adjust'} onClick={() => setTool('adjust')}>Ajustar línea</button>}
              </div>
              <div class="panel">
                {tool === 'replay' ? <LapReplay laps={comparable} />
                  : tool === 'adjust' && guide ? <TraceAdjust laps={mine} guide={guide} onSave={async (moved) => { for (const t of moved) await saveLapTrace(t) }} />
                  : (
                    <>
                      <label class="field">Vuelta
                        <select value={lap.id} onChange={(e) => setVideoLap(e.currentTarget.value)}>
                          {mine.map((t) => <option value={t.id}>{`Vuelta ${t.lap}, ${fmtLapTime(t.ms)}`}</option>)}
                        </select>
                      </label>
                      <VideoStudio key={lap.id} lap={lap} />
                    </>
                  )}
              </div>
              <div class="actions">
                <a class="button" href="#/telemetria">Analizar vueltas</a>
                <button type="button" onClick={() => void card()}>Compartir tarjeta</button>
                <button type="button" onClick={vbo}>Exportar .vbo</button>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
