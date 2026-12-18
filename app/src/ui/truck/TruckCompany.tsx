// Tu empresa: datos, metas y muro.
import { useState } from 'preact/hooks'
import { localDate, totals, type Delivery } from '../../truck/logbook'
import { dist, num } from '../../truck/units'
import { saveSettings, type Company, type Post, type Prefs, type TruckSettings } from '../../truck/store'
import { Progress, smallImage } from './truckShared'

interface Props { list: Delivery[]; settings: TruckSettings; prefs: Prefs }

/** Barras de las metas de distancia de la empresa. */
export function Goals({ list, settings, prefs }: Props) {
  const today = localDate(Date.now())
  const month = list.filter((d) => d.date.startsWith(today.slice(0, 7)))
  const c = settings.company
  const goals: [string, number, Delivery[]][] = [
    ['Meta del mes', c.monthKm, month],
    ['Meta del mes en ETS2', c.monthEts2 ?? 0, month.filter((d) => d.game === 'ETS2')],
    ['Meta del mes en ATS', c.monthAts ?? 0, month.filter((d) => d.game === 'ATS')],
    ['Meta del mes en World of Trucks', c.monthWot ?? 0, month.filter((d) => d.category === 'wot')],
    ['Meta del año', c.yearKm, list.filter((d) => d.date.startsWith(today.slice(0, 4)))],
  ]
  return (
    <>
      {goals.filter(([, goal]) => goal > 0).map(([label, goal, rows]) => {
        const km = totals(rows).km
        return <Progress key={label} label={label} detail={`${dist(km, prefs.units)} de ${dist(goal, prefs.units)}`} value={km} max={goal} />
      })}
    </>
  )
}

type TextKey = 'name' | 'about' | 'rules' | 'founded' | 'country'
type GoalKey = 'monthKm' | 'yearKm' | 'monthEts2' | 'monthAts' | 'monthWot'
const GOALS: [GoalKey, string][] = [
  ['monthKm', 'Meta mensual (km)'], ['yearKm', 'Meta anual (km)'], ['monthEts2', 'Meta mensual en ETS2 (km)'], ['monthAts', 'Meta mensual en ATS (km)'], ['monthWot', 'Meta mensual en World of Trucks (km)'],
]
export function TruckCompany({ list, settings, prefs }: Props) {
  const c = settings.company
  const t = totals(list)
  const [error, setError] = useState('')
  const set = (patch: Partial<Company>) => void saveSettings((s) => ({ company: { ...s.company, ...patch } }))
  const picture = async (files: FileList | null, use: (data: string) => void) => {
    const file = files?.[0]
    if (!file) return
    try {
      use(await smallImage(file))
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const field = (label: string, key: TextKey, type: 'text' | 'date' = 'text') => (
    <label>
      {label}
      {key === 'about' || key === 'rules' ? (
        <textarea rows={3} value={c[key]} onChange={(e) => set({ [key]: e.currentTarget.value })} />
      ) : (
        <input type={type as 'text'} value={c[key] ?? ''} onChange={(e) => set({ [key]: e.currentTarget.value })} />
      )}
    </label>
  )
  return (
    <>
      <section class="panel" aria-label="Mi empresa">
        {c.logo && <img class="truck-logo" src={c.logo} alt="Logotipo de la empresa" />}
        <h2>{c.name || 'Mi empresa'}</h2>
        <p class="muted">{dist(t.km, prefs.units)} · {num(t.count)} entregas{c.country ? ` · ${c.country}` : ''}{c.founded ? ` · desde el ${new Date(`${c.founded}T12:00`).toLocaleDateString('es-ES')}` : ''}</p>
        <Goals list={list} settings={settings} prefs={prefs} />
        {field('Nombre', 'name')}
        {field('País', 'country')}
        {field('Fundada el', 'founded', 'date')}
        {field('Descripción', 'about')}
        {field('Normas', 'rules')}
        <label>
          Logotipo
          <input type="file" accept="image/*" onChange={(e) => void picture(e.currentTarget.files, (logo) => set({ logo }))} />
        </label>
        {c.logo && <div class="actions"><button onClick={() => set({ logo: undefined })}>Quitar logotipo</button></div>}
        {GOALS.map(([key, label]) => (
          <label key={key}>
            {label}
            <input type="number" min={0} value={c[key] || ''} onChange={(e) => set({ [key]: Math.max(0, Number(e.currentTarget.value) || 0) })} />
          </label>
        ))}
        {error && <p class="notice bad" role="alert">{error}</p>}
      </section>
      <Wall posts={settings.posts ?? []} picture={picture} />
    </>
  )
}

function Wall({ posts, picture }: { posts: Post[]; picture: (files: FileList | null, use: (data: string) => void) => Promise<void> }) {
  const [text, setText] = useState('')
  const [image, setImage] = useState('')
  const change = (next: (list: Post[]) => Post[]) => void saveSettings((s) => ({ posts: next(s.posts ?? []) }))
  const add = (e: Event) => {
    e.preventDefault()
    if (!text.trim() && !image) return
    change((l) => [{ id: crypto.randomUUID(), at: Date.now(), text: text.trim(), ...(image ? { image } : {}) }, ...l])
    setText('')
    setImage('')
  }
  return (
    <section class="panel" aria-label="Muro">
      <h2>Muro</h2>
      <form onSubmit={add}>
        <label>
          Publicación
          <textarea rows={3} value={text} onInput={(e) => setText(e.currentTarget.value)} />
        </label>
        <label>
          Foto (opcional)
          <input type="file" accept="image/*" onChange={(e) => { const input = e.currentTarget; void picture(input.files, setImage).then(() => (input.value = '')) }} />
        </label>
        {image && <img class="truck-post-img" src={image} alt="Foto que vas a publicar" />}
        <div class="actions"><button class="primary" type="submit">Publicar</button></div>
      </form>
      {[...posts].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.at - a.at).map((p) => (
        <article class="truck-convoy" key={p.id}>
          <p class="muted">{new Date(p.at).toLocaleString('es-ES')}{p.pinned ? ' · fijada' : ''}</p>
          {p.text && <p class="truck-text">{p.text}</p>}
          {p.image && <img class="truck-post-img" src={p.image} alt="Foto de la publicación" />}
          <div class="actions">
            <button aria-pressed={!!p.pinned} onClick={() => change((l) => l.map((x) => (x.id === p.id ? { ...x, pinned: !x.pinned } : x)))}>{p.pinned ? 'Soltar' : 'Fijar'}</button>
            <button onClick={() => { if (confirm('¿Borrar esta publicación?')) change((l) => l.filter((x) => x.id !== p.id)) }}>Borrar</button>
          </div>
        </article>
      ))}
    </section>
  )
}
