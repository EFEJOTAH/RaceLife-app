import { useEffect, useRef, useState } from 'preact/hooks'
import { circuitToSave, searchWithAi } from '../../ai/assist'
import { generateTrack, type AiHints } from '../../ai/groq'
import { getGroqKey } from '../../ai/key'
import { saveCircuit } from '../../db/repo'
import type { Circuit } from '../../domain/types'
import { fmtLength } from '../../lib/format'
import { traceLengthKm } from '../../lib/geo'
import { parseCoordinates } from '../../lib/coords'
import { applyTrace, trackFromPoints } from '../../osm/apply'
import { fetchTrack, OsmError, searchPlaces } from '../../osm/client'
import type { Place, TrackResult } from '../../osm/types'
import { OsmAttribution } from './Attribution'
import { TrackMap } from './TrackMap'

type Stage = 'search' | 'pick' | 'preview'

const message = (e: unknown) =>
  e instanceof OsmError ? e.message : e instanceof Error ? e.message : 'No se pudo completar la búsqueda.'

function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine !== false)
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    addEventListener('online', on)
    addEventListener('offline', off)
    return () => {
      removeEventListener('online', on)
      removeEventListener('offline', off)
    }
  }, [])
  return online
}

/** Busca el trazado de un circuito en OpenStreetMap: buscar → elegir lugar → vista previa → guardar. */
export function MapFinder({ circuit: initial, onDone }: { circuit: Circuit; onDone: () => void }) {
  // copia local: tras rellenar campos con las sugerencias, «Guardar mapa» debe partir de ella y no pisarlos
  const [circuit, setCircuit] = useState(initial)
  const [ai, setAi] = useState<{ key: string; model: string }>()
  const [hints, setHints] = useState<AiHints>()
  const [aiNotice, setAiNotice] = useState<string>()
  const [filled, setFilled] = useState(false)
  const [aiLength, setAiLength] = useState<number>() // longitud que rellenó la IA: no debe tapar la medida del mapa
  const [query, setQuery] = useState([circuit.name, circuit.country].filter(Boolean).join(' '))
  const [stage, setStage] = useState<Stage>('search')
  const [places, setPlaces] = useState<Place[]>([])
  const [result, setResult] = useState<TrackResult>()
  const [busy, setBusy] = useState(false)
  // Si la búsqueda falla se ofrece dibujar el trazado con la IA (una aproximación). `place` es la referencia, si hay.
  const [offer, setOffer] = useState<{ place?: Place }>()
  const [source, setSource] = useState<'osm' | 'ai' | 'manual'>('osm')
  const [coords, setCoords] = useState('')
  const [error, setError] = useState<string>()
  const online = useOnline()

  useEffect(() => {
    getGroqKey().then(setAi).catch(() => {})
  }, [])
  const inFlight = useRef(false) // el estado se actualiza tarde: esto frena un segundo toque inmediato

  async function guarded(task: () => Promise<void>) {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError(undefined)
    try {
      await task()
    } catch (e) {
      setError(message(e))
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  const search = () =>
    guarded(async () => {
      setHints(undefined)
      setAiNotice(undefined)
      setOffer(undefined)
      try {
        setPlaces(await searchPlaces(query))
      } catch (e) {
        setOffer({})
        throw e
      }
      setStage('pick')
    })

  const searchAi = () =>
    guarded(async () => {
      if (!ai) return
      setAiNotice(undefined)
      setHints(undefined)
      setOffer(undefined)
      let r: Awaited<ReturnType<typeof searchWithAi>>
      try {
        r = await searchWithAi(query, circuit, ai)
      } catch (e) {
        setOffer({}) // sin lugar: también se ofrece dibujar el trazado con la IA
        throw e
      }
      setPlaces(r.places)
      setHints(r.hints)
      setAiNotice(r.aiError)
      setStage('pick')
    })

  const emptyHints = {
    country: hints?.country && !circuit.country ? hints.country : undefined,
    lengthKm: hints?.lengthKm && circuit.lengthKm === undefined ? hints.lengthKm : undefined,
  }
  const fillEmpty = () =>
    guarded(async () => {
      const next = {
        ...circuit,
        ...(emptyHints.country ? { country: emptyHints.country } : {}),
        ...(emptyHints.lengthKm ? { lengthKm: emptyHints.lengthKm } : {}),
      }
      await saveCircuit(next)
      setCircuit(next)
      setFilled(true)
      if (emptyHints.lengthKm) setAiLength(emptyHints.lengthKm)
    })

  async function runChoose(place: Place) {
    setOffer(undefined)
    try {
      setResult(await fetchTrack(place, circuit.kind, circuit.name))
    } catch (e) {
      setOffer({ place })
      throw e
    }
    setSource('osm')
    setStage('preview')
  }

  const choose = (place: Place) => guarded(() => runChoose(place))

  // Coordenadas pegadas desde Google Maps: un punto = buscar el circuito allí; tres o más = ese es el trazado.
  const useCoords = () =>
    guarded(async () => {
      const pts = parseCoordinates(coords)
      if (pts.length === 0) {
        throw new Error('No encontré coordenadas. Pega algo como «45.6191, 9.2826» (en Google Maps: clic derecho sobre el punto y pulsa las coordenadas para copiarlas).')
      }
      if (pts.length === 1) {
        const [lat, lon] = pts[0]
        await runChoose({ id: 'coords', name: `Coordenadas ${lat.toFixed(5)}, ${lon.toFixed(5)}`, lat, lon, kind: 'coordenadas' })
        return
      }
      if (pts.length === 2) throw new Error('Pega 1 punto (para buscar el circuito allí) o 3 o más (para dibujar tú el trazado).')
      setOffer(undefined)
      setResult(trackFromPoints(pts))
      setSource('manual')
      setStage('preview')
    })

  // El trazado que dibuja la IA es una aproximación, no el real: se enseña como tal y no se toma su longitud.
  const drawWithAi = () =>
    guarded(async () => {
      if (!ai) return
      const anchor = offer?.place ? { lat: offer.place.lat, lon: offer.place.lon } : undefined
      const t = await generateTrack({ name: circuit.name, sim: circuit.sim, kind: circuit.kind, anchor }, ai.key, ai.model)
      setResult({ trace: t.trace, closed: t.closed, lengthKm: traceLengthKm(t.trace) })
      setSource('ai')
      setStage('preview')
    })

  const save = () =>
    guarded(async () => {
      if (!result) return
      await saveCircuit(applyTrace(circuitToSave(circuit, aiLength, source), result, source))
      onDone()
    })

  return (
    <section>
      <h1>Buscar mapa</h1>
      <p class="muted">{circuit.name}</p>

      {error && <p class="notice bad" role="alert">{error}</p>}
      {!online && <p class="notice" role="status">Necesitas conexión para buscar el mapa.</p>}
      {offer && stage !== 'preview' && (
        <div class="panel">
          <h2>¿Sin trazado?</h2>
          {ai ? (
            <>
              <p class="muted">
                La IA puede dibujar un trazado aproximado de memoria. No es el real: úsalo solo como referencia. Se envía a Groq el
                nombre del circuito, el simulador{offer.place ? ', el tipo y la posición aproximada del lugar elegido' : ' y el tipo'}.
              </p>
              <div class="actions">
                <button onClick={drawWithAi} disabled={busy || !online}>{busy ? 'Dibujando…' : 'Generar trazado aproximado con IA'}</button>
              </div>
            </>
          ) : (
            <p class="muted">
              Si activas tu clave de Groq en Ajustes (menú lateral), la IA puede dibujar un trazado aproximado.
            </p>
          )}
        </div>
      )}

      {stage === 'search' && (
        <form
          class="form"
          onSubmit={(e) => {
            e.preventDefault()
            void search()
          }}
        >
          <label>Qué buscar
            <input value={query} onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)} />
          </label>
          <p class="muted">
            Solo se envía este texto a OpenStreetMap, nada más.
            {ai && ' «Buscar con ayuda de IA» envía además el nombre del circuito, el simulador y el tipo a Groq.'}
          </p>
          <div class="actions">
            <button type="button" onClick={onDone} disabled={busy}>Cancelar</button>
            <button type="submit" class="primary" disabled={busy || !online}>{busy ? 'Buscando…' : 'Buscar'}</button>
            {ai && <button type="button" onClick={searchAi} disabled={busy || !online}>Buscar con ayuda de IA</button>}
          </div>
        </form>
      )}

      {stage === 'search' && (
        <section class="panel" aria-label="Pegar coordenadas">
          <h2>O pega coordenadas de Google Maps</h2>
          <p class="muted">
            Un punto (clic derecho en Google Maps y pulsa las coordenadas para copiarlas) busca el circuito allí; tres o más puntos,
            uno por línea, dibujan el trazado. Un solo punto se envía a OpenStreetMap; con tres o más no se envía nada.
          </p>
          <label class="form">Coordenadas
            <textarea rows={4} value={coords} placeholder={'45.6191059, 9.282641'} spellcheck={false} autocomplete="off"
              onInput={(e) => setCoords((e.currentTarget as HTMLTextAreaElement).value)} />
          </label>
          <div class="actions">
            <button class="primary" onClick={useCoords} disabled={busy || !coords.trim()}>Usar coordenadas</button>
          </div>
        </section>
      )}

      {stage === 'pick' && (
        <>
          {aiNotice && <p class="notice" role="status">{aiNotice} Se buscó solo con tu texto.</p>}
          {(emptyHints.country || emptyHints.lengthKm) && !filled && (
            <div class="panel">
              <h2>Sugerido por IA, verifícalo</h2>
              <p class="muted">
                {[emptyHints.country && `País: ${emptyHints.country}`, emptyHints.lengthKm && `Longitud: ${fmtLength(emptyHints.lengthKm)}`]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <div class="actions">
                <button onClick={fillEmpty} disabled={busy}>Rellenar los campos vacíos</button>
              </div>
            </div>
          )}
          {filled && <p class="notice ok" role="status">Campos rellenados con las sugerencias de la IA.</p>}
          <p class="muted">Elige el lugar correcto:</p>
          {busy && !offer && <p class="muted" role="status">Si el servidor de mapas va saturado, puede tardar más de un minuto. No cierres esta pantalla.</p>}
          <ul class="cards">
            {places.map((p) => (
              <li class="card" key={p.id}>
                <div class="card-body">
                  <h2>{p.name}</h2>
                  <p class="muted">{p.kind}</p>
                  <div class="actions">
                    <button class="primary" disabled={busy || !online} onClick={() => choose(p)}>
                      {busy ? 'Buscando trazado…' : 'Usar este lugar'}
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <div class="actions">
            <button onClick={() => { setOffer(undefined); setStage('search') }} disabled={busy}>Volver a buscar</button>
            <button onClick={onDone} disabled={busy}>Cancelar</button>
          </div>
        </>
      )}

      {stage === 'preview' && result && (
        <>
          <TrackMap trace={result.trace} name={circuit.name} />
          {source === 'osm' ? <OsmAttribution /> : source === 'manual' ? (
            <p class="notice ok" role="status">Trazado puesto a mano con tus coordenadas.</p>
          ) : (
            <p class="notice" role="status">Aproximación dibujada por la IA: no es el trazado real. Úsala solo como referencia y verifícala.</p>
          )}
          <p class="readout">
            {source === 'osm' && <span>{fmtLength(result.lengthKm)}</span>}
            {circuit.kind === 'circuit' && <span>{result.closed ? 'Circuito cerrado' : 'Trazado abierto'}</span>}
          </p>
          {source === 'osm' && circuit.kind === 'circuit' && !result.closed && (
            <p class="notice" role="status">
              El trazado está abierto: puede que a OpenStreetMap le falte algún tramo. Revisa el dibujo antes de guardar.
            </p>
          )}
          <div class="actions">
            <button onClick={onDone} disabled={busy}>Cancelar</button>
            <button onClick={() => setStage(source === 'osm' && places.length > 0 ? 'pick' : 'search')} disabled={busy}>{source === 'osm' && places.length > 0 ? 'Elegir otro lugar' : 'Volver a buscar'}</button>
            <button class="primary" onClick={save} disabled={busy}>{source === 'ai' ? 'Guardar aproximación' : source === 'manual' ? 'Guardar trazado' : 'Guardar mapa'}</button>
          </div>
        </>
      )}
    </section>
  )
}
