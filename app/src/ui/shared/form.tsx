// Lo común de los formularios: campos de texto, guardado con su aviso, y los errores a la vista.
import { useEffect, useRef, useState } from 'preact/hooks'
import { ValidationError } from '../../domain/validate'

/** Texto de un campo opcional: vacío = sin dato. */
export const text = (s: string): string | undefined => s.trim() || undefined

/** Quita las claves sin dato: así en la base no se guardan huecos. */
export const given = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

export function useForm<F extends Record<string, string>>(initial: F) {
  const [f, setF] = useState(initial)
  const [errors, setErrors] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  // actualización funcional: dos cambios seguidos (p. ej. autocompletar) no se pisan
  const patch = (next: Partial<F>) => setF((prev) => ({ ...prev, ...next }))
  const set = (key: keyof F) => (e: Event) => patch({ [key]: (e.currentTarget as HTMLInputElement).value } as Partial<F>)

  /** Hace la tarea enseñando sus errores; devuelve si ha ido bien. */
  async function attempt(task: () => Promise<unknown>): Promise<boolean> {
    setBusy(true)
    setErrors([])
    try {
      await task()
      return true
    } catch (err) {
      setErrors(err instanceof ValidationError ? err.messages : [err instanceof Error ? err.message : 'No se pudo guardar.'])
      return false
    } finally {
      setBusy(false)
    }
  }
  return { f, set, patch, errors, busy, attempt }
}

/** En el móvil el botón Guardar está abajo y los errores arriba: se llevan a la vista. */
export function Errors({ list }: { list: string[] }) {
  const ref = useRef<HTMLUListElement>(null)
  useEffect(() => {
    if (!list.length) return
    ref.current?.scrollIntoView({ block: 'center' })
    ref.current?.focus()
  }, [list])
  return list.length ? <ul class="errors" role="alert" ref={ref} tabIndex={-1}>{list.map((m) => <li key={m}>{m}</li>)}</ul> : null
}

export function FormActions({ busy, onCancel }: { busy: boolean; onCancel?: () => void }) {
  return (
    <div class="actions">
      {onCancel && <button type="button" onClick={onCancel} disabled={busy}>Cancelar</button>}
      <button type="submit" class="primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
    </div>
  )
}

/** Enter en un campo suelto hace lo suyo; no debe enviar el formulario entero. */
export const onEnter = (action: () => void) => (e: KeyboardEvent) => {
  if (e.key !== 'Enter') return
  e.preventDefault()
  action()
}
