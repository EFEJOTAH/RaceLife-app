import { useEffect, useRef, useState } from 'preact/hooks'
import { saveCircuit, type CircuitInput } from '../../db/repo'
import { CIRCUIT_KINDS, CIRCUIT_KIND_LABEL, type Circuit, type CircuitKind } from '../../domain/types'
import { ValidationError } from '../../domain/validate'
import { parseNum } from '../../lib/format'

const txt = (s: string) => s.trim() || undefined

export function CircuitForm({ circuit, kind, onDone }: { circuit?: Circuit; kind?: CircuitKind; onDone: () => void }) {
  const [f, setF] = useState({
    name: circuit?.name ?? '',
    kind: (circuit?.kind ?? kind ?? 'circuit') as CircuitKind,
    country: circuit?.country ?? '',
    lengthKm: String(circuit?.lengthKm ?? ''),
    sim: circuit?.sim ?? '',
    notes: circuit?.notes ?? '',
  })
  const [errors, setErrors] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  // En el móvil el botón Guardar está abajo y los errores arriba: se llevan a la vista.
  const errorsRef = useRef<HTMLUListElement>(null)
  useEffect(() => {
    if (errors.length) {
      errorsRef.current?.scrollIntoView({ block: 'center' })
      errorsRef.current?.focus()
    }
  }, [errors])

  const set = (key: keyof typeof f) => (e: Event) => {
    const value = (e.currentTarget as HTMLInputElement).value
    setF((prev) => ({ ...prev, [key]: value }))
  }

  async function submit(e: Event) {
    e.preventDefault()
    setBusy(true)
    setErrors([])
    try {
      const input = Object.fromEntries(
        Object.entries({
          // Al editar se conserva el trazado: este formulario no lo toca.
          id: circuit?.id,
          trace: circuit?.trace,
          traceSource: circuit?.traceSource,
          name: f.name.trim(),
          kind: f.kind,
          country: txt(f.country),
          lengthKm: parseNum(f.lengthKm),
          sim: txt(f.sim),
          notes: txt(f.notes),
        }).filter(([, v]) => v !== undefined),
      ) as unknown as CircuitInput
      await saveCircuit(input)
      onDone()
    } catch (err) {
      setErrors(err instanceof ValidationError ? err.messages : [err instanceof Error ? err.message : 'No se pudo guardar.'])
    } finally {
      setBusy(false)
    }
  }

  return (
    <form class="form" onSubmit={submit}>
      <h1>{circuit ? 'Editar localización' : 'Añadir localización'}</h1>
      {errors.length > 0 && (
        <ul class="errors" role="alert" ref={errorsRef} tabIndex={-1}>
          {errors.map((m) => <li>{m}</li>)}
        </ul>
      )}
      <label>Nombre <input value={f.name} onInput={set('name')} required placeholder="Monza, Nordschleife, Tramo Fafe…" /></label>
      <label>Tipo
        <select value={f.kind} onChange={set('kind')}>
          {CIRCUIT_KINDS.map((k) => <option value={k}>{CIRCUIT_KIND_LABEL[k]}</option>)}
        </select>
      </label>
      <label>País <input value={f.country} onInput={set('country')} /></label>
      <label>Longitud (km) <input inputMode="decimal" autocomplete="off" value={f.lengthKm} onInput={set('lengthKm')} /></label>
      <label>Simulador o juego (opcional) <input value={f.sim} onInput={set('sim')} placeholder="Assetto Corsa Rally, BeamNG…" /></label>
      <label>Notas <textarea value={f.notes} onInput={set('notes')} rows={3} /></label>
      <div class="actions">
        <button type="button" onClick={onDone} disabled={busy}>Cancelar</button>
        <button type="submit" class="primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
      </div>
    </form>
  )
}
