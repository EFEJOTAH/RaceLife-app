import { useEffect, useState } from 'preact/hooks'

/** Fondo: una bandera a cuadros ondeando. Se para al perder el foco: no debe gastar gráfica mientras juegas. */
export function Backdrop() {
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    const pause = () => setPaused(true)
    const play = () => setPaused(false)
    addEventListener('blur', pause)
    addEventListener('focus', play)
    return () => { removeEventListener('blur', pause); removeEventListener('focus', play) }
  }, [])
  return (
    <div class={paused ? 'bg paused' : 'bg'} aria-hidden="true">
      <div class="bg-flag" />
    </div>
  )
}
