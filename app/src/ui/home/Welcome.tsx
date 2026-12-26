import { useMemo, useState } from 'preact/hooks'
import { telemetryAvailable } from '../../telemetry/bridge'
import { getMeta, setMeta } from '../../db/repo'
import { countryOptions, normalizeCountry } from '../../domain/countries'
import { GENDERS, getProfile, MAX_AGE, MAX_PROFILE_NAME, MIN_AGE, needsWelcome, saveProfile, type Gender } from '../../profile/profile'
import { useLive } from '../session/useLive'

// salida: con inscripción, primero cae el sello (0,45 s); luego la tablilla baja (0,3 s) y se apaga el banco
// (wel-out en grunge.css: espera --wel-hold y dura 0,3 s)
const leaveMs = (stamped: boolean) => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 320 : 580) + (stamped ? 450 : 0)

/** País del idioma del sistema («es-ES» → ES; «es» a secas → España); si no lo dice, ninguno. */
const localCountry = () => normalizeCountry(navigator.language.split('-')[1]) ?? (navigator.language.startsWith('es') ? 'ES' : '')

/**
 * Primera vez que se abre la app (al irse empieza el tutorial): una hoja de inscripción en una tablilla sobre el banco del taller,
 * con notas de copiloto y el cerco de un café. Lo que escribes sale a boli; al inscribirte cae un sello.
 * «Ahora no» lo pospone para siempre (se cambia en Ajustes o en Inicio).
 */
export function Welcome({ onDone }: { onDone: () => void }) {
  const state = useLive(async () => ({ profile: await getProfile(), skipped: !!(await getMeta<boolean>('welcomeDone')) }))
  const [name, setName] = useState('')
  const [birth, setBirth] = useState('')
  const [gender, setGender] = useState<Gender>()
  const [country, setCountry] = useState(localCountry)
  const [error, setError] = useState<string>()
  const [leaving, setLeaving] = useState<'saved' | 'skipped'>()
  const countries = useMemo(countryOptions, [])
  // al guardar el nombre ya no haría falta la bienvenida, pero se queda hasta terminar de irse
  if (!state || (!leaving && !needsWelcome(state.profile, state.skipped))) return null

  async function finish(save: boolean) {
    if (leaving) return
    setError(undefined)
    try {
      // se guarda antes de la animación: si falla, la hoja se queda y dice por qué
      if (save) {
        await saveProfile({ ...state!.profile, name, birth: birth || undefined, born: undefined, gender, country: country || undefined })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar.')
      return
    }
    setLeaving(save ? 'saved' : 'skipped')
    setTimeout(async () => {
      await setMeta('welcomeDone', true)
      setLeaving(undefined) // ya no hace falta: deja de pintarse (si no, quedaría invisible tapando la app)
      onDone()
    }, leaveMs(save))
  }

  return (
    <div class={`welcome${leaving ? ' leaving' : ''}${leaving === 'saved' ? ' stamped' : ''}`} role="dialog" aria-modal="true" aria-labelledby="welcome-title">
      <div class="wel-desk">
        <div class="wel-notes" aria-hidden="true">
          <span class="wel-tape" />
          <p class="wel-notes-title">TC 1 · Prueba <small>km 0,0</small></p>
          <p><b>0</b><Curve dir="l" />izq 4 larga</p>
          <p><b>100</b><Curve dir="r" />dcha 3 <span class="wel-box">no cortes</span></p>
          <p><b>50</b><Crest />cresta <span class="wel-ring">!!</span></p>
          <p><b>150</b><Curve dir="l" open />izq 5 abre</p>
          <p><b>70</b><Curve dir="r" tight /><s>dcha 3</s> dcha 2-</p>
          <p><b>80</b><Finish />meta</p>
        </div>
        <span class="wel-cup" aria-hidden="true" />
        <form class="wel-board" onSubmit={(e) => { e.preventDefault(); if (name.trim()) finish(true) }}>
          <span class="wel-clip" aria-hidden="true" />
          <div class="wel-sheet">
            <header class="wel-head">
              <img src={`${import.meta.env.BASE_URL}racelife-logo.png`} alt="RaceLife" width={800} height={164} />
              <span>Hoja de<br />inscripción</span>
            </header>
            <p class="wel-meta"><span>Temporada {new Date().getFullYear()}</span><span>Licencia novato</span></p>
            <h2 id="welcome-title">Datos del piloto</h2>
            <label class="wel-line">
              <span>Nombre</span>
              <input aria-label="Nombre del piloto" value={name} onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)} maxLength={MAX_PROFILE_NAME} autofocus autocomplete="nickname" enterKeyHint="next" required />
            </label>
            <div class="wel-row">
              <label class="wel-line wel-age">
                <span>Nació el</span>
                <input type="date" value={birth} autocomplete="bday" enterKeyHint="next"
                  min={`${new Date().getFullYear() - MAX_AGE}-01-01`} max={`${new Date().getFullYear() - MIN_AGE}-12-31`}
                  onInput={(e) => setBirth((e.currentTarget as HTMLInputElement).value)}
                  aria-label="Fecha de nacimiento" />
              </label>
              <fieldset class="wel-boxes">
                <legend>Género</legend>
                {GENDERS.map((g) => (
                  <label key={g.id}>
                    <input type="radio" name="wel-gender" value={g.id} checked={gender === g.id} onChange={() => setGender(g.id)} />
                    <i aria-hidden="true" />{g.label}
                  </label>
                ))}
              </fieldset>
            </div>
            <label class="wel-line">
              <span>Nacionalidad</span>
              <select aria-label="Nacionalidad" value={country} onChange={(e) => setCountry((e.currentTarget as HTMLSelectElement).value)}>
                <option value="">—</option>
                {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
              </select>
            </label>
            {error && <p class="notice bad" role="alert">{error}</p>}
            <button type="submit" class="wel-submit" disabled={!name.trim()}>Inscribirme</button>
            <button type="button" class="wel-skip" onClick={() => finish(false)}>Ahora no</button>
            <p class="wel-hint">Solo el nombre es obligatorio. Lo cambias cuando quieras en Ajustes.{!telemetryAvailable() && ' Si ya usas RaceLife en el PC, pulsa «Ahora no» y trae tus datos desde Ajustes.'}</p>
            <span class="wel-stamp" aria-hidden="true">Inscrito</span>
          </div>
        </form>
      </div>
    </div>
  )
}

/** Símbolos de la tramitación de copiloto, a boli: curva (con el sentido y lo cerrada que es), cresta y meta. */
export function Curve({ dir, open, tight }: { dir: 'l' | 'r'; open?: boolean; tight?: boolean }) {
  const d = tight ? 'M4 21 C5 9 9 4 13 4 C17 4 19 8 15 12' : open ? 'M5 21 C6 14 10 8 19 6' : 'M5 21 C6 12 11 6 19 5'
  const head = tight ? 'M12 9.5 L15 12.4 L17.6 9' : 'M15 2.6 L19.4 5.2 L15.6 8.6'
  return (
    <svg class="wel-sym" viewBox="0 0 24 24" style={dir === 'l' ? { transform: 'scaleX(-1)' } : undefined}>
      <path d={d} />
      <path d={head} />
    </svg>
  )
}
export function Crest() {
  return <svg class="wel-sym" viewBox="0 0 24 24"><path d="M2 18 C7 17.5 9 7 12 7 C15 7 17 17.5 22 18" /></svg>
}
export function Finish() {
  return <svg class="wel-sym" viewBox="0 0 24 24"><path d="M6 22 L6.4 3" /><path d="M6.4 3.5 C10 2 13 6 18.5 4 L18 12.5 C12.5 14.5 10 10.5 6.2 12" /></svg>
}
