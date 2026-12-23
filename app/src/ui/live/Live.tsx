// Sesión: la carrera en directo, con el reloj, la bandera, la torre de tiempos y tu coche.
import { useEffect, useState } from 'preact/hooks'
import { liveCar } from '../../telemetry/coach'
import { flagKey, shownSession, subscribeLive } from '../../telemetry/live'
import { MyCar } from './MyCar'
import { Tower } from './Tower'

/** Qué ondea (color, nombre) y qué tienes que hacer. */
const FLAGS: Record<string, [string, string, string]> = {
  formation: ['formation', 'Formación', 'Mantén tu posición'],
  start: ['formation', 'Salida', 'Atento al semáforo'],
  green: ['green', 'Bandera verde', 'Pista libre'],
  fcy: ['yellow', 'Amarilla', 'En todo el circuito: no adelantes'],
  yellow: ['yellow', 'Amarilla', 'Peligro en pista: no adelantes'],
  blue: ['blue', 'Bandera azul', 'Deja pasar al de detrás'],
  white: ['formation', 'Bandera blanca', 'Coche lento delante'],
  last: ['formation', 'Última vuelta', 'Bandera blanca'],
  black: ['black', 'Bandera negra', 'Entra en boxes'],
  repair: ['repair', 'Negra y naranja', 'Avería: entra en boxes'],
  red: ['red', 'Bandera roja', 'Sesión parada: reduce y a boxes'],
  chequered: ['chequered', 'A cuadros', 'Sesión terminada'],
}
/** Lo que da cada juego: tabla, neumáticos de los demás y los tuyos. */
const SHOWS = [
  ['Le Mans Ultimate', 'Sí', 'Sí', 'Sí'], ['rFactor 2', 'Sí', 'Sí', 'Sí'], ['RaceRoom', 'Sí', 'Sí', 'Sí'],
  ['Automobilista 2', 'Sí', 'No', 'Sí'], ['iRacing', 'Sí', 'No', 'Al parar en boxes'],
]
const clock = (s: number) => `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export function Live() {
  const [, setTick] = useState(0)
  useEffect(() => {
    const off = subscribeLive(() => setTick((n) => n + 1))
    const id = setInterval(() => setTick((n) => n + 1), 1000) // para darse cuenta de que han dejado de llegar datos
    return () => { off(); clearInterval(id) }
  }, [])
  const { data: live, on } = shownSession(Date.now())
  const lap = live?.cars.length ? Math.max(...live.cars.map((c) => c.laps)) + 1 : undefined
  const flag = FLAGS[flagKey((on ? live?.flag : undefined) ?? liveCar()?.flag, on ? live?.session?.phase : undefined) ?? '']
  return (
    <section class="live">
      <header class={`live-head ${flag?.[0] ?? ''}`}>
        {live && (
          // como en la tele: el reloj y la vuelta, arriba a la izquierda, que es donde se mira
          <div class="clocks">
            {live.session && live.session.left >= 0 ? (
              <div class="clock"><small>{live.session.race ? 'Queda de carrera' : 'Queda de sesión'}</small><b>{live.session.race && live.session.left === 0 ? 'Última vuelta' : clock(live.session.left)}</b></div>
            ) : live.session?.race && live.session.laps && lap !== undefined ? (
              <div class="clock"><small>Vueltas que quedan</small><b>{Math.max(0, live.session.laps - lap + 1)}</b></div>
            ) : null}
            {lap !== undefined && <div class="clock"><small>Vuelta</small><b>{lap}{live.session?.race && live.session.laps ? <em>/{live.session.laps}</em> : null}</b></div>}
          </div>
        )}
        <div class="where">
          <div><h1>Sesión</h1>{live && (on ? <span class="onair">En directo</span> : <small>Guardada el {new Date(live.at).toLocaleString('es-ES', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</small>)}</div>
          {live && <b>{live.track || live.game}</b>}
          {live && <div><small>{live.game}</small>{live.session && <><small>Aire {Math.round(live.session.air)} °C</small><small>Pista {Math.round(live.session.road)} °C</small></>}</div>}
        </div>
        {flag && <div class="flag-panel" role="status"><b>{flag[1]}</b><span>{flag[2]}</span></div>}
      </header>
      {!live && liveCar() && <MyCar />}
      {!live ? (
        <div class="waiting">
          <h2>Entra en pista y aquí verás la carrera en directo</h2>
          <p>La torre de tiempos, las banderas, tus ruedas y la gasolina salen solas en cuanto el juego empieza a mandar datos.</p>
          <a class="cta" href="#/ajustes/juego">Configurar mi juego</a>
          <div class="shows">
            <table>
              <thead><tr><th>Juego</th><th>Tabla de tiempos</th><th>Neumáticos de rivales</th><th>Tus ruedas</th></tr></thead>
              <tbody>
                {SHOWS.map(([game, ...cells]) => <tr key={game}><td><b>{game}</b></td>{cells.map((c, i) => <td key={i} class={c === 'Sí' ? 'yes' : c === 'No' ? 'no' : ''}>{c}</td>)}</tr>)}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div class="live-grid">
          {live.cars.length > 0 ? <Tower cars={live.cars} race={live.session?.race ?? false} /> : <p class="muted">{live.game} no dice quién es cada coche: no hay tabla en directo.</p>}
          <aside class="side">
            <MyCar />
          </aside>
        </div>
      )}
    </section>
  )
}
