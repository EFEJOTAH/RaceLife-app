// Tramos: marca salida y meta sobre carreteras reales y crea la pista en Assetto Corsa.
import { useEffect, useRef, useState } from 'preact/hooks'
import { traceLengthKm, type LatLon } from '../../lib/geo'
import { searchPlaces } from '../../osm/client'
import type { Place } from '../../osm/types'
import { parseGpx, type Note, type Route } from '../../tramos/geo'
import { km, makeTrack, reason, type TrackInfo } from '../../tramos/make'
import { Notes, TramoList } from './TramoList'
import { TramoMap, type View } from './TramoMap'
import { useRoad } from './useRoad'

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
      {tab === 'crear' ? <Create key={draft?.id} from={draft} /> : <TramoList onRedo={(t) => { setDraft(t); setTab('crear') }} />}
    </section>
  )
}

function Create({ from }: { from?: TrackInfo }) {
  const [route, setRoute] = useState<Route>()
  return (
    <>
      <Draw from={from} onRoute={setRoute} />
      <Generate from={from} route={route} />
    </>
  )
}

/** Busca un lugar y ofrece los cuatro primeros resultados. */
function PlaceSearch({ onGo }: { onGo: (p: LatLon) => void }) {
  const [query, setQuery] = useState('')
  const [places, setPlaces] = useState<Place[]>([])
  const [error, setError] = useState('')
  const search = async (e: Event) => {
    e.preventDefault()
    setError('')
    await searchPlaces(query).then(setPlaces, (err) => setError(reason(err)))
  }
  return (
    <>
      <form class="tramo-search" onSubmit={search}>
        <input type="search" aria-label="Buscar un lugar" placeholder="Buscar un pueblo, puerto o carretera" value={query} onInput={(e) => setQuery(e.currentTarget.value)} />
        <button type="submit">Buscar</button>
      </form>
      {error && <p class="muted" role="alert">{error}</p>}
      {places.length > 0 && (
        <div class="actions">
          {places.slice(0, 4).map((p) => <button key={p.id} onClick={() => { onGo([p.lat, p.lon]); setPlaces([]) }}>{p.name}</button>)}
        </div>
      )}
    </>
  )
}

/** Paso 1: el recorrido, marcado en el mapa, importado de un GPX o el de una pista que se rehace. */
function Draw({ from, onRoute }: { from?: TrackInfo; onRoute: (r?: Route) => void }) {
  const [view, setView] = useState<View>({ center: from?.points[0] ?? [42.5387, -6.5236], zoom: 14 })
  const [waypoints, setWaypoints] = useState<LatLon[]>([])
  /** Recorrido que no sale de los puntos marcados. */
  const [fixed, setFixed] = useState<Route | undefined>(from && { points: from.points, unpaved: from.unpaved })
  const [reversed, setReversed] = useState(false)
  const [error, setError] = useState('')
  const gpx = useRef<HTMLInputElement>(null)
  const { road, text } = useRoad(waypoints)

  const base = fixed ?? road
  const points = base ? (reversed ? base.points.toReversed() : base.points) : []
  useEffect(() => onRoute(base && { ...base, points }), [base, reversed])

  const reset = () => {
    setWaypoints([])
    setFixed(undefined)
    setReversed(false)
    setError('')
  }
  const go = (center: LatLon) => setView({ center, zoom: 14 })
  const importGpx = async (file?: File) => {
    if (!file) return
    const track = parseGpx(await file.text())
    if (track.length < 2) return setError('Ese archivo no tiene un recorrido GPX.')
    reset()
    setFixed({ points: track, unpaved: false })
    go(track[0])
  }
  const status = error || text
  const marks = fixed ? [base!.points[0], base!.points[base!.points.length - 1]] : waypoints
  return (
    <section class="panel" aria-label="Recorrido">
      <h2>1. Marca el tramo</h2>
      <PlaceSearch onGo={go} />
      <TramoMap
        view={view}
        onView={setView}
        waypoints={reversed ? marks.toReversed() : marks}
        route={points}
        onPick={(p) => { if (!fixed) setWaypoints([...waypoints, p]) }}
        onRemove={(i) => { if (fixed) reset(); else setWaypoints(waypoints.filter((_, k) => k !== (reversed ? waypoints.length - 1 - i : i))) }}
      />
      {status && <p class="notice" role="status">{status}</p>}
      <p class="muted">Toca la salida y después la meta sobre la carretera. Con más puntos obligas a pasar por donde quieras; tocar un punto lo quita.</p>
      <div class="actions">
        <button disabled={!waypoints.length} onClick={() => setWaypoints(waypoints.slice(0, -1))}>Deshacer punto</button>
        <button disabled={!waypoints.length && !fixed} onClick={reset}>Empezar de cero</button>
        <button disabled={points.length < 2} aria-pressed={reversed} onClick={() => setReversed(!reversed)}>Sentido inverso</button>
        <button onClick={() => gpx.current!.click()}>Importar GPX</button>
        <input ref={gpx} type="file" accept=".gpx" hidden onChange={(e) => { void importGpx(e.currentTarget.files?.[0]); e.currentTarget.value = '' }} />
      </div>
    </section>
  )
}

/** Paso 2: cómo se quiere la pista, y a crearla. */
function Generate({ from, route }: { from?: TrackInfo; route?: Route }) {
  const [name, setName] = useState(from?.name ?? '')
  const [width, setWidth] = useState(from?.width ?? 6)
  const [surface, setSurface] = useState<'auto' | 'asfalto' | 'tierra'>('auto')
  const [photo, setPhoto] = useState(true)
  const [real, setReal] = useState(true)
  const [rally, setRally] = useState(true)
  /** '' = se puede crear también en AC Rally; otro texto = por qué no; undefined = sin app de Windows. */
  const [acrWhy, setAcrWhy] = useState<string>()
  useEffect(() => { void window.petrolAcr?.check().then(setAcrWhy, () => setAcrWhy(undefined)) }, [])
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [notes, setNotes] = useState<Note[]>([])

  const lengthM = route ? traceLengthKm(route.points) * 1000 : 0
  const unpaved = surface === 'auto' ? !!route?.unpaved : surface === 'tierra'
  const toRally = rally && acrWhy === ''
  const generate = async () => {
    setBusy(true)
    setNotes([])
    try {
      const made = await makeTrack({ name: name.trim() || 'Tramo sin nombre', points: route!.points, width, unpaved, photo, real, rally: toRally }, setStatus)
      setStatus(made.status)
      setNotes(made.notes)
    } catch (e) {
      setStatus(reason(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section class="panel" aria-label="Generar">
      <h2>2. Genera la pista</h2>
      {lengthM > 0 && (
        <dl class="tramo-stats">
          <div><dt>Longitud</dt><dd>{km(lengthM)}</dd></div>
          <div><dt>Firme</dt><dd>{unpaved ? 'Tierra' : 'Asfalto'}</dd></div>
        </dl>
      )}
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
      <label class="check tramo-check">
        <input type="checkbox" checked={photo} onChange={(e) => setPhoto(e.currentTarget.checked)} />
        Suelo con foto aérea (solo España)
      </label>
      <label class="check tramo-check">
        <input type="checkbox" checked={real} onChange={(e) => setReal(e.currentTarget.checked)} />
        Casas, vallas y árboles de verdad (tarda más)
      </label>
      {acrWhy !== undefined && (
        <label class="check tramo-check">
          <input type="checkbox" checked={toRally} disabled={!!acrWhy} onChange={(e) => setRally(e.currentTarget.checked)} />
          También en Assetto Corsa Rally{acrWhy ? `: ${acrWhy}` : ''}
        </label>
      )}
      {toRally && <p class="muted">En AC Rally la meta queda 150 m antes del final (para frenar), sin foto aérea. Cierra el juego antes de generar.</p>}
      <div class="actions">
        <button class="primary" disabled={busy || lengthM < 200} onClick={() => void generate()}>{busy ? 'Generando…' : 'Generar e instalar'}</button>
      </div>
      {!busy && lengthM < 200 && <p class="muted">{lengthM ? 'El tramo tiene que medir al menos 200 m.' : 'Primero marca el recorrido en el mapa.'}</p>}
      {status && <p class="muted" role="status">{status}</p>}
      <Notes notes={notes} />
    </section>
  )
}
