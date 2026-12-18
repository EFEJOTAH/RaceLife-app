import { useEffect, useState } from 'preact/hooks'
import { normalizeCountry } from '../../domain/countries'
import { getFlag } from '../../lib/flags'

/** Bandera PNG del país (código de 2 letras). Se descarga una vez y se guarda en el dispositivo; sin red ni código no pinta nada. */
export function Flag({ code }: { code?: string }) {
  const [url, setUrl] = useState<string>()
  const c = normalizeCountry(code)

  useEffect(() => {
    setUrl(undefined)
    if (!c) return
    let made: string | undefined
    let cancelled = false
    getFlag(c).then((f) => {
      if (!f || cancelled) return
      made = URL.createObjectURL(new Blob([f.bytes], { type: f.mime }))
      setUrl(made)
    })
    return () => {
      cancelled = true
      if (made) URL.revokeObjectURL(made)
    }
  }, [c])

  return url ? <img class="flag" src={url} alt={c ?? ""} title={c ?? ""} width="24" height="16" /> : null
}
