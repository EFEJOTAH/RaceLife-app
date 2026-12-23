import { useState } from 'preact/hooks'
import { getMeta, setMeta } from '../../db/repo'
import { GAMES } from '../../mods/games'
import { SITES_KEY, cleanSiteUrl, siteName, type ModSite } from '../../mods/sites'
import { CoverPicker, GameArt, GameCover } from '../shared/GameArt'
import { InstallBox } from './InstallBox'
import { useLive } from '../session/useLive'
import type { GameId } from '../../mods/types'

declare global {
  interface Window {
    /** Solo en la app de Windows: abre la carpeta de mods (o deja elegirla a mano) y devuelve su ruta, o null si no hay. */
    petrolMods?: { open(id: GameId): Promise<string | null>; pick(id: GameId): Promise<string | null> }
  }
}

/** Guía de instalación de mods de cada juego y las webs de mods que añade el usuario. No descarga nada: abre la web. */
export function Mods() {
  const [gameId, setGameId] = useState<GameId>(GAMES[0].id)
  const game = GAMES.find((g) => g.id === gameId) ?? GAMES[0]
  const allSites = useLive(async () => (await getMeta<ModSite[]>(SITES_KEY)) ?? [])
  const sites = (allSites ?? []).filter((s) => s.gameId === game.id)
  const [siteName_, setSiteName] = useState('')
  const [siteUrl, setSiteUrl] = useState('')
  const [siteError, setSiteError] = useState<string>()
  const addSite = async (e: Event) => {
    e.preventDefault()
    const url = cleanSiteUrl(siteUrl)
    if (!url) return setSiteError('Esa dirección no es válida. Escribe una web, por ejemplo beamng.com/resources.')
    const list = (await getMeta<ModSite[]>(SITES_KEY)) ?? []
    if (list.some((s) => s.gameId === game.id && s.url === url)) return setSiteError('Esa web ya está en la lista.')
    await setMeta(SITES_KEY, [...list, { id: crypto.randomUUID(), gameId: game.id, name: siteName_.trim(), url }])
    setSiteName('')
    setSiteUrl('')
    setSiteError(undefined)
  }
  const removeSite = async (id: string) => {
    const list = (await getMeta<ModSite[]>(SITES_KEY)) ?? []
    await setMeta(SITES_KEY, list.filter((s) => s.id !== id))
  }
  const [folder, setFolder] = useState<{ id: GameId; text: string; failed: boolean }>()
  const openFolder = async () => {
    const dir = await window.petrolMods!.open(game.id).catch(() => null)
    setFolder({ id: game.id, failed: !dir, text: dir ? `Abierta: ${dir}` : 'No encuentro la carpeta. Abre el juego una vez para que la cree, o elígela tú.' })
  }
  const pickFolder = async () => {
    const dir = await window.petrolMods!.pick(game.id).catch(() => null)
    // cancelar el diálogo no cambia nada
    if (dir) setFolder({ id: game.id, failed: false, text: `Abierta: ${dir}. A partir de ahora se abrirá esta.` })
  }

  return (
    <section class="mods">
      <h1>Mods</h1>
      <div class="mod-shelf" role="group" aria-label="Juego">
        {GAMES.map((g) => (
          <button key={g.id} type="button" class="game-case" aria-label={g.name} aria-pressed={g.id === game.id} onClick={() => setGameId(g.id)}>
            <GameCover name={g.name} />
          </button>
        ))}
      </div>

      <section class="mod-game" aria-label={game.name} key={game.id}>
        <header>
          <GameArt name={game.name} kind="fondo" />
          <CoverPicker name={game.name} />
        </header>
        <div>
          <h2>{game.name}</h2>
          <p>{game.supportNote}</p>
          {window.petrolMods && (
            <div class="actions">
              <button type="button" class="primary" onClick={() => void openFolder()}>Abrir carpeta de mods</button>
              <button type="button" onClick={() => void pickFolder()}>{folder?.id === game.id && folder.failed ? 'Elegir carpeta' : 'Cambiar carpeta'}</button>
            </div>
          )}
          {folder?.id === game.id && <p class={folder.failed ? 'notice bad' : ''} role="status">{folder.text}</p>}
        </div>
      </section>

      <div class="mod-cols">
      <section class="sheet mod-guide" aria-labelledby="mod-guide-title">
        <h2 id="mod-guide-title">Cómo se instala</h2>
        <ol>{game.steps.map((s) => <li key={s}>{s}</li>)}</ol>
        {game.notices.map((n) => <p key={n}>{n}</p>)}
      </section>
      <div>
      <InstallBox key={game.id} game={game} />

      <section class="panel mod-sites" aria-labelledby="mod-sites-title">
        <h2 id="mod-sites-title">Tus webs de mods</h2>
        {allSites && sites.length === 0 && <p class="muted">Aún no has añadido ninguna web para {game.name}.</p>}
        {sites.length > 0 && (
          <ul class="mod-site-list">
            {sites.map((s) => (
              <li key={s.id}>
                <div>
                  <b>{siteName(s)}</b>
                  <small class="muted">{s.url}</small>
                </div>
                <a class="button primary" href={s.url} target="_blank" rel="noopener noreferrer">Abrir sitio</a>
                <button type="button" onClick={() => void removeSite(s.id)} aria-label={`Quitar ${siteName(s)}`}>Quitar</button>
              </li>
            ))}
          </ul>
        )}
        <form class="form mod-site-form" onSubmit={(e) => void addSite(e)}>
          <label>Nombre (opcional)
            <input value={siteName_} onInput={(e) => setSiteName(e.currentTarget.value)} maxLength={60} placeholder="Ej.: Repositorio de BeamNG" />
          </label>
          <label>Dirección
            <input value={siteUrl} onInput={(e) => setSiteUrl(e.currentTarget.value)} inputMode="url" autocomplete="url" placeholder="https://…" required />
          </label>
          {siteError && <p class="notice bad" role="alert">{siteError}</p>}
          <div class="actions">
            <button type="submit" class="primary" disabled={!siteUrl.trim()}>Añadir web</button>
          </div>
        </form>
      </section>
      </div>
      </div>
    </section>
  )
}
