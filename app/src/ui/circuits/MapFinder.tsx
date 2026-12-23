import { useEffect, useRef, useState } from 'preact/hooks'
import { circuitToSave, searchWithAi } from '../../ai/assist'
import { getGroqKey } from '../../ai/key'
import { generateTrack, type AiHints } from '../../ai/places'
import { saveCircuit } from '../../db/repo'
import type { Circuit } from '../../domain/types'
import { parseCoordinates } from '../../lib/coords'
import { traceLengthKm } from '../../lib/geo'
import { applyTrace, trackFromPoints } from '../../osm/apply'
import { fetchTrack, searchPlaces } from '../../osm/client'
import type { Place, TrackResult } from '../../osm/types'
import { CoordsForm, DrawOffer, Places, Preview, SearchForm, Suggested, type Source } from './MapFinderSteps'

function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine !== false)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    addEventListener('online', update)
    addEventListener('offline', update)
    return () => {
      removeEventListener('online', update)
      removeEventListener('offline', update)
    }
  }, [])
  return online
}

/** Una tarea a la vez, con su error. `busy` se actualiza tarde: `inFlight` frena un segundo toque inmediato. */
function useTask() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const inFlight = useRef(false)
  const run = async (task: () => Promise<void>) => {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError('')
    try {
      await task()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo completar la búsqueda.')
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }
  return { busy, error, run }
}

/** Busca el trazado de un circuito en OpenStreetMap: buscar → elegir lugar → vista previa → guardar. */
export function MapFinder({ circuit: initial, onDone }: { circuit: Circuit; onDone: () => void }) {
  // copia local: tras rellenar campos con las sugerencias, guardar el mapa debe partir de ella y no pisarlos
  const [circuit, setCircuit] = useState(initial)
  const [ai, setAi] = useState<{ key: string; model: string }>()
  const [hints, setHints] = useState<AiHints>()
  const [aiNotice, setAiNotice] = useState<string>()
  const [filled, setFilled] = useState(false)
  const [aiLength, setAiLength] = useState<number>() // longitud que rellenó la IA: no debe tapar la medida del mapa
  const [query, setQuery] = useState([initial.name, initial.country].filter(Boolean).join(' '))
  const [stage, setStage] = useState<'search' | 'pick' | 'preview'>('search')
  const [places, setPlaces] = useState<Place[]>([])
  const [found, setFound] = useState<{ result: TrackResult; source: Source }>()
  // si la búsqueda falla se ofrece dibujar el trazado con la IA; `place` es la referencia, si hay
  const [offer, setOffer] = useState<{ place?: Place }>()
  const online = useOnline()
  const { busy, error, run } = useTask()
  useEffect(() => { getGroqKey().then(setAi).catch(() => {}) }, [])

  const show = (result: TrackResult, source: Source) => {
    setFound({ result, source })
    setStage('preview')
  }
  /** Busca, y si no sale nada deja puesta la oferta de dibujarlo. */
  const orOffer = async <T,>(work: Promise<T>, place?: Place): Promise<T> => {
    setOffer(undefined)
    return work.catch((e) => { setOffer({ place }); throw e })
  }

  const search = (text: string, withAi: boolean) => run(async () => {
    setQuery(text)
    setHints(undefined)
    setAiNotice(undefined)
    if (withAi && ai) {
      const r = await orOffer(searchWithAi(text, circuit, ai))
      setPlaces(r.places)
      setHints(r.hints)
      setAiNotice(r.aiError)
    } else setPlaces(await orOffer(searchPlaces(text)))
    setStage('pick')
  })

  const findAt = async (place: Place) => show(await orOffer(fetchTrack(place, circuit.kind, circuit.name), place), 'osm')

  /** Coordenadas pegadas desde Google Maps: un punto = buscar el circuito allí; tres o más = ese es el trazado. */
  const useCoords = (text: string) => run(async () => {
    const pts = parseCoordinates(text)
    if (!pts.length) throw new Error('No encontré coordenadas. Pega algo como «45.6191, 9.2826» (en Google Maps: clic derecho sobre el punto y pulsa las coordenadas para copiarlas).')
    if (pts.length === 2) throw new Error('Pega 1 punto (para buscar el circuito allí) o 3 o más (para dibujar tú el trazado).')
    if (pts.length > 2) return show(trackFromPoints(pts), 'manual')
    const [lat, lon] = pts[0]
    await findAt({ id: 'coords', name: `Coordenadas ${lat.toFixed(5)}, ${lon.toFixed(5)}`, lat, lon, kind: 'coordenadas' })
  })

  /** El trazado que dibuja la IA es una aproximación, no el real: se enseña como tal y no se toma su longitud. */
  const drawWithAi = () => run(async () => {
    if (!ai) return
    const anchor = offer?.place && { lat: offer.place.lat, lon: offer.place.lon }
    const { trace, closed } = await generateTrack({ name: circuit.name, sim: circuit.sim, kind: circuit.kind, anchor }, ai.key, ai.model)
    show({ trace, closed, lengthKm: traceLengthKm(trace) }, 'ai')
  })

  const empty: Pick<Circuit, 'country' | 'lengthKm'> = {
    ...(hints?.country && !circuit.country ? { country: hints.country } : {}),
    ...(hints?.lengthKm && circuit.lengthKm === undefined ? { lengthKm: hints.lengthKm } : {}),
  }
  const fillEmpty = () => run(async () => {
    const next = { ...circuit, ...empty }
    await saveCircuit(next)
    setCircuit(next)
    setFilled(true)
    setAiLength(empty.lengthKm)
  })

  const save = () => run(async () => {
    if (!found) return
    await saveCircuit(applyTrace(circuitToSave(circuit, aiLength, found.source), found.result, found.source))
    onDone()
  })

  const canPick = found?.source === 'osm' && places.length > 0
  return (
    <section>
      <h1>Buscar mapa</h1>
      <p class="muted">{circuit.name}</p>

      {error && <p class="notice bad" role="alert">{error}</p>}
      {!online && <p class="notice" role="status">Necesitas conexión para buscar el mapa.</p>}
      {offer && stage !== 'preview' && <DrawOffer ai={!!ai} nearPlace={!!offer.place} busy={busy} online={online} onDraw={drawWithAi} />}

      {stage === 'search' && (
        <>
          <SearchForm initial={query} busy={busy} online={online} ai={!!ai} onSearch={(q) => void search(q, false)} onSearchAi={(q) => void search(q, true)} onCancel={onDone} />
          <CoordsForm busy={busy} onUse={(text) => void useCoords(text)} />
        </>
      )}
      {stage === 'pick' && (
        <>
          {aiNotice && <p class="notice" role="status">{aiNotice} Se buscó solo con tu texto.</p>}
          {!filled && Object.keys(empty).length > 0 && <Suggested {...empty} busy={busy} onFill={fillEmpty} />}
          {filled && <p class="notice ok" role="status">Campos rellenados con las sugerencias de la IA.</p>}
          <Places places={places} busy={busy} online={online} onChoose={(p) => void run(() => findAt(p))} onBack={() => { setOffer(undefined); setStage('search') }} onCancel={onDone} />
        </>
      )}
      {stage === 'preview' && found && (
        <Preview circuit={circuit} {...found} busy={busy} back={canPick ? 'Elegir otro lugar' : 'Volver a buscar'} onBack={() => setStage(canPick ? 'pick' : 'search')} onCancel={onDone} onSave={save} />
      )}
    </section>
  )
}
