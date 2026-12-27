import { useEffect, useState } from 'preact/hooks'
import { getGroqKey } from '../../ai/key'
import { ask, assignButton, getRadio, onRadio, press, release, setRadio } from '../../telemetry/radio'
import { getWhisper, onWhisper } from '../../telemetry/whisper'
import { getCoach, onCoach, setCoach, unlockVoice } from '../../telemetry/coach'
import { Hear } from './Hear'
import { getIntents, getMisses, onIntents } from '../../telemetry/intent'

const TRY = ['¿Cómo va la carrera?', '¿A cuánto está el de delante?', '¿Me pilla el de detrás?', '¿Cuándo tengo que parar?', 'Si paro ahora, ¿dónde salgo?', '¿Cuánto me duran las gomas?', '¿Llego a meta?', '¿Tengo tráfico?', '¿Puedo ganar?', '¿Dónde pierdo tiempo?']
const LEARN = ['¿Dónde se frena en Monza?', '¿Qué es la transferencia de carga?', '¿Cómo sé si es fallo mío o del coche?', '¿Cómo se conduce un Hypercar?', '¿Qué motor lleva mi coche?', '¿Qué diferencia hay entre el 499P y el 963?', '¿Qué reglas tiene la Fórmula 1?', '¿Cómo pruebo un cambio de reglaje?', '¿Qué frecuencia de suspensión llevo?', '¿Cuándo tengo derecho a espacio por el interior?', '¿Cuántos metros necesito para frenar de 250 a 80?', '¿Qué es el diagrama G-G?', 'Más técnico']

const Questions = ({ list, busy }: { list: string[]; busy: boolean }) => <ul>{list.map((q) => <li key={q}><button type="button" disabled={busy} onClick={() => { unlockVoice(); void ask(q) }}>{q}</button></li>)}</ul>

/** Radio con el ingeniero: elige un botón del volante, mantenlo pulsado y habla. */
export function RadioPanel() {
  const [, tick] = useState(0)
  const onPc = !!window.petrolCoach
  useEffect(() => onRadio(() => tick((n) => n + 1)), [])
  useEffect(() => onWhisper(() => tick((n) => n + 1)), [])
  useEffect(() => onIntents(() => tick((n) => n + 1)), [])
  useEffect(() => onCoach(() => tick((n) => n + 1)), [])
  const [key, setKey] = useState<boolean>()
  useEffect(() => void getGroqKey().then((k) => setKey(!!k), () => undefined), [])
  const r = getRadio()
  const i = getIntents()
  const misses = getMisses()
  const w = getWhisper()
  const voz = w.status === 'ready' ? `Reconocimiento de voz: Whisper en tu PC (${w.device === 'gpu' ? 'tarjeta gráfica' : 'procesador, lento'}), listo.${w.lastMs ? ` Última frase: ${(w.lastMs / 1000).toFixed(1)} s.` : ''}` : w.status === 'loading' ? `Reconocimiento de voz: descargando el modelo (${w.percent} %). Hasta entonces uso el de Windows, que entiende peor.` : w.status === 'error' ? 'No pude descargar el modelo de voz: hace falta internet la primera vez. Uso el de Windows.' : 'Reconocimiento de voz: se abre al conducir o al hablar, y se cierra solo para dejar libre la tarjeta gráfica.'
  const label = r.state === 'listening' ? 'Te escucho…' : r.state === 'thinking' ? 'Pensando…' : 'Hablar con el ingeniero'
  const coach = getCoach()
  const comp = i.status === 'ready' ? 'Comprensión de preguntas: por significado, en tu PC, lista.' : i.status === 'loading' ? `Comprensión de preguntas: descargando el modelo (${i.percent} %). Hasta entonces entiende por palabras sueltas.` : i.status === 'error' ? 'No pude descargar el modelo de comprensión: hace falta internet la primera vez.' : ''
  const dot = (st: string) => (st === 'ready' ? 'ok' : st === 'loading' ? 'wait' : st === 'error' ? 'bad' : 'off')
  return (
    <div class="panel rd">
      <header class="rd-head">
        <div>
          <h2>Radio con el ingeniero</h2>
          <p class="muted">{coach.enabled ? 'Habla con tu ingeniero mientras conduces.' : 'Apagado en carrera. Si le preguntas desde aquí, te contesta.'}</p>
        </div>
        <label class="rd-switch" aria-label="Ingeniero activado">
          <input type="checkbox" role="switch" checked={coach.enabled} onChange={(e) => setCoach({ enabled: (e.currentTarget as HTMLInputElement).checked })} />
          <i aria-hidden="true" />
        </label>
      </header>

      <button type="button" class={`rd-talk ${r.state}`} disabled={!coach.enabled} onClick={unlockVoice} onPointerDown={press} onPointerUp={release} onPointerLeave={() => r.state === 'listening' && !r.toggle && release()}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
        <span>{label}</span>
      </button>

      <form class="rd-ask" onSubmit={(e) => { e.preventDefault(); const box = e.currentTarget.elements.namedItem('q') as HTMLInputElement, q = box.value.trim(); if (!q || r.state !== 'idle') return; unlockVoice(); void ask(q); box.value = '' }}>
        <input name="q" aria-label="Pregunta para el ingeniero" placeholder="Pregúntale lo que quieras" autocomplete="off" enterkeyhint="send" maxLength={300} />
        <button type="submit" disabled={r.state !== 'idle'}>Preguntar</button>
      </form>

      {(r.heard || r.answer) && (
        <div class="rd-chat" role="status">
          {r.heard && <p class="me">{r.heard}</p>}
          {r.answer && (
            <div class="eng">
              <p>{r.answer}</p>
              {r.source && <p class="muted">Fuente: <a href={r.source.url} target="_blank" rel="noopener">{r.source.name}</a></p>}
              <Hear text={r.answer} label="la respuesta" />
            </div>
          )}
        </div>
      )}

      <div class="rd-try">
        <h3>Prueba a preguntarle</h3>
        <Questions list={TRY} busy={r.state !== 'idle'} />
        <h3>Aprende con él</h3>
        <Questions list={LEARN} busy={r.state !== 'idle'} />
        <p class="muted">Dilo como te salga: por el puesto, el apellido, el dorsal o el coche. Y puedes repreguntar: «¿y el de detrás?».</p>
      </div>

      <ul class="rd-list">
        {onPc && <li>
          <span>Botón del volante</span>
          <b>{r.button ? `${r.button.name}, ${r.button.id}` : 'Sin elegir'}</b>
          <button type="button" onClick={assignButton} aria-pressed={r.assigning}>{r.assigning ? 'Pulsa ahora un botón…' : r.button ? 'Cambiar' : 'Elegir'}</button>
        </li>}
        <li>
          <span>Pulsar para hablar y volver a pulsar para enviar<small>{r.toggle ? 'Púlsalo para hablar y vuelve a pulsarlo para enviar.' : 'Mantenlo pulsado mientras hablas y suéltalo para enviar.'}</small></span>
          <label class="rd-switch" aria-label="Pulsar para empezar y volver a pulsar para enviar">
            <input type="checkbox" role="switch" checked={r.toggle} onChange={(e) => setRadio({ toggle: (e.currentTarget as HTMLInputElement).checked })} />
            <i aria-hidden="true" />
          </label>
        </li>
        <li>
          <span>Cómo te llama el ingeniero</span>
          <input class="rd-name" autocomplete="off" placeholder="Tu nombre" value={r.name} onInput={(e) => setRadio({ name: (e.currentTarget as HTMLInputElement).value })} />
        </li>
      </ul>

      <ul class="rd-status">
          {onPc && voz && <li class={dot(w.status)} role="status"><i aria-hidden="true" />{voz}</li>}
          {comp && <li class={dot(i.status)} role="status"><i aria-hidden="true" />{comp}</li>}
          {key !== undefined && <li class={key ? 'ok' : 'off'}><i aria-hidden="true" />{key ? 'Preguntas abiertas («¿cómo remonto?»): las piensa la IA con los datos de la carrera, sin nombres de pilotos.' : 'Preguntas abiertas («¿cómo remonto?»): añade tu clave gratis de Groq en Ajustes. Los datos de la carrera los contesta sin ella.'}</li>}
      </ul>
      {misses.length > 0 && (
        <details class="rd-misses">
          <summary>Lo último que no he sabido contestar ({misses.length})</summary>
          <ul>{misses.map((m) => <li key={m.said}>«{m.said}»{m.guess ? ` — lo más parecido: ${m.guess} (${Math.round((m.score ?? 0) * 100)} %)` : ''}</li>)}</ul>
        </details>
      )}
    </div>
  )
}
