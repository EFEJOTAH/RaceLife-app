import { useEffect, useState } from 'preact/hooks'
import { fillCircuitData, putCircuitPhoto } from '../../circuits/autoFill'
import { listActivities, listCircuits, listVehicles } from '../../db/repo'
import { countryCodeFromName } from '../../domain/countries'
import { byMode } from '../../domain/mode'
import { PLACE_SORTS, shownPlaces, type PlaceSort } from '../../domain/places'
import type { Circuit } from '../../domain/types'
import { ActivityForm } from '../activities/ActivityForm'
import { CircuitForm } from './CircuitForm'
import { CircuitSheet } from './CircuitSheet'
import { getMode } from '../shared/mode'
import { PLACES, placeHref, usePlace } from '../shared/nav'
import { PlaceCard } from './PlaceCard'
import { Pick } from '../shared/Pick'
import { enter, leave, lend, shuffle } from '../../lib/morph'
import { SearchBox } from '../shared/SearchBox'
import { useLive } from '../session/useLive'

type View = { kind: 'list' } | { kind: 'sheet'; id: string } | { kind: 'form'; circuit?: Circuit } | { kind: 'log'; id: string }

export function Circuits() {
  const allCircuits = useLive(listCircuits)
  const allActivities = useLive(listActivities)
  const allVehicles = useLive(listVehicles)
  const [view, setView] = useState<View>({ kind: 'list' })
  const [query, setQuery] = useState('')
  const [sim, setSim] = useState('')
  const [sort, setSort] = useState<PlaceSort>('name')
  const [layout, setLayout] = useState('grid')
  const [bulk, setBulk] = useState<{ busy: boolean; text: string }>()
  const place = usePlace()
  // elegir otro tipo en el menú lleva a su lista
  const mode = getMode()
  useEffect(() => { setView({ kind: 'list' }); setSim('') }, [place, mode])

  if (!allCircuits || !allActivities || !allVehicles) return null
  const { circuits, activities } = byMode(getMode(), allVehicles, allActivities, allCircuits)
  const toList = () => setView({ kind: 'list' })
  const open = (next: View) => void enter(() => setView(next))
  const back = () => void leave(toList)
  /** La foto de la tarjeta crece hasta ser la de la ficha, y al volver encoge hasta su tarjeta. */
  const openSheet = (id: string, card: Element) => {
    const off = lend(card.querySelector('.loc-art'), 'place')
    void enter(() => setView({ kind: 'sheet', id }), () => !!document.querySelector('.track-shot > :first-child:not(.empty)')).then(off)
  }
  const closeSheet = (id: string) => {
    let off: (() => void) | undefined
    void leave(toList, () => {
      const art = document.querySelector(`[data-place="${CSS.escape(id)}"] .loc-art`)
      if (art) off ??= lend(art, 'place')
      return !!art
    }).then(() => off?.())
  }

  if (view.kind === 'form') {
    return <CircuitForm circuit={view.circuit} kind={place.kind} onDone={back} />
  }
  if (view.kind === 'log') {
    return <ActivityForm circuitId={view.id} onSaved={back} onCancel={back} />
  }
  if (view.kind === 'sheet') {
    const circuit = circuits.find((c) => c.id === view.id)
    if (circuit) {
      return (
        <CircuitSheet circuit={circuit} onBack={() => closeSheet(circuit.id)} onLog={() => open({ kind: 'log', id: circuit.id })} onEdit={() => open({ kind: 'form', circuit })} />
      )
    }
    // el circuito se borró: vuelve a la lista
    queueMicrotask(toList)
    return null
  }

  /** Completa con IA todas las localizaciones: foto de internet, país con bandera, longitud y descripción (solo lo que falta). */
  async function completeAll() {
    const todo = circuits!.filter((c) => !c.imageId || !(c.countryCode ?? countryCodeFromName(c.country)) || (!c.lengthKm && c.kind !== 'stage') || !c.notes)
    if (todo.length === 0) {
      setBulk({ busy: false, text: 'Todas las localizaciones ya tienen foto y datos.' })
      return
    }
    let data = 0
    let photos = 0
    let stopped = ''
    for (const [i, c] of todo.entries()) {
      setBulk({ busy: true, text: `Completando ${i + 1} de ${todo.length}: ${c.name}…` })
      try {
        if ((await fillCircuitData(c)).fields.length) data++
        const fresh = (await listCircuits()).find((x) => x.id === c.id) ?? c
        if (!fresh.imageId && (await putCircuitPhoto(fresh))) photos++
      } catch (err) {
        stopped = err instanceof Error ? ` Se detuvo: ${err.message}` : ' Se detuvo por un error.'
        break
      }
    }
    setBulk({ busy: false, text: `Listo: datos en ${data} y fotos en ${photos} de ${todo.length} localizaciones.${stopped}` })
  }

  const shown = shownPlaces(circuits, activities, { kind: place.kind, sim, text: query, sort })
  const sims = [...new Set(circuits.flatMap((c) => c.sim ?? []))].sort()
  const list = () => document.querySelector('.locs-grid')
  const filtering = query !== '' || sim !== ''

  return (
    <section class="locs">
      <header class="bar">
        <h1>Localizaciones</h1>
        <span class="bar-actions">
          {circuits.length > 0 && <button onClick={completeAll} disabled={bulk?.busy}>{bulk?.busy ? 'Completando…' : 'Completar con IA'}</button>}
          <button class="primary" onClick={() => open({ kind: 'form' })}>Añadir</button>
        </span>
      </header>
      <nav class="locs-kinds" aria-label="Tipo de localización">
        {PLACES.map((p) => (
          <a key={p.slug} href={placeHref(p.slug)} aria-current={p === place ? 'true' : undefined}>
            {p.label} <small>{circuits.filter((c) => !p.kind || c.kind === p.kind).length}</small>
          </a>
        ))}
      </nav>
      {bulk && <p class={bulk.busy ? 'notice' : 'notice ok'} role="status">{bulk.text}</p>}
      {circuits.length > 0 && (
        <div class="filters">
          <SearchBox value={query} onInput={setQuery} label="Buscar por nombre" />
          <label>
            Orden
            <select value={sort} onChange={(e) => { const to = e.currentTarget.value as PlaceSort; void shuffle(list(), () => setSort(to)) }}>
              {Object.entries(PLACE_SORTS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <Pick label="Simulador" all="Todos" options={sims} value={sim || undefined} onChange={(v) => setSim(v ?? '')} />
          <label>
            Vista
            <select value={layout} onChange={(e) => { const to = e.currentTarget.value; void shuffle(list(), () => setLayout(to)) }}>
              <option value="grid">Cuadrícula</option>
              <option value="list">Lista</option>
            </select>
          </label>
        </div>
      )}
      {shown.length === 0 ? (
        <p class="empty-state">
          {filtering ? (
            <>Ninguna coincide. <button onClick={() => { setQuery(''); setSim('') }}>Quitar filtros</button></>
          ) : (
            <>Aún no hay nada aquí.<button class="primary cta" onClick={() => open({ kind: 'form' })}>Añadir una localización</button></>
          )}
        </p>
      ) : (
        <ul class={`locs-grid${layout === 'list' ? ' list' : ''}`}>
          {shown.map((c) => (
            <li key={c.id} data-place={c.id}>
              <PlaceCard circuit={c} activities={activities.filter((a) => a.circuitId === c.id)} onOpen={(card) => openSheet(c.id, card)} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
