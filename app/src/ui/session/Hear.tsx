import { useEffect, useRef, useState } from 'preact/hooks'
import { hush, tell, unlockVoice } from '../../telemetry/coach'

/** Escuchar una indicación del coach. Una pulsación la dice, otra la para; si la corta la radio u otra indicación, el botón vuelve solo. */
export function Hear({ text, label }: { text: string | string[]; /** qué se escucha, para el lector de pantalla */ label: string }) {
  const [on, setOn] = useState(false)
  const run = useRef(0)
  const stop = () => { run.current++; hush(); setOn(false) }
  const parts = Array.isArray(text) ? text : [text]
  const said = parts.join('\n')
  // si cambia lo que cuenta (otra curva) o se cierra la pantalla mientras habla, se calla
  const talking = useRef(false)
  talking.current = on
  useEffect(() => () => { if (talking.current) stop() }, [said])
  const say = (i: number, mine: number) => {
    if (mine !== run.current) return
    if (i === parts.length) return setOn(false)
    tell(parts[i], () => say(i + 1, mine), () => { if (mine === run.current) setOn(false) })
  }
  const start = () => { unlockVoice(); setOn(true); say(0, ++run.current) }
  return (
    <button type="button" class="hear" aria-label={`${on ? 'Parar' : 'Escuchar'}: ${label}`} onClick={() => (on ? stop() : start())}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={on ? 'M7 6h3v12H7zM14 6h3v12h-3z' : 'M4 9.5v5h3.5L12 19V5L7.5 9.5zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11'} /></svg>
      {on ? 'Parar' : 'Escuchar'}
    </button>
  )
}
