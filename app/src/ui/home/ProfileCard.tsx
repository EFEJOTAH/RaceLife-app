import { useEffect, useMemo, useState } from 'preact/hooks'
import { liveQuery } from 'dexie'
import { cropSquare, NO_ADJUST, type Adjust } from '../../lib/crop'
import { FRAME, PhotoAdjust } from '../garage/PhotoAdjust'
import { ageFromBirth, GENDERS, getProfile, MAX_AGE, MAX_PROFILE_NAME, MIN_AGE, saveProfile, type Gender, type Profile } from '../../profile/profile'
import { countryOptions } from '../../domain/countries'
import { Flag } from '../shared/Flag'
import { Notice } from '../shared/Notice'

export function useProfile() {
  const [profile, setProfile] = useState<Profile>()
  useEffect(() => {
    const sub = liveQuery(getProfile).subscribe({ next: setProfile, error: () => setProfile({}) })
    return () => sub.unsubscribe()
  }, [])
  return profile
}

function usePhotoOf({ photo }: Profile): string | undefined {
  const url = useMemo(() => (photo ? URL.createObjectURL(new Blob([photo.bytes], { type: photo.mime })) : undefined), [photo])
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  return url
}

/** Tu foto en la esquina de la tarjeta de XP; al tocarla se editan foto y nombre. */
/** Sin foto, el retrato es un piloto con el casco puesto. */
function HelmetPortrait() {
  return (
    <svg viewBox="0 0 112 132" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs>
        <radialGradient id="hp-wall" cx="50%" cy="34%" r="75%"><stop offset="0" stop-color="#3d8ea1" /><stop offset="1" stop-color="#062a3a" /></radialGradient>
        <radialGradient id="hp-shell" cx="34%" cy="16%" r="95%"><stop offset="0" stop-color="#fff" /><stop offset="0.45" stop-color="#d9dad6" /><stop offset="1" stop-color="#6d7276" /></radialGradient>
        <linearGradient id="hp-visor" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2a3338" /><stop offset="0.5" stop-color="#07090b" /><stop offset="1" stop-color="#1c2a30" /></linearGradient>
        <linearGradient id="hp-suit" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#26282c" /><stop offset="1" stop-color="#0c0d0f" /></linearGradient>
        <clipPath id="hp-cut"><path d="M56 18C30 18 19 38 19 62C19 74 20 84 23 92C26 101 36 107 56 107S86 101 89 92C92 84 93 74 93 62C93 38 82 18 56 18Z" /></clipPath>
      </defs>
      <rect width="112" height="132" fill="url(#hp-wall)" />
      <path d="M-4 134C-2 112 12 105 30 101L56 108L82 101C100 105 114 112 116 134Z" fill="url(#hp-suit)" />
      <path d="M20 103L33 134H45L33 100ZM92 103L79 134H67L79 100Z" fill="var(--lime)" />
      <ellipse cx="56" cy="104" rx="29" ry="8" fill="#000" opacity="0.55" />
      <g clip-path="url(#hp-cut)">
        <rect x="16" y="14" width="80" height="96" fill="url(#hp-shell)" />
        <path d="M46 14H66L63 50H49Z" fill="var(--lime)" />
        <path d="M43.500 14H45L48 50H46ZM67 14H68.500L66 50H64Z" fill="#15171a" />
        <path d="M14 82L36 88L42 110H14ZM98 82L76 88L70 110H98Z" fill="var(--lime)" />
        <path d="M14 48C30 43 82 43 98 48V74C84 81 28 81 14 74Z" fill="#111315" />
        <path d="M19 51C34 47 78 47 93 51V71C80 77 32 77 19 71Z" fill="url(#hp-visor)" />
        <path d="M22 53C32 50.500 44 49.500 54 49.500L42 74C34 73.500 27 72 22 70.500Z" fill="#fff" opacity="0.16" />
        <path d="M60 49.500L66 49.700L54 74.800L48 74.500Z" fill="#fff" opacity="0.10" />
        <path d="M45 88H67L64 97H48Z" fill="#111315" />
        <path d="M47 90.500H65M48 93H64M49 95.300H63" stroke="#4a4f54" stroke-width="0.9" />
        <path d="M84 24C92 36 94 60 88 98L100 98V20Z" fill="#000" opacity="0.28" />
      </g>
      <circle cx="21" cy="62" r="4" fill="#2b2e32" /><circle cx="91" cy="62" r="4" fill="#1a1c1f" />
    </svg>
  )
}

export function ProfileBadge({ profile }: { profile: Profile }) {
  const [editing, setEditing] = useState(false)
  const photoUrl = usePhotoOf(profile)

  return (
    <>
      <button type="button" class="xp-me" aria-label="Editar tu foto y tu nombre" aria-expanded={editing} onClick={() => setEditing(!editing)}>
        {photoUrl ? <img src={photoUrl} alt="" /> : <HelmetPortrait />}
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

/** La credencial de piloto que cuelga en Ajustes: cambia mientras escribes y con los colores que elijas. */
function Pass({ photo, name, age, country }: { photo?: string; name: string; age?: number; country?: { code: string; name: string } }) {
  return (
    <figure class="cred" aria-label="Tu credencial de piloto">
      <div>
        <p class="cred-top">RaceLife</p>
        {photo ? <img class="cred-photo" src={photo} alt="" /> : <span class="cred-photo" aria-hidden="true">{(name || '?').slice(0, 1).toUpperCase()}</span>}
        <p class="cred-name">{name || 'Sin nombre'}</p>
        <p class="cred-facts">{country && <><Flag code={country.code} />{country.name}</>}{age !== undefined && <span>{age} años</span>}</p>
        <p class="cred-role">Piloto</p>
      </div>
    </figure>
  )
}

/** En Ajustes: tus datos de piloto (nombre, edad, género y nacionalidad) sin tocar la foto. */
export function NamePanel() {
  const profile = useProfile()
  const [draft, setDraft] = useState<{ name: string; birth: string; gender?: Gender; country: string }>()
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>()
  const countries = useMemo(countryOptions, [])
  const photo = usePhotoOf(profile ?? {})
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
    <>
    <Pass photo={photo} name={d.name.trim()} age={ageFromBirth(d.birth)} country={countries.find((c) => c.code === d.country)} />
    <form class="panel name-panel" onSubmit={save} aria-label="Tus datos de piloto">
      <h2>Tus datos de piloto</h2>
      <div class="name-row">
        <label class="field">Nombre
          <input value={d.name} maxLength={MAX_PROFILE_NAME} autocomplete="nickname" placeholder="¿Cómo te llamas?" onInput={(e) => edit({ name: (e.currentTarget as HTMLInputElement).value })} />
        </label>
        <label class="field name-age">Fecha de nacimiento
          <input type="date" value={d.birth} min={`${new Date().getFullYear() - MAX_AGE}-01-01`} max={`${new Date().getFullYear() - MIN_AGE}-12-31`} onInput={(e) => edit({ birth: (e.currentTarget as HTMLInputElement).value })} />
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
      <Notice msg={msg} />
    </form>
    </>
  )
}
