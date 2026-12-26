// Sesión: la carrera en directo, con el reloj, lo que tienes que hacer ahora, tu duelo, la torre de tiempos y tu coche.
import { useEffect, useRef, useState } from 'preact/hooks'
import { classOf } from '../../domain/results'
import { dec } from '../../lib/format'
import { telemetryAvailable } from '../../telemetry/bridge'
import { flagOf } from '../../telemetry/live'
import { lapper } from '../../telemetry/around'
import { adviceFor, settle, shortName, type Shown } from '../../telemetry/race'
import { useWakeLock } from '../shared/useWakeLock'
import { Duel } from './Duel'
import { MyCar } from './MyCar'
import { Near } from './Near'
import { Tower } from './Tower'
import { useWall } from './useWall'

/** Qué ondea: color, lo que se lee en grande y, en pequeño, los detalles. En las de peligro manda la orden: el color ya dice qué bandera es. */
const FLAGS: Record<string, [string, string, string, string]> = {
  formation: ['formation', 'Formación', 'Mantén tu posición', ''],
  start: ['formation', 'Salida', 'Atento al semáforo', ''],
  green: ['green', 'Pista libre', 'Bandera verde', ''],
  fcy: ['yellow', 'No adelantes', 'Bandera amarilla', 'En todo el circuito'],
  yellow: ['yellow', 'No adelantes', 'Bandera amarilla', 'Peligro en pista'],
  blue: ['blue', 'Deja pasar', 'Bandera azul', 'Llega uno más rápido'],
  white: ['formation', 'Blanca', 'Coche lento delante', ''],
  last: ['formation', 'Última vuelta', 'Bandera blanca', ''],
  black: ['black', 'A boxes', 'Bandera negra', ''],
  repair: ['repair', 'A boxes', 'Tienes una avería', 'Negra y naranja'],
  red: ['red', 'A boxes', 'Bandera roja', 'Sesión parada'],
  chequered: ['chequered', 'A cuadros', 'Sesión terminada', ''],
}
/** Lo que da cada juego: tabla, neumáticos de los demás y los tuyos. */
const SHOWS = [
  ['Le Mans Ultimate', 'Sí', 'Sí', 'Sí'], ['rFactor 2', 'Sí', 'Sí', 'Sí'], ['RaceRoom', 'Sí', 'Sí', 'Sí'],
  ['Automobilista 2', 'Sí', 'No', 'Sí'], ['iRacing', 'Sí', 'No', 'Al parar en boxes'],
]
/** Las que hay que ver sí o sí: caen sobre la pista, de borde a borde. */
const DANGER = ['yellow', 'red', 'blue', 'black', 'repair']
const CLEAR_MS = 4000
/** Al quitarse una bandera de peligro, unos segundos de verde: se puede volver a correr. */
function useCleared(danger: boolean, on: boolean): boolean {
  const [clear, setClear] = useState(false), was = useRef(false)
  useEffect(() => {
    const over = was.current && !danger && on
    was.current = danger
    setClear(over)
    if (!over) return
    const id = setTimeout(() => setClear(false), CLEAR_MS)
    return () => clearTimeout(id)
  }, [danger, on])
  return clear
}
const short = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',')
const clock = (s: number) => `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export function Live() {
  const { wall, problem } = useWall(), { live, on, car } = wall
  useWakeLock(on) // junto al volante no se puede apagar la pantalla
  // en carrera, la del líder, como en la tele; en prácticas y qualy cada uno va a lo suyo: la mía
  const lap = live?.cars.length ? (live.session?.race || live.kind === 'race' ? Math.max(...live.cars.map((c) => c.laps)) : live.cars.find((c) => c.me)?.laps ?? 0) + 1 : undefined
  const flag = FLAGS[(on && flagOf(live, car)) || '']
  const danger = !!flag && DANGER.includes(flag[0]), clear = useCleared(danger, on)
  // con la pista libre, en vez de decirlo en grande, lo que más te importa saber ahora
  const free = !flag || flag[0] === 'green', held = useRef<Shown | undefined>(undefined)
  held.current = on && free && !clear ? settle(held.current, adviceFor(wall), Date.now()) : undefined
  const tip = held.current?.shown
  const waved = clear && free ? FLAGS.green : flag, big = danger || (clear && free)
  const chaser = flag?.[0] === 'blue' ? lapper(wall.near?.behind ?? []) : undefined
  const me = live?.cars.find((c) => c.me), { rain = 0, wet = 0, cuts = 0, cutsMax = 0 } = live?.session ?? {}
  const extras = [live?.session?.yellow && on && flag?.[0] !== 'yellow' && 'Amarilla en otra zona', rain > 0 && `Lluvia ${rain} %`, wet > 0 && `Pista mojada ${wet} %`, cuts > 0 && cutsMax > 0 && `Límites ${short(cuts)}${cuts <= cutsMax ? ` de ${short(cutsMax)}` : ''}`].filter(Boolean)
  return (
    <section class={`live${big ? ` waving ${waved![0]}` : ''}`}>
      <header class={`live-head ${waved?.[0] ?? ''}`}>
        {live && (
          // como en la tele: el reloj y la vuelta, arriba a la izquierda, que es donde se mira
          <div class="clocks">
            {live.session && live.session.left >= 0 ? (
              <div class="clock"><small>{live.session.race ? 'Queda de carrera' : 'Queda de sesión'}</small><b>{live.session.race && wall.race.toGo === 0 ? 'Terminada' : live.session.race && live.session.left === 0 && (wall.race.toGo ?? 1) <= 1 ? 'Última vuelta' : clock(live.session.left)}</b></div>
            ) : live.session?.race && live.session.laps && lap !== undefined ? (
              <div class="clock"><small>Vueltas que quedan</small><b>{Math.max(0, live.session.laps - lap + 1)}</b></div>
            ) : null}
            {lap !== undefined && <div class="clock"><small>Vuelta</small><b>{wall.race.toGo === 0 ? lap - 1 : lap}{live.session?.race && live.session.laps ? <em>/{live.session.laps}</em> : null}</b></div>}
          </div>
        )}
        <div class="where">
          <div><h1>Sesión</h1>{live && (on ? <span class="onair">En directo</span> : problem === 'away' ? <small>Sin conexión con el PC</small> : <small>Guardada el {new Date(live.at).toLocaleString('es-ES', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</small>)}</div>
          {live && <b title={live.track}>{live.track || live.game}</b>}
          {live && <div>{extras.length ? extras.map((x) => <small class={`extra${x === 'Amarilla en otra zona' ? ' caution' : ''}`} key={x as string}>{x}</small>) : <><small>{live.game}</small>{tip && flag && <small class="clear">Pista libre</small>}</>}{live.session && extras.length < 2 && <><small>Aire {Math.round(live.session.air)} °C</small><small>Pista {Math.round(live.session.road)} °C</small></>}</div>}
        </div>
        {tip ? <div class={`advice ${tip.tone}`} role="status" key={tip.title.replace(/[\d.,:]+/g, '')}><b>{tip.title}</b><span>{tip.text}</span></div>
          : waved && (
            <div class="flag-call" role="alert" key={waved[1] + waved[2]} style={{ '--n': waved[1].length }}>
              <b>{waved[1]}</b>
              {chaser ? <p class={classOf(chaser.car.cls).key}><strong><i class="chip">{chaser.car.place || '–'}</i>{shortName(chaser.car.name)}</strong><span>{chaser.faster ? classOf(chaser.car.cls).label : 'Te dobla'}</span></p>
                : <p><strong>{waved[0] === 'chequered' && me?.place ? `Acabas ${me.place}º` : waved[2]}</strong>{waved[3] && <span>{waved[3]}</span>}</p>}
              {chaser && <em>{dec(-chaser.s!)}<small>s</small></em>}
            </div>
          )}
      </header>
      <i class="band" aria-hidden="true" />
      {!live && car && telemetryAvailable() && <MyCar wall={wall} />}
      {!live ? (
        <div class="waiting">
          {telemetryAvailable() ? (
            <>
              <h2>Entra en pista y aquí verás la carrera en directo</h2>
              <p>La torre de tiempos, las banderas, tus ruedas y la gasolina salen solas en cuanto el juego empieza a mandar datos.</p>
              <a class="cta" href="#/ajustes/juego">Configurar mi juego</a>
            </>
          ) : (
            <>
              <h2>{problem === undefined ? 'Entra en pista en el PC y la carrera saldrá aquí' : problem === 'away' ? 'No encuentro tu PC' : 'Pon el iPhone junto al volante'}</h2>
              <p>{problem === undefined ? 'Este iPhone ya está conectado. Déjalo a la vista: la pantalla no se apaga mientras corres.' : problem === 'away' ? 'Abre RaceLife en el PC y conecta los dos a la misma wifi. Lo sigo intentando.' : 'Verás la carrera en directo mientras juegas en el PC: tu duelo, la gasolina y las ruedas. Empareja el iPhone con el código que sale en el PC, en Ajustes, Copias y sincronización.'}</p>
              {problem === 'code' && <a class="cta" href="#/ajustes/datos">Escribir el código</a>}
            </>
          )}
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
          <Duel wall={wall} chaser={chaser} />
          {live.cars.length > 0 ? <div class="board"><Tower cars={live.cars} race={live.session?.race ?? false} view={wall.race} />{wall.near && me && <Near near={wall.near} me={me} />}</div> : <p class="muted">{live.game} no dice quién es cada coche: no hay tabla en directo.</p>}
          <aside class="side">
            <MyCar wall={wall} />
          </aside>
        </div>
      )}
    </section>
  )
}
