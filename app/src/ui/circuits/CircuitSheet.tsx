import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { fillCircuitData, putCircuitPhoto } from '../../circuits/autoFill'
import type { PhotoCandidate } from '../../circuits/photoSearch'
import { deleteCircuit, listActivities, listCircuits, listVehicles, setCircuitImage } from '../../db/repo'
import { circuitReport, type LapSummary } from '../../domain/circuitStats'
import { fmtLapTime } from '../../domain/lapTime'
import { fmtGap } from '../../domain/leaderboard'
import { countryCodeFromName } from '../../domain/countries'
import { CIRCUIT_KIND_LABEL, TYPE_LABEL, type Activity, type Circuit, type VehicleType } from '../../domain/types'
import { fmtDate, fmtDuration, fmtKm, fmtLength } from '../../lib/format'
import { resizePhoto } from '../../lib/image'
import { MONTHS } from '../activities/Activities'
import { TimeBars } from '../activities/charts'
import { MapFinder } from './MapFinder'
import { Flag } from '../shared/Flag'
import { PhotoThumb } from '../shared/PhotoThumb'
import { canUseTrackPhoto, putTrackPhoto } from '../../telemetry/gamePhotos'
import { TrackMap } from './TrackMap'
import { useLive } from '../session/useLive'
import { getMode } from '../shared/mode'

const lap = (ms?: number) => (ms === undefined ? '—' : fmtLapTime(ms))

type Row = { activityId: string; lap: number }
/** Los sectores de esa vuelta (el juego los da por vuelta), si los hay. */
const sectorsOfRow = (r: Row, acts?: Activity[]): number[] | undefined => {
  const s = acts?.find((a) => a.id === r.activityId)?.sectors?.[r.lap - 1]
  return s?.length ? s : undefined
}
/** Una columna por sector: tantas como tenga la vuelta con más. */
const sectorCols = (rows: Row[], acts?: Activity[]): number[] => Array.from({ length: Math.max(0, ...rows.map((r) => sectorsOfRow(r, acts)?.length ?? 0)) }, (_, k) => k)

/** El mejor tiempo de cada sector; vacío si ninguna vuelta los tiene o no todas traen los mismos. */
function bestSectorsOf(rows: Row[], acts?: Activity[]): number[] {
  const all = rows.map((r) => sectorsOfRow(r, acts)).filter((s): s is number[] => !!s)
  const n = all[0]?.length ?? 0
  if (n === 0 || !all.every((s) => s.length === n)) return []
  return Array.from({ length: n }, (_, k) => Math.min(...all.map((s) => s[k])))
}

function Summary({ type, s, bests }: { type: VehicleType; s: LapSummary; bests: number[] }) {
  const stats: Array<[string, string]> = [
    ['Récord', lap(s.best)],
    ['Media', lap(s.average)],
    ['Vueltas', String(s.laps)],
    // los mejores sectores de todas las vueltas del circuito y la vuelta óptima que suman
    ...bests.map((ms, k): [string, string] => [`Mejor S${k + 1}`, lap(ms)]),
    ...(bests.length ? ([['Vuelta óptima', lap(bests.reduce((a, b) => a + b, 0))]] as Array<[string, string]>) : []),
  ]
  return (
    <section class="panel" aria-label={`Tiempos ${TYPE_LABEL[type]}`}>
      <h2><span class={`tag ${type}`}>{TYPE_LABEL[type]}</span></h2>
      <dl class="stat-grid">
        {stats.map(([label, value]) => (
          <div class="stat">
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

interface Props {
  circuit: Circuit
  onBack: () => void
  onEdit: () => void
  onLog: () => void
}

export function CircuitSheet({ circuit, onBack, onEdit, onLog }: Props) {
  const allActivities = useLive(listActivities)
  const vehicles = useLive(listVehicles)
  // solo lo del modo elegido en el menú
  const mode = getMode()
  const TYPES: VehicleType[] = [mode]
  const activities = useMemo(() => {
    const mine = new Set(vehicles?.filter((v) => v.type === mode).map((v) => v.id))
    return vehicles && allActivities?.filter((a) => mine.has(a.vehicleId))
  }, [mode, vehicles, allActivities])
  const circuits = useLive(listCircuits)
  const report = useMemo(
    () => (activities && vehicles ? circuitReport(circuit.id, activities, vehicles) : undefined),
    [circuit.id, activities, vehicles],
  )
  const chart = useMemo(
    () =>
      report &&
      Object.fromEntries(
        TYPES.map((t) => [t, report.progress[t].map((p) => ({ label: fmtDate(p.date), ms: p.bestMs }))]),
      ) as Record<VehicleType, Array<{ label: string; ms: number }>>,
    [report],
  )

  const [finding, setFinding] = useState(false)
  const [imageBusy, setImageBusy] = useState(false)
  const [imageError, setImageError] = useState('')
  // la foto elegida se enseña antes de guardarla: no se guarda hasta pulsar «Guardar»
  const [pending, setPending] = useState<{ file: File; url: string }>()
  useEffect(() => () => { if (pending) URL.revokeObjectURL(pending.url) }, [pending])
  const traceBefore = useRef('')
  // la IA: qué está haciendo, qué ha dicho, y las fotos ya encontradas para poder pedir «otra»
  const [aiBusy, setAiBusy] = useState<'photo' | 'data'>()
  const [aiNote, setAiNote] = useState<{ ok: boolean; text: string }>()
  const found = useRef<{ id: string; list: PhotoCandidate[]; next: number } | undefined>(undefined)

  if (!activities || !vehicles || !report || !chart) return null
  // «Buscar mapa» ocupa la pantalla: un circuito con mapa no hace ninguna petición al abrir la ficha.
  if (finding) {
    return (
      <MapFinder
        circuit={circuit}
        onDone={async () => {
          // si se ha generado un mapa nuevo, sustituye a la foto subida antes
          const now = (await listCircuits()).find((c) => c.id === circuit.id)
          if (now?.imageId && JSON.stringify(now.trace) !== traceBefore.current) await setCircuitImage(circuit.id, null)
          setFinding(false)
        }}
      />
    )
  }

  const sessions = activities.filter((a) => a.circuitId === circuit.id).sort((a, b) => b.date.localeCompare(a.date))
  const used = sessions.length
  const name = (id: string) => {
    const v = vehicles.find((x) => x.id === id)
    return v ? `${v.make} ${v.model}` : 'Desconocido'
  }

  async function remove() {
    const msg =
      `¿Borrar «${circuit.name}»? ${used} actividades quedarán sin circuito; se conservan sus tiempos. No se puede deshacer.`
    if (confirm(msg)) {
      await deleteCircuit(circuit.id)
      onBack()
    }
  }

  // la imagen subida a mano se lee del circuito guardado, no del que llegó al abrir la ficha, para verla en cuanto se sube
  const live = circuits?.find((c) => c.id === circuit.id) ?? circuit
  const imageId = live.imageId
  const flagCode = live.countryCode ?? countryCodeFromName(live.country)

  /** Busca fotos del circuito en internet y le pone la primera que se pueda descargar; pulsando otra vez, la siguiente. */
  async function aiPhoto() {
    setAiBusy('photo')
    setAiNote(undefined)
    try {
      const prev = found.current?.id === live.id && found.current.next < found.current.list.length ? found.current : undefined
      const res = await putCircuitPhoto(live, prev?.next ?? 0, prev?.list)
      if (res) {
        found.current = { id: live.id, list: res.list, next: res.index + 1 }
        setPending(undefined)
        setAiNote({ ok: true, text: `${res.list[res.index].source === 'game' ? 'Imagen oficial del tramo, sacada de los archivos del juego.' : 'Foto de internet puesta.'} (${res.index + 1} de ${res.list.length}). Pulsa otra vez para probar con otra.` })
      } else {
        setAiNote({ ok: false, text: `No encontré fotos de «${live.name}» que se pudieran descargar. Puedes subir una tú.` })
      }
    } catch (err) {
      setAiNote({ ok: false, text: err instanceof Error ? err.message : 'No se pudieron buscar las fotos.' })
    } finally {
      setAiBusy(undefined)
    }
  }

  /** Rellena el país (con su bandera), la longitud y una descripción; nunca pisa lo que ya tienes. */
  async function aiData() {
    setAiBusy('data')
    setAiNote(undefined)
    try {
      const res = await fillCircuitData(live)
      if (res.fields.length) setAiNote({ ok: true, text: `Rellenado: ${res.fields.join(', ')}.` })
      else if (res.reason === 'no-key') setAiNote({ ok: false, text: 'Para que la IA complete los datos hace falta tu clave de Groq (Ajustes → Ayuda de IA).' })
      else setAiNote({ ok: false, text: 'La IA no encontró datos nuevos de este circuito.' })
    } catch (err) {
      setAiNote({ ok: false, text: err instanceof Error ? err.message : 'No se pudieron generar los datos.' })
    } finally {
      setAiBusy(undefined)
    }
  }

  async function gamePhoto() {
    setPending(undefined)
    const ok = await putTrackPhoto(live.id, true).catch(() => false)
    setAiNote(ok ? { ok, text: 'Imagen puesta desde los archivos del juego.' } : { ok, text: `El juego no trae imagen para «${live.name}». Puedes subir una tú.` })
  }

  function pickImage(e: Event) {
    const input = e.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    setImageError('')
    setPending({ file, url: URL.createObjectURL(file) })
  }

  async function savePending() {
    if (!pending) return
    setImageBusy(true)
    setImageError('')
    try {
      await setCircuitImage(circuit.id, await resizePhoto(pending.file, 1600))
      setPending(undefined)
    } catch (err) {
      setImageError(err instanceof Error ? err.message : 'No se pudo guardar la imagen.')
    } finally {
      setImageBusy(false)
    }
  }

  const noTimes = report.rows.length === 0
  return (
    <section>
      <button type="button" class="back-btn" onClick={onBack}>← Volver a Localizaciones</button>
      <header class="bar">
        <h1>{circuit.name}</h1>
      </header>

      <p class="tags">
        <span class="tag">{CIRCUIT_KIND_LABEL[live.kind]}</span>
        {flagCode && <Flag code={flagCode} />}
        {live.country && <span class="tag">{live.country}</span>}
        {live.sim && <span class="tag">{live.sim}</span>}
      </p>
      <p class="readout"><span>{fmtLength(live.lengthKm)}</span><span>{used} actividades</span></p>
      {live.notes && <p class="muted">{live.notes}</p>}

      <header class="bar">
        <h2 class="section-title">Sesiones en este circuito</h2>
        <button class="primary" onClick={onLog}>Registrar sesión</button>
      </header>
      {used === 0 ? (
        <p class="empty-state">Aún no has rodado aquí.</p>
      ) : (
        <ul class="arows">
          {sessions.map((a, i) => {
            const [y, m, d] = a.date.split('-')
            return (
              <li class="arow" key={a.id} style={{ '--i': i } as Record<string, number>}>
                <time class="arow-date" dateTime={a.date}><b>{d}</b><span>{MONTHS[Number(m) - 1]}</span><small>{y}</small></time>
                <div class="arow-main">
                  <h3>{name(a.vehicleId)}</h3>
                  {a.notes && <p class="muted">{a.notes}</p>}
                </div>
                <dl class="arow-stats">
                  {a.lapTimes?.length ? <div><dt>Mejor vuelta</dt><dd>{fmtLapTime(Math.min(...a.lapTimes))}</dd></div> : null}
                  <div><dt>Distancia</dt><dd>{a.distanceKm === undefined ? '—' : fmtKm(a.distanceKm)}</dd></div>
                  <div><dt>Tiempo</dt><dd>{fmtDuration(a.durationMin)}</dd></div>
                  <div><dt>Vueltas</dt><dd>{a.laps ?? '—'}</dd></div>
                </dl>
              </li>
            )
          })}
        </ul>
      )}

      {pending ? (
        <img class="thumb circuit-img" src={pending.url} alt={`Vista previa de ${circuit.name}`} />
      ) : (
        imageId && <PhotoThumb photoId={imageId} alt={`Imagen de ${circuit.name}`} cls="circuit-img" />
      )}
      {/* con foto, el mapa grabado sigue debajo */}
      {((!pending && !imageId) || live.trace) && <TrackMap trace={live.trace} name={circuit.name} />}
      <div class="actions map-actions">
        <button onClick={() => { traceBefore.current = JSON.stringify(circuit.trace); setFinding(true) }}>Generar</button>
        <label class="file-btn">
          Subir foto
          <input type="file" accept="image/*" aria-label="Subir una foto del circuito" onChange={pickImage} disabled={imageBusy} />
        </label>
        {canUseTrackPhoto(live) && <button onClick={gamePhoto} disabled={imageBusy}>Foto del juego</button>}
        <button onClick={aiPhoto} disabled={!!aiBusy || imageBusy}>{aiBusy === 'photo' ? 'Buscando…' : found.current?.id === live.id ? 'Otra foto con IA' : 'Fotos con IA'}</button>
        <button onClick={aiData} disabled={!!aiBusy}>{aiBusy === 'data' ? 'Generando…' : 'Datos con IA'}</button>
        {pending && <button class="primary" onClick={savePending} disabled={imageBusy}>{imageBusy ? 'Guardando…' : 'Guardar'}</button>}
      </div>
      {imageError && <p class="notice bad" role="alert">{imageError}</p>}
      {aiNote && <p class={aiNote.ok ? 'notice ok' : 'notice bad'} role={aiNote.ok ? 'status' : 'alert'}>{aiNote.text}</p>}

      {noTimes ? (
        <p class="empty-state">Aún no hay tiempos.</p>
      ) : (
        <>
          <Summary type={mode} s={report[mode]} bests={bestSectorsOf(report.rows.filter((r) => r.type === mode), activities)} />

          {TYPES.map((type) => {
            const rows = report.rows.filter((r) => r.type === type)
            if (rows.length === 0) return null
            return (
              <div key={type}>
                <h2 class="section-title">Vueltas · {TYPE_LABEL[type]}</h2>
                <div class="table-wrap lap-table">
                  <table>
                    <thead>
                      <tr><th>Vuelta</th><th>Fecha</th><th>Vehículo</th><th>Tiempo</th>{sectorCols(rows, activities).map((_, k) => <th key={k}>S{k + 1}</th>)}<th>Dif.</th></tr>
                    </thead>
                    <tbody>
                      {(() => {
                        const bestOfType = Math.min(...rows.map((x) => x.timeMs))
                        const cols = sectorCols(rows, activities)
                        const bests = cols.map((_, k) => Math.min(...rows.map((x) => sectorsOfRow(x, activities)?.[k] ?? Infinity)))
                        return rows.map((r) => (
                          <tr key={`${r.activityId}-${r.lap}`} class={r.best ? 'best' : ''}>
                            <td>{r.lap}</td>
                            <td>{fmtDate(r.date)}</td>
                            <td>{name(r.vehicleId)}</td>
                            <td>{fmtLapTime(r.timeMs)}</td>
                            {cols.map((_, k) => {
                              const s = sectorsOfRow(r, activities)?.[k]
                              return <td key={k} class={s !== undefined && s === bests[k] ? 'best' : ''}>{s === undefined ? '—' : fmtLapTime(s)}</td>
                            })}
                            <td class="gap">{r.timeMs === bestOfType ? '—' : fmtGap(r.timeMs - bestOfType)}</td>
                          </tr>
                        ))
                      })()}
                    </tbody>
                  </table>
                </div>
                {chart[type].length > 0 && (
                  <>
                    <h2 class="section-title">Mejor vuelta por actividad · {TYPE_LABEL[type]}</h2>
                    <TimeBars data={chart[type]} />
                  </>
                )}
              </div>
            )
          })}
        </>
      )}

      <div class="actions">
        <button onClick={onEdit}>Editar</button>
        <button class="danger" onClick={remove}>Borrar</button>
      </div>
    </section>
  )
}
