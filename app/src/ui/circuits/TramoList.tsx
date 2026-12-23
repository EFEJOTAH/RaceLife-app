// Las pistas ya creadas: las de Assetto Corsa y las de AC Rally.
import { useEffect, useState } from 'preact/hooks'
import type { Note } from '../../tramos/geo'
import { km, reason, type TrackInfo } from '../../tramos/make'

export function Notes({ notes }: { notes: Note[] }) {
  if (!notes.length) return null
  return (
    <details>
      <summary>Notas de copiloto ({notes.length})</summary>
      <ol class="tramo-notes">{notes.map((n) => <li key={n.at}>{(n.at / 1000).toFixed(2)} km · {n.text}</li>)}</ol>
    </details>
  )
}

export function TramoList({ onRedo }: { onRedo: (t: TrackInfo) => void }) {
  const [list, setList] = useState<TrackInfo[]>()
  const [error, setError] = useState('')
  const load = () => window.petrolTracks?.list().then((l) => setList(l.sort((a, b) => b.date.localeCompare(a.date))), (e) => setError(reason(e)))
  useEffect(() => { void load() }, [])
  const remove = (t: TrackInfo) => {
    if (!confirm(`¿Quitar «${t.name}» de Assetto Corsa? Va a la papelera.`)) return
    setError('')
    void window.petrolTracks!.remove(t.id).then(load, (e) => setError(reason(e)))
  }
  return (
    <>
      {error && <p class="notice" role="alert">{error}</p>}
      {list?.length ? (
        <section class="panel" aria-label="Mis pistas">
          <ul class="tramo-list">
            {list.map((t) => (
              <li key={t.id}>
                <h3>{t.name}</h3>
                <p class="muted">{km(t.lengthM)} · {t.climbM} m de subida · {t.unpaved ? 'tierra' : 'asfalto'} · {new Date(t.date).toLocaleDateString('es-ES')}</p>
                <div class="actions">
                  <button onClick={() => onRedo(t)}>Rehacer</button>
                  <button onClick={() => void window.petrolTracks!.open(t.id)}>Abrir carpeta</button>
                  <button onClick={() => remove(t)}>Quitar</button>
                </div>
                <Notes notes={t.notes ?? []} />
              </li>
            ))}
          </ul>
        </section>
      ) : !error && <p class="muted">Aquí saldrán las pistas que generes.</p>}
      <RallyList />
    </>
  )
}

/** Los tramos propios que hay en AC Rally. */
function RallyList() {
  const [list, setList] = useState<{ id: string; name: string; km: number }[]>([])
  const [status, setStatus] = useState('')
  const load = () => window.petrolAcr?.list().then(setList, (e) => setStatus(reason(e)))
  useEffect(() => { void load() }, [])
  const remove = async (id: string, name: string) => {
    if (!confirm(`¿Quitar «${name}» de Assetto Corsa Rally?`)) return
    setStatus('Quitando…')
    setStatus(await window.petrolAcr!.remove(id).then(() => '', reason))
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
            <p class="muted">{km(t.km * 1000)}</p>
            <div class="actions"><button onClick={() => void remove(t.id, t.name)}>Quitar</button></div>
          </li>
        ))}
      </ul>
      {status && <p class="muted" role="status">{status}</p>}
    </section>
  )
}
