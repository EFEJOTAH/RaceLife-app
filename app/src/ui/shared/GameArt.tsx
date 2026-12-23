import type { ComponentChildren } from 'preact'
import { useEffect, useMemo, useState } from 'preact/hooks'
import { db } from '../../db/db'
import { getMeta, setMeta } from '../../db/repo'
import { resizePhoto } from '../../lib/image'
import { useLive } from '../session/useLive'

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
const key = (name: string) => `caratula:${slug(name)}`

/** La URL de la carátula propia; null si no hay, undefined mientras se mira. Cada juego, su componente (con `key`). */
function useCover(name: string): string | null | undefined {
  const saved = useLive(async () => ({ photo: await getMeta<{ bytes: ArrayBuffer; mime: string }>(key(name)) }))
  const photo = saved?.photo
  const url = useMemo(() => (photo ? URL.createObjectURL(new Blob([photo.bytes], { type: photo.mime })) : undefined), [photo])
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  return saved ? (url ?? null) : undefined
}

/** La carátula o el fondo de un juego, de los que guarda Steam en este PC (desktop/covers.cjs). Si no está (sin Steam, en el móvil), sale lo de dentro. */
export function GameArt({ name, kind, children }: { name: string; kind: 'portada' | 'fondo'; children?: ComponentChildren }) {
  const [missing, setMissing] = useState<string>()
  const src = `${import.meta.env.BASE_URL}juegos/${slug(name)}/${kind}`
  if (missing === src) return <>{children}</>
  return <img class={`game-${kind}`} src={src} alt="" decoding="async" onError={() => setMissing(src)} />
}

/** La carátula de un juego: la tuya, la de Steam o, si no hay ninguna, su nombre. */
export function GameCover({ name }: { name: string }) {
  const mine = useCover(name)
  if (mine === undefined) return null
  return mine ? <img class="game-portada" src={mine} alt="" /> : <GameArt name={name} kind="portada"><b>{name}</b></GameArt>
}

/** Poner una carátula propia (se guarda en este dispositivo) o volver a la original. */
export function CoverPicker({ name }: { name: string }) {
  const mine = useCover(name)
  const [error, setError] = useState<string>()
  const choose = async (input: HTMLInputElement) => {
    const file = input.files?.[0]
    if (!file) return
    setError(undefined)
    try {
      await setMeta(key(name), await resizePhoto(file, 900))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar la carátula.')
    } finally {
      input.value = '' // para poder elegir otra vez la misma
    }
  }
  return (
    <div class="cover-picker">
      <label class="file-btn">Cambiar carátula
        <input type="file" accept="image/*" onChange={(e) => void choose(e.currentTarget)} />
      </label>
      {mine && <button type="button" onClick={() => void db.meta.delete(key(name))}>Volver a la original</button>}
      {error && <p class="notice bad" role="alert">{error}</p>}
    </div>
  )
}
