import { useEffect, useState } from 'preact/hooks'
import { getPhoto } from '../../db/repo'

/** La foto guardada como URL temporal; `cut` si es un recorte sin fondo. */
export function usePhotoUrl(photoId?: string): { url: string; cut: boolean } | undefined {
  const [url, setUrl] = useState<string>()
  const [cut, setCut] = useState(false)
  useEffect(() => {
    setUrl(undefined)
    if (!photoId) return
    let made: string | undefined
    let cancelled = false
    getPhoto(photoId).then((p) => {
      if (!p || cancelled) return
      made = URL.createObjectURL(new Blob([p.bytes], { type: p.mime }))
      setCut(p.mime === 'image/png') // un PNG suele ser un recorte sin fondo: se ve entero, sin recortarlo
      setUrl(made)
    })
    return () => {
      cancelled = true
      if (made) URL.revokeObjectURL(made)
    }
  }, [photoId])
  return url ? { url, cut } : undefined
}

export function PhotoThumb({ photoId, alt, cls }: { photoId?: string; alt: string; cls?: string }) {
  const photo = usePhotoUrl(photoId)
  return photo ? <img class={`${photo.cut ? 'thumb cut' : 'thumb'}${cls ? ` ${cls}` : ''}`} src={photo.url} alt={alt} decoding="async" /> : <div class="thumb empty">{!photoId && 'Sin foto'}</div>
}
