/** Descarga un fichero creado en la propia app. */
export function download(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Descarga un texto (CSV si no se dice otra cosa). */
export const downloadText = (name: string, text: string, type = 'text/csv;charset=utf-8') => download(name, new Blob([text], { type }))

/** Comparte el fichero (en el móvil, a Fotos o WhatsApp) y, si no se puede, lo descarga. */
export async function shareOrDownload(name: string, blob: Blob): Promise<void> {
  const file = new File([blob], name, { type: blob.type })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return
    }
  }
  download(name, blob)
}
