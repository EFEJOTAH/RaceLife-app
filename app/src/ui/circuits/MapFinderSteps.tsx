// Los pasos del buscador de mapas, solo lo que se ve: qué hacer en cada uno lo decide MapFinder.
import { useState } from 'preact/hooks'
import type { Circuit } from '../../domain/types'
import { fmtLength } from '../../lib/format'
import type { Place, TrackResult } from '../../osm/types'
import { OsmAttribution } from './Attribution'
import { TrackMap } from './TrackMap'

/** De dónde sale el trazado: OpenStreetMap, dibujado por la IA o tus coordenadas. */
export type Source = 'osm' | 'ai' | 'manual'

export function SearchForm({ initial, busy, online, ai, onSearch, onSearchAi, onCancel }: {
  initial: string
  busy: boolean
  online: boolean
  ai: boolean
  onSearch: (query: string) => void
  onSearchAi: (query: string) => void
  onCancel: () => void
}) {
  const [query, setQuery] = useState(initial)
  const off = busy || !online
  return (
    <form class="form" onSubmit={(e) => { e.preventDefault(); onSearch(query) }}>
      <label>Qué buscar
        <input value={query} onInput={(e) => setQuery(e.currentTarget.value)} />
      </label>
      <p class="muted">
        Solo se envía este texto a OpenStreetMap, nada más.
        {ai && ' «Buscar con ayuda de IA» envía además el nombre del circuito, el simulador y el tipo a Groq.'}
      </p>
      <div class="actions">
        <button type="button" onClick={onCancel} disabled={busy}>Cancelar</button>
        <button type="submit" class="primary" disabled={off}>{busy ? 'Buscando…' : 'Buscar'}</button>
        {ai && <button type="button" onClick={() => onSearchAi(query)} disabled={off}>Buscar con ayuda de IA</button>}
      </div>
    </form>
  )
}

export function CoordsForm({ busy, onUse }: { busy: boolean; onUse: (text: string) => void }) {
  const [text, setText] = useState('')
  return (
    <section class="panel" aria-label="Pegar coordenadas">
      <h2>O pega coordenadas de Google Maps</h2>
      <p class="muted">
        Un punto (clic derecho en Google Maps y pulsa las coordenadas para copiarlas) busca el circuito allí; tres o más puntos,
        uno por línea, dibujan el trazado. Un solo punto se envía a OpenStreetMap; con tres o más no se envía nada.
      </p>
      <label class="form">Coordenadas
        <textarea rows={4} value={text} placeholder="45.6191059, 9.282641" spellcheck={false} autocomplete="off" onInput={(e) => setText(e.currentTarget.value)} />
      </label>
      <div class="actions">
        <button class="primary" onClick={() => onUse(text)} disabled={busy || !text.trim()}>Usar coordenadas</button>
      </div>
    </section>
  )
}

/** Si no se encuentra el trazado, la IA puede dibujar uno aproximado. */
export function DrawOffer({ ai, nearPlace, busy, online, onDraw }: { ai: boolean; nearPlace: boolean; busy: boolean; online: boolean; onDraw: () => void }) {
  return (
    <div class="panel">
      <h2>¿Sin trazado?</h2>
      {ai ? (
        <>
          <p class="muted">
            La IA puede dibujar un trazado aproximado de memoria. No es el real: úsalo solo como referencia. Se envía a Groq el
            nombre del circuito, el simulador{nearPlace ? ', el tipo y la posición aproximada del lugar elegido' : ' y el tipo'}.
          </p>
          <div class="actions">
            <button onClick={onDraw} disabled={busy || !online}>{busy ? 'Dibujando…' : 'Generar trazado aproximado con IA'}</button>
          </div>
        </>
      ) : <p class="muted">Si activas tu clave de Groq en Ajustes (menú lateral), la IA puede dibujar un trazado aproximado.</p>}
    </div>
  )
}

/** Datos del circuito que la IA conoce y tú tienes vacíos. */
export function Suggested({ country, lengthKm, busy, onFill }: Pick<Circuit, 'country' | 'lengthKm'> & { busy: boolean; onFill: () => void }) {
  return (
    <div class="panel">
      <h2>Sugerido por IA, verifícalo</h2>
      <p class="muted">{[country && `País: ${country}`, lengthKm && `Longitud: ${fmtLength(lengthKm)}`].filter(Boolean).join(' · ')}</p>
      <div class="actions"><button onClick={onFill} disabled={busy}>Rellenar los campos vacíos</button></div>
    </div>
  )
}

export function Places({ places, busy, online, onChoose, onBack, onCancel }: {
  places: Place[]
  busy: boolean
  online: boolean
  onChoose: (p: Place) => void
  onBack: () => void
  onCancel: () => void
}) {
  // el aviso de «buscando» sale solo en el lugar que se ha tocado
  const [chosen, setChosen] = useState<string>()
  return (
    <>
      <p class="muted">Elige el lugar correcto:</p>
      {busy && <p class="muted" role="status">Si el servidor de mapas va saturado, puede tardar más de un minuto. No cierres esta pantalla.</p>}
      <ul class="cards">
        {places.map((p) => (
          <li class="card" key={p.id}>
            <div class="card-body">
              <h2>{p.name}</h2>
              <p class="muted">{p.kind}</p>
              <div class="actions">
                <button class="primary" disabled={busy || !online} onClick={() => { setChosen(p.id); onChoose(p) }}>{busy && chosen === p.id ? 'Buscando trazado…' : 'Usar este lugar'}</button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <div class="actions">
        <button onClick={onBack} disabled={busy}>Volver a buscar</button>
        <button onClick={onCancel} disabled={busy}>Cancelar</button>
      </div>
    </>
  )
}

const SAVE: Record<Source, string> = { osm: 'Guardar mapa', ai: 'Guardar aproximación', manual: 'Guardar trazado' }

export function Preview({ circuit, result, source, busy, back, onBack, onCancel, onSave }: {
  circuit: Circuit
  result: TrackResult
  source: Source
  busy: boolean
  back: string
  onBack: () => void
  onCancel: () => void
  onSave: () => void
}) {
  const track = circuit.kind === 'circuit'
  return (
    <>
      <TrackMap trace={result.trace} name={circuit.name} />
      {source === 'osm' && <OsmAttribution />}
      {source === 'manual' && <p class="notice ok" role="status">Trazado puesto a mano con tus coordenadas.</p>}
      {source === 'ai' && <p class="notice" role="status">Aproximación dibujada por la IA: no es el trazado real. Úsala solo como referencia y verifícala.</p>}
      <p class="readout">
        {source === 'osm' && <span>{fmtLength(result.lengthKm)}</span>}
        {track && <span>{result.closed ? 'Circuito cerrado' : 'Trazado abierto'}</span>}
      </p>
      {source === 'osm' && track && !result.closed && (
        <p class="notice" role="status">El trazado está abierto: puede que a OpenStreetMap le falte algún tramo. Revisa el dibujo antes de guardar.</p>
      )}
      <div class="actions">
        <button onClick={onCancel} disabled={busy}>Cancelar</button>
        <button onClick={onBack} disabled={busy}>{back}</button>
        <button class="primary" onClick={onSave} disabled={busy}>{SAVE[source]}</button>
      </div>
    </>
  )
}
