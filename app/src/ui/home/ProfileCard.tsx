import { useEffect, useMemo, useState } from 'preact/hooks'
import { liveQuery } from 'dexie'
import { cropSquare, NO_ADJUST, type Adjust } from '../../lib/crop'
import { FRAME, PhotoAdjust } from '../garage/PhotoAdjust'
import { ageFromBirth, GENDERS, getProfile, MAX_AGE, MAX_PROFILE_NAME, MIN_AGE, saveProfile, type Gender, type Profile } from '../../profile/profile'
import { countryOptions } from '../../domain/countries'

export function useProfile() {
  const [profile, setProfile] = useState<Profile>()
  useEffect(() => {
    const sub = liveQuery(getProfile).subscribe({ next: setProfile, error: () => setProfile({}) })
    return () => sub.unsubscribe()
  }, [])
  return profile
}

/** Tu foto en la esquina de la tarjeta de XP; al tocarla se editan foto y nombre. */
export function ProfileBadge({ profile }: { profile: Profile }) {
  const [editing, setEditing] = useState(false)
  const photoUrl = useMemo(
    () => (profile.photo ? URL.createObjectURL(new Blob([profile.photo.bytes], { type: profile.photo.mime })) : undefined),
    [profile.photo],
  )
  useEffect(() => () => { if (photoUrl) URL.revokeObjectURL(photoUrl) }, [photoUrl])

  return (
    <>
      <button type="button" class="xp-me" aria-label="Editar tu foto y tu nombre" aria-expanded={editing} onClick={() => setEditing(!editing)}>
        {photoUrl ? <img src={photoUrl} alt="" /> : <span aria-hidden="true">{(profile.name ?? '?').slice(0, 1).toUpperCase()}</span>}
      </button>
      {editing && <ProfileEditor profile={profile} onDone={() => setEditing(false)} />}
    </>
  )
}

function ProfileEditor({ profile, onDone }: { profile: Profile; onDone: () => void }) {
  const [name, setName] = useState(profile.name ?? '')
  // undefined = conservar la foto, null = quitarla, File = sustituirla
  const [photo, setPhoto] = useState<File | null | undefined>(undefined)
  const [adjust, setAdjust] = useState<Adjust>(NO_ADJUST)
  const [touched, setTouched] = useState(false) // ¿se ha movido o ampliado la foto que ya estaba guardada?
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function save(e: Event) {
    e.preventDefault()
    setBusy(true)
    setError(undefined)
    try {
      const next: Profile = { ...profile, name: name.trim() || undefined, photo: undefined }
      if (photo instanceof File) next.photo = await cropSquare(photo, FRAME, adjust)
      else if (photo === undefined) {
        // la foto guardada solo se vuelve a recortar si se ha reajustado: así no pierde calidad sin querer
        next.photo = touched && profile.photo ? await cropSquare(new Blob([profile.photo.bytes], { type: profile.photo.mime }), FRAME, adjust) : profile.photo
      }
      await saveProfile(next)
      onDone()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el perfil.')
    } finally {
      setBusy(false)
    }
  }

  // Vista previa de la foto: la nueva si se ha elegido, la actual si se conserva, ninguna si se quita.
  const preview = useMemo(() => {
    if (photo === null) return undefined
    if (photo instanceof File) return URL.createObjectURL(photo)
    return profile.photo ? URL.createObjectURL(new Blob([profile.photo.bytes], { type: profile.photo.mime })) : undefined
  }, [photo, profile.photo])
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])
  const hasPhoto = photo !== null && (!!profile.photo || photo instanceof File)

  return (
    <form class="panel profile-edit" onSubmit={save} aria-label="Editar perfil">
      <h2>Tu perfil</h2>
      {error && <p class="notice bad" role="alert">{error}</p>}
      <div class="avatar-edit">
        {preview ? (
          <PhotoAdjust src={preview} adjust={adjust} onChange={(a) => { setAdjust(a); setTouched(true) }} />
        ) : (
          <div class="avatar empty" aria-hidden="true">{(name || '?').slice(0, 1).toUpperCase()}</div>
        )}
        <div class="avatar-actions">
          <label class="file-btn">
            {hasPhoto ? 'Cambiar foto' : 'Elegir foto'}
            <input type="file" accept="image/*" aria-label="Elegir foto de perfil" onChange={(e) => { setAdjust(NO_ADJUST); setTouched(false); setPhoto((e.currentTarget as HTMLInputElement).files?.[0] ?? undefined) }} />
          </label>
          {hasPhoto && <button type="button" onClick={() => setPhoto(null)}>Quitar foto</button>}
        </div>
      </div>
      <label class="field">Nombre
        <input value={name} maxLength={MAX_PROFILE_NAME} autocomplete="name" placeholder="¿Cómo te llamas?" onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)} />
      </label>
      <div class="actions">
        <button type="button" onClick={onDone} disabled={busy}>Cancelar</button>
        <button class="primary" type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
      </div>
    </form>
  )
}

/** En Ajustes: tus datos de piloto (nombre, edad, género y nacionalidad) sin tocar la foto. */
export function NamePanel() {
  const profile = useProfile()
  const [draft, setDraft] = useState<{ name: string; birth: string; gender?: Gender; country: string }>()
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>()
  const countries = useMemo(countryOptions, [])
  if (!profile) return null
  // perfiles antiguos solo tienen el año: se enseña el 1 de enero hasta que pongas tu fecha
  const saved = { name: profile.name ?? '', birth: profile.birth ?? (profile.born ? `${profile.born}-01-01` : ''), gender: profile.gender, country: profile.country ?? '' }
  const d = draft ?? saved
  const changed = d.name.trim() !== saved.name || d.birth !== saved.birth || d.gender !== saved.gender || d.country !== saved.country
  const edit = (patch: Partial<typeof d>) => { setDraft({ ...d, ...patch }); setMsg(undefined) }

  async function save(e: Event) {
    e.preventDefault()
    try {
      // la fecha solo se guarda si la has cambiado: un perfil antiguo (solo año) no se inventa un día
      const dates = d.birth === saved.birth ? { born: profile!.born, birth: profile!.birth } : { born: undefined, birth: d.birth || undefined }
      await saveProfile({ ...profile, name: d.name, ...dates, gender: d.gender, country: d.country || undefined })
      setDraft(undefined)
      setMsg({ ok: true, text: 'Datos guardados.' })
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'No se pudieron guardar tus datos.' })
    }
  }

  return (
    <form class="panel name-panel" onSubmit={save} aria-label="Tus datos de piloto">
      <h2>Tus datos de piloto</h2>
      <div class="name-row">
        <label class="field">Nombre
          <input value={d.name} maxLength={MAX_PROFILE_NAME} autocomplete="nickname" placeholder="¿Cómo te llamas?" onInput={(e) => edit({ name: (e.currentTarget as HTMLInputElement).value })} />
        </label>
        <label class="field name-age">Fecha de nacimiento
          <input type="date" value={d.birth} min={`${new Date().getFullYear() - MAX_AGE}-01-01`} max={`${new Date().getFullYear() - MIN_AGE}-12-31`} onInput={(e) => edit({ birth: (e.currentTarget as HTMLInputElement).value })} />
          {ageFromBirth(d.birth) !== undefined && <small class="muted">Tienes {ageFromBirth(d.birth)} años</small>}
        </label>
        <label class="field">Género
          <select value={d.gender ?? ''} onChange={(e) => edit({ gender: ((e.currentTarget as HTMLSelectElement).value || undefined) as Gender | undefined })}>
            <option value="">—</option>
            {GENDERS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
          </select>
        </label>
        <label class="field">Nacionalidad
          <select value={d.country} onChange={(e) => edit({ country: (e.currentTarget as HTMLSelectElement).value })}>
            <option value="">—</option>
            {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
          </select>
        </label>
        <button class="primary" type="submit" disabled={!d.name.trim() || !changed}>Guardar</button>
      </div>
      {msg && <p class={msg.ok ? 'notice ok' : 'notice bad'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
    </form>
  )
}
