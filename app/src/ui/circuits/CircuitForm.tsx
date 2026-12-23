import { saveCircuit, type CircuitInput } from '../../db/repo'
import { CIRCUIT_KINDS, CIRCUIT_KIND_LABEL, type Circuit, type CircuitKind } from '../../domain/types'
import { parseNum } from '../../lib/format'
import { Errors, FormActions, given, text, useForm } from '../shared/form'

export function CircuitForm({ circuit, kind, onDone }: { circuit?: Circuit; kind?: CircuitKind; onDone: () => void }) {
  const { f, set, errors, busy, attempt } = useForm({
    name: circuit?.name ?? '',
    kind: circuit?.kind ?? kind ?? 'circuit',
    country: circuit?.country ?? '',
    lengthKm: String(circuit?.lengthKm ?? ''),
    sim: circuit?.sim ?? '',
    notes: circuit?.notes ?? '',
  })

  async function submit(e: Event) {
    e.preventDefault()
    const country = text(f.country)
    const ok = await attempt(() => saveCircuit(given({
      ...circuit, // el trazado y la imagen no se tocan aquí
      name: f.name.trim(),
      kind: f.kind as CircuitKind,
      country,
      // la bandera es del país que había: si lo cambias, sale del nombre nuevo
      countryCode: country === circuit?.country ? circuit?.countryCode : undefined,
      lengthKm: parseNum(f.lengthKm),
      sim: text(f.sim),
      notes: text(f.notes),
    }) as CircuitInput))
    if (ok) onDone()
  }

  return (
    <form class="form" onSubmit={submit}>
      <h1>{circuit ? 'Editar localización' : 'Añadir localización'}</h1>
      <Errors list={errors} />
      <label>Nombre <input value={f.name} onInput={set('name')} required placeholder="Monza, Nordschleife, Tramo Fafe…" /></label>
      <label>Tipo
        <select value={f.kind} onChange={set('kind')}>
          {CIRCUIT_KINDS.map((k) => <option key={k} value={k}>{CIRCUIT_KIND_LABEL[k]}</option>)}
        </select>
      </label>
      <label>País <input value={f.country} onInput={set('country')} /></label>
      <label>Longitud (km) <input inputMode="decimal" autocomplete="off" value={f.lengthKm} onInput={set('lengthKm')} /></label>
      <label>Simulador o juego (opcional) <input value={f.sim} onInput={set('sim')} placeholder="Assetto Corsa Rally, BeamNG…" /></label>
      <label>Notas <textarea value={f.notes} onInput={set('notes')} rows={3} /></label>
      <FormActions busy={busy} onCancel={onDone} />
    </form>
  )
}
