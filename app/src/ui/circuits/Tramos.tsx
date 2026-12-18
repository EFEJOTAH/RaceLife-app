// Tramos: marca salida y meta sobre carreteras reales y crea la pista en Assetto Corsa.
import { useEffect, useRef, useState } from 'preact/hooks'
import type { LatLon } from '../../lib/geo'
import { traceLengthKm } from '../../lib/geo'
import { fetchRoads, fetchRoute, searchPlaces } from '../../osm/client'
import type { Place, Way } from '../../osm/types'
import { buildAcrStage } from '../../tramos/acr'
import { buildStage, type StageFile } from '../../tramos/build'
import { aerial, loadHeights, searchBounds, stageImages, stageTextures } from '../../tramos/data'
import { parseGpx, routeThrough, type Note, type Route } from '../../tramos/geo'
import { loadScenery, type Scenery } from '../../tramos/scenery'
import { TramoMap, type View } from './TramoMap'
import '../../tramos.css'

export interface TrackInfo {
  id: string
  name: string
  date: string
  width: number
  unpaved: boolean
  lengthM: number
  climbM: number
  points: LatLon[]
  notes: Note[]
}

declare global {
  interface Window {
    petrolTracks?: {
      install: (id: string, files: StageFile[]) => Promise<string>
      list: () => Promise<TrackInfo[]>
      open: (id: string) => Promise<boolean>
      remove: (id: string) => Promise<boolean>
    }
    petrolAcr?: {
      check: () => Promise<string>
      list: () => Promise<{ id: string; name: string; km: number }[]>
      install: (id: string, name: string, stageJson: string, collision: Uint8Array, objects?: Uint8Array) => Promise<string>
      remove: (id: string) => Promise<void>
      onStep: (fn: (step: string) => void) => () => void
    }
  }
}

const trackId = (name: string) => `rl_${name.normalize('NFD').replace(/[^\x20-\x7e]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'tramo'}`
const km = (m: number) => `${(m / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} km`
/** Electron añade «Error invoking remote method…» delante del mensaje: fuera. */
const reason = (e: unknown) => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : 'Algo ha fallado.')

export function Tramos() {
  const [tab, setTab] = useState<'crear' | 'pistas'>('crear')
  const [draft, setDraft] = useState<TrackInfo>()
  return (
    <section class="tramos">
      <h1>Tramos</h1>
      <div class="actions" role="group" aria-label="Apartados de tramos">
        <button class={tab === 'crear' ? 'primary' : ''} aria-pressed={tab === 'crear'} onClick={() => setTab('crear')}>Crear</button>
        <button class={tab === 'pistas' ? 'primary' : ''} aria-pressed={tab === 'pistas'} onClick={() => setTab('pistas')}>Mis pistas</button>
      </div>
      {!window.petrolTracks && <p class="notice" role="note">Para meter la pista en Assetto Corsa hace falta la app de Windows.</p>}
      {tab === 'crear' ? <Create key={draft?.id} from={draft} /> : <Tracks onRedo={(t) => { setDraft(t); setTab('crear') }} />}
    </section>
  )
}

function Create({ from }: { from?: TrackInfo }) {
  const [view, setView] = useState<View>(from ? { center: from.points[0], zoom: 14 } : { center: [42.5387, -6.5236], zoom: 14 })
  const [waypoints, setWaypoints] = useState<LatLon[]>([])
  /** Recorrido que no sale de los puntos marcados: un GPX o una pista que se rehace. */
  const [fixed, setFixed] = useState<Route | undefined>(from && { points: from.points, unpaved: from.unpaved })
  const [found, setFound] = useState<Route>()
  const [query, setQuery] = useState('')
  const [places, setPlaces] = useState<Place[]>([])
  const [reversed, setReversed] = useState(false)
  const [name, setName] = useState(from?.name ?? '')
  const [width, setWidth] = useState(from?.width ?? 6)
  const [surface, setSurface] = useState<'auto' | 'asfalto' | 'tierra'>('auto')
  const [photo, setPhoto] = useState(true)
  const [real, setReal] = useState(true)
  /** '' = se puede crear también en AC Rally; otro texto = por qué no; undefined = sin app de Windows. */
  const [acrWhy, setAcrWhy] = useState<string>()
  const [rally, setRally] = useState(true)
  useEffect(() => { void window.petrolAcr?.check().then(setAcrWhy, () => setAcrWhy(undefined)) }, [])
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [notes, setNotes] = useState<Note[]>([])
  const roads = useRef<{ box: [number, number, number, number]; ways: Way[] } | null>(null)
  const gpx = useRef<HTMLInputElement>(null)
  /** El servidor principal ha fallado: no se le vuelve a esperar en cada punto. */
  const down = useRef(false)

  useEffect(() => {
    setFound(undefined)
    if (fixed || waypoints.length < 2) return
    let gone = false
    void (async () => {
      try {
        const box = searchBounds(waypoints)
        const have = roads.current
        // se vuelven a pedir las carreteras solo si algún punto se sale de lo ya descargado
        const covered = !!have && waypoints.every(([lat, lon]) => lat > have.box[0] && lat < have.box[2] && lon > have.box[1] && lon < have.box[3])
        if (!covered) {
          if (box[2] - box[0] > 0.3 || box[3] - box[1] > 0.4) throw new Error('Los puntos están demasiado lejos: como mucho unos 30 km.')
          setStatus('Buscando las carreteras… (el servidor público puede tardar un minuto)')
          if (!down.current) {
            try {
              roads.current = { box, ways: await fetchRoads(box, { timeoutMs: 40_000 }) }
            } catch {
              down.current = true
            }
          }
          if (down.current) {
            // si el de reserva también falla, la próxima vez se vuelve a probar el principal
            const points = await fetchRoute(waypoints).catch((e) => { down.current = false; throw e })
            if (gone) return
            setFound({ points, unpaved: false })
            setStatus('El servidor de carreteras principal no contesta: ruta trazada con el de reserva. No dice si es de tierra, elige el firme abajo.')
            return
          }
        }
        if (gone) return
        const route = routeThrough(roads.current!.ways, waypoints)
        setFound(route)
        setStatus(route ? '' : 'No hay carretera que una esos puntos. Acércalos o marca alguno intermedio.')
      } catch (e) {
        if (!gone) setStatus(reason(e))
      }
    })()
    return () => { gone = true }
  }, [waypoints, fixed])

  const route = fixed ?? found
  const points = route ? (reversed ? [...route.points].reverse() : route.points) : []
  const lengthM = points.length > 1 ? traceLengthKm(points) * 1000 : 0
  const unpaved = surface === 'auto' ? !!route?.unpaved : surface === 'tierra'
  const reset = () => {
    setWaypoints([])
    setFixed(undefined)
    setReversed(false)
    setNotes([])
    setStatus('')
  }

  const search = async (e: Event) => {
    e.preventDefault()
    try {
      setStatus('')
      setPlaces(await searchPlaces(query))
    } catch (err) {
      setStatus(reason(err))
    }
  }

  const importGpx = async (file: File | undefined) => {
    if (!file) return
    const pts = parseGpx(await file.text())
    if (pts.length < 2) return setStatus('Ese archivo no tiene un recorrido GPX.')
    reset()
    setFixed({ points: pts, unpaved: false })
    setView({ center: pts[0], zoom: 14 })
  }

  const generate = async () => {
    setBusy(true)
    setNotes([])
    try {
      const title = name.trim() || 'Tramo sin nombre'
      const id = trackId(title)
      setStatus('Descargando el relieve…')
      const heightAt = await loadHeights(points)
      const air = aerial()
      let scenery: Scenery | undefined
      let missing = ''
      if (real) {
        const found = await loadScenery(points, setStatus)
        scenery = found.scenery
        try {
          const seen = await air.trees(points, (n, total) => setStatus(`Buscando árboles en la foto aérea: ${n} de ${total}…`))
          for (const p of seen) scenery.trees.push(p)
        } catch {
          found.warnings.push('sin los árboles de la foto aérea')
        }
        if (found.warnings.length) missing = ` Ojo: ${found.warnings.join('; ')}.`
      }
      setStatus('Montando la pista…')
      const stage = await buildStage({ id, name: title, points, width, unpaved, heightAt, scenery, photo: photo ? air.photo : undefined, textures: await stageTextures(unpaved, !!scenery), progress: (n, total) => setStatus(`Montando el terreno: ${n} de ${total}…`) })
      const info: Omit<TrackInfo, 'id'> = { name: title, date: new Date().toISOString(), width, unpaved, lengthM: stage.lengthM, climbM: stage.climbM, points, notes: stage.notes }
      const files = [...stage.files, ...(await stageImages(stage)), { path: 'racelife.json', data: new TextEncoder().encode(JSON.stringify(info)) }]
      setNotes(stage.notes)
      const size = files.reduce((n, f) => n + f.data.length, 0) / 1e6
      const what = scenery ? ` Junto a la carretera hay datos de ${scenery.buildings.length} edificios y ${scenery.barriers.length} vallas, muros o setos.${missing}` : ''
      if (!window.petrolTracks) return setStatus(`Pista montada (${size.toFixed(0)} MB, ${km(stage.lengthM)}). Para instalarla usa la app de Windows.${what}`)
      setStatus('Copiando a Assetto Corsa…')
      await window.petrolTracks.install(id, files)
      const done = `Lista: «${title}» ya está en Assetto Corsa (${km(stage.lengthM)}, ${size.toFixed(0)} MB).${what}`
      if (!rally || acrWhy !== '') return setStatus(done)
      const stop = window.petrolAcr!.onStep((step) => setStatus(`${done} AC Rally: ${step}`))
      try {
        setStatus(`${done} AC Rally: preparando el tramo…`)
        const acr = await buildAcrStage({ id, name: title, points, width, unpaved, heightAt, scenery })
        await window.petrolAcr!.install(acr.id, title, acr.stageJson, acr.collision, acr.objects)
        setStatus(`${done} También en AC Rally (${km(acr.lengthM)}), en la ubicación «RaceLife».`)
      } catch (e) {
        setStatus(`${done} En AC Rally no: ${reason(e)}`)
      } finally {
        stop()
      }
    } catch (e) {
      setStatus(reason(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <section class="panel" aria-label="Recorrido">
        <h2>1. Marca el tramo</h2>
        <form class="tramo-search" onSubmit={search}>
          <input type="search" aria-label="Buscar un lugar" placeholder="Buscar un pueblo, puerto o carretera" value={query} onInput={(e) => setQuery(e.currentTarget.value)} />
          <button type="submit">Buscar</button>
        </form>
        {places.length > 0 && (
          <div class="actions">
            {places.slice(0, 4).map((p) => (
              <button key={p.id} onClick={() => { setView({ center: [p.lat, p.lon], zoom: 14 }); setPlaces([]) }}>{p.name}</button>
            ))}
          </div>
        )}
        <TramoMap
          view={view}
          onView={setView}
          waypoints={fixed ? [fixed.points[0], fixed.points[fixed.points.length - 1]] : waypoints}
          route={points}
          onPick={(p) => { if (!fixed) setWaypoints([...waypoints, p]) }}
          onRemove={(i) => { if (fixed) reset(); else setWaypoints(waypoints.filter((_, k) => k !== i)) }}
        />
        <p class="muted">Toca la salida y después la meta sobre la carretera. Con más puntos obligas a pasar por donde quieras; tocar un punto lo quita.</p>
        <div class="actions">
          <button disabled={!waypoints.length} onClick={() => setWaypoints(waypoints.slice(0, -1))}>Deshacer punto</button>
          <button disabled={!waypoints.length && !fixed} onClick={reset}>Empezar de cero</button>
          <button disabled={points.length < 2} aria-pressed={reversed} onClick={() => setReversed(!reversed)}>Sentido inverso</button>
          <button onClick={() => gpx.current!.click()}>Importar GPX</button>
          <input ref={gpx} type="file" accept=".gpx" hidden onChange={(e) => { void importGpx(e.currentTarget.files?.[0]); e.currentTarget.value = '' }} />
        </div>
        {lengthM > 0 && (
          <dl class="tramo-stats">
            <div><dt>Longitud</dt><dd>{km(lengthM)}</dd></div>
            <div><dt>Firme</dt><dd>{unpaved ? 'Tierra' : 'Asfalto'}</dd></div>
          </dl>
        )}
      </section>

      <section class="panel" aria-label="Generar">
        <h2>2. Genera la pista</h2>
        <label>
          Nombre
          <input value={name} maxLength={60} placeholder="Subida a mi puerto" onInput={(e) => setName(e.currentTarget.value)} />
        </label>
        <label>
          Firme
          <select value={surface} onChange={(e) => setSurface(e.currentTarget.value as typeof surface)}>
            <option value="auto">El del mapa</option>
            <option value="asfalto">Asfalto</option>
            <option value="tierra">Tierra</option>
          </select>
        </label>
        <label>
          Ancho: {width} m
          <input type="range" min={4} max={10} step={0.5} value={width} onInput={(e) => setWidth(Number(e.currentTarget.value))} />
        </label>
        <label class="tramo-check">
          <input type="checkbox" checked={photo} onChange={(e) => setPhoto(e.currentTarget.checked)} />
          Suelo con foto aérea (solo España)
        </label>
        <label class="tramo-check">
          <input type="checkbox" checked={real} onChange={(e) => setReal(e.currentTarget.checked)} />
          Casas, vallas y árboles de verdad (tarda más)
        </label>
        {acrWhy !== undefined && (
          <label class="tramo-check">
            <input type="checkbox" checked={rally && !acrWhy} disabled={!!acrWhy} onChange={(e) => setRally(e.currentTarget.checked)} />
            También en Assetto Corsa Rally{acrWhy ? `: ${acrWhy}` : ''}
          </label>
        )}
        {acrWhy === '' && rally && <p class="muted">En AC Rally la meta queda 150 m antes del final (para frenar), sin foto aérea. Cierra el juego antes de generar.</p>}
        <div class="actions">
          <button class="primary" disabled={busy || lengthM < 200} onClick={() => void generate()}>{busy ? 'Generando…' : 'Generar e instalar'}</button>
        </div>
        {status && <p class="muted" role="status">{status}</p>}
        {notes.length > 0 && <Notes notes={notes} />}
      </section>
    </>
  )
}

function Notes({ notes }: { notes: Note[] }) {
  return (
    <details>
      <summary>Notas de copiloto ({notes.length})</summary>
      <ol class="tramo-notes">{notes.map((n) => <li key={n.at}>{(n.at / 1000).toFixed(2)} km · {n.text}</li>)}</ol>
    </details>
  )
}

function Tracks({ onRedo }: { onRedo: (t: TrackInfo) => void }) {
  const [list, setList] = useState<TrackInfo[]>()
  const [error, setError] = useState('')
  const load = () => window.petrolTracks?.list().then((l) => setList(l.sort((a, b) => b.date.localeCompare(a.date))), (e) => setError(reason(e)))
  useEffect(() => { void load() }, [])
  if (error) return <p class="notice" role="alert">{error}</p>
  return (
    <>
    {!list?.length ? <p class="muted">Aquí saldrán las pistas que generes.</p> : (
    <section class="panel" aria-label="Mis pistas">
      <ul class="tramo-list">
        {list.map((t) => (
          <li key={t.id}>
            <h3>{t.name}</h3>
            <p class="muted">{km(t.lengthM)} · {t.climbM} m de subida · {t.unpaved ? 'tierra' : 'asfalto'} · {new Date(t.date).toLocaleDateString('es-ES')}</p>
            <div class="actions">
              <button onClick={() => onRedo(t)}>Rehacer</button>
              <button onClick={() => void window.petrolTracks!.open(t.id)}>Abrir carpeta</button>
              <button onClick={() => { if (confirm(`¿Quitar «${t.name}» de Assetto Corsa? Va a la papelera.`)) void window.petrolTracks!.remove(t.id).then(load, (e) => setError(reason(e))) }}>Quitar</button>
            </div>
            <Notes notes={t.notes ?? []} />
          </li>
        ))}
      </ul>
    </section>
    )}
    <RallyTracks />
    </>
  )
}

/** Los tramos propios que hay en AC Rally. */
function RallyTracks() {
  const [list, setList] = useState<{ id: string; name: string; km: number }[]>([])
  const [status, setStatus] = useState('')
  const load = () => window.petrolAcr?.list().then(setList, (e) => setStatus(reason(e)))
  useEffect(() => { void load() }, [])
  const remove = async (id: string, name: string) => {
    if (!confirm(`¿Quitar «${name}» de Assetto Corsa Rally?`)) return
    setStatus('Quitando…')
    try {
      await window.petrolAcr!.remove(id)
      setStatus('')
    } catch (e) {
      setStatus(reason(e))
    }
    void load()
  }
  if (!list.length && !status) return null
  return (
    <section class="panel" aria-label="En Assetto Corsa Rally">
      <h2>En Assetto Corsa Rally</h2>
      <ul class="tramo-list">
        {list.map((t) => (
          <li key={t.id}>
            <h3>{t.name}</h3>
            <p class="muted">{t.km.toLocaleString('es-ES', { maximumFractionDigits: 1 })} km</p>
            <div class="actions"><button onClick={() => void remove(t.id, t.name)}>Quitar</button></div>
          </li>
        ))}
      </ul>
      {status && <p class="muted" role="status">{status}</p>}
    </section>
  )
}
