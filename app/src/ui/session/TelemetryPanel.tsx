import { useEffect, useState } from 'preact/hooks'
import { fmtLapTime } from '../../domain/lapTime'
import { getMeta } from '../../db/repo'
import { receiving, SYNC_GAMES, watchSync, type SyncGame } from '../../telemetry/sync'
import { useSync } from '../shared/SyncGuide'
import { getTelemetryStatus, onTelemetryStatus, saveGt7Ip, telemetryAvailable } from '../../telemetry/bridge'

function SyncRow({ game }: { game: SyncGame }) {
  const { busy, result, run, dialog } = useSync()
  const live = receiving(game.name)
  return (
    <li>
      <span class="sync-name">{game.name}</span>
      <button type="button" disabled={busy} onClick={() => void run(game)} aria-label={`Sincronizar ${game.name}`}>{busy ? 'Probando…' : 'Sincronizar'}</button>
      <span class={`sync-state${live || result?.ok ? ' ok' : ''}`} role="status">
        {live ? '● Recibiendo datos' : busy ? '○ Conectando…' : result ? `○ ${result.text}` : '○ Sin datos'}
      </span>
      {dialog}
    </li>
  )
}

function SyncList() {
  const [, tick] = useState(0)
  useEffect(() => {
    watchSync()
    const t = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [])
  return (
    <>
      <details class="sync-box"><summary>Simuladores</summary>
      <ul class="sync-games">{SYNC_GAMES.map((g) => <SyncRow key={g.name} game={g} />)}</ul></details>
    </>
  )
}

/** Estado de la telemetría automática (solo en la app de Windows). */
export function TelemetryPanel() {
  const [s, setS] = useState(getTelemetryStatus())
  useEffect(() => onTelemetryStatus(setS), [])
  const [ip, setIp] = useState<string>()
  useEffect(() => { void getMeta<string>('gt7Ip').then((v) => setIp(v ?? '')) }, [])

  if (!telemetryAvailable()) {
    return (
      <div class="panel">
        <h2>Telemetría</h2>
        <p class="muted">Solo funciona en la app de Windows: ahí se conecta sola a Assetto Corsa, Competizione, Rally, Richard Burns Rally y Gran Turismo 7 y guarda cada vuelta.</p>
      </div>
    )
  }
  const evo = s.game === 'Assetto Corsa EVO'
  return (
    <div class="panel">
      <h2>Telemetría</h2>
      <p>{s.game ? <>Juego detectado: <strong>{s.game}</strong></> : 'Esperando a que abras un simulador…'}</p>
      {evo && <p class="notice">AC EVO usa otro formato de datos que todavía no está soportado: se detecta, pero no se guardan sus vueltas.</p>}
      {s.car && <p class="muted">{s.car}{s.track ? ` · ${s.track}` : ''}</p>}
      <p class="muted">
        Vueltas guardadas en esta sesión: {s.recorded}
        {s.lastLapMs ? ` · última ${fmtLapTime(s.lastLapMs)}` : ''}
      </p>
      {s.abandoned > 0 && <p class="muted">Tramos abandonados o reiniciados guardados: {s.abandoned}</p>}
      {s.kmh !== undefined && <p class="muted">Velocidad ahora: {s.kmh} km/h</p>}
      {s.distanceKm > 0 && (
        <p class="muted">Recorrido en esta sesión: {s.distanceKm.toFixed(1)} km{s.avgKmh ? ` · velocidad media ${s.avgKmh.toFixed(0)} km/h` : ''}</p>
      )}
      {s.stageNote && <p class="muted">{s.stageNote}</p>}
      {s.error && <p class="notice bad" role="alert">{s.error}</p>}
      <p class="muted">Se conecta sola al abrir el juego. El coche y el circuito se crean solos la primera vez y cada vuelta se guarda con sus datos de conducción para compararla en Herramientas › Telemetría.</p>
      <SyncList />
      <div class="form">
        <label>IP de tu PlayStation (Gran Turismo 7)
          <input
            inputMode="decimal"
            autocomplete="off"
            placeholder="192.168.1.50"
            value={ip ?? ''}
            onInput={(e) => {
              const v = (e.currentTarget as HTMLInputElement).value
              setIp(v)
              void saveGt7Ip(v)
            }}
          />
        </label>
      </div>
      <details class="telemetry-help">
        <summary>Juegos compatibles y qué activar en cada uno</summary>
        <ul>
          <li><b>Assetto Corsa, Competizione, Rally y EVO</b>: nada que activar.</li>
          <li><b>iRacing</b> y <b>RaceRoom</b>: nada que activar.</li>
          <li><b>Automobilista 2</b>: en Options → System, pon «Shared Memory» en «Project CARS 2».</li>
          <li><b>Richard Burns Rally</b> (con el plugin NGP, el de RallySimFans): activa la telemetría UDP a 127.0.0.1, puerto 6777. En el juego: Plugins → NGP y pulsa U. Deja la velocidad en km/h. MOZA Pit House y SimHub usan el 6776: para tenerlos a la vez, pon en RichardBurnsRally.ini <code>udpTelemetryEndpoints=127.0.0.1:6776,127.0.0.1:6777</code> (con RallySimFans, también en la configuración del launcher).</li>
          <li><b>rFactor 2</b>: necesita el plugin «rF2 Shared Memory Map» activado en el juego. <b>Le Mans Ultimate</b> no necesita nada.</li>
          <li><b>Gran Turismo 7</b> (PS4/PS5): el PC y la consola en la misma red. Pon arriba la IP de la consola (en la consola: Ajustes → Red → Ver estado de conexión). Se guardan las vueltas y se ve la telemetría en directo; GT7 no da el nombre del coche ni del circuito, así que salen como «Coche» + su código y «Gran Turismo 7».</li>
          <li><b>BeamNG.drive</b>: en Opciones → Otros → Protocolos, activa OutGauge (127.0.0.1, puerto 4444) y MotionSim, u OutSim en versiones antiguas (127.0.0.1, puerto 4445). Las vueltas se detectan al volver al punto de salida.</li>
        </ul>
        <p class="muted">Solo Assetto Corsa Rally está comprobado con el juego real; los demás todavía no.</p>
      </details>
    </div>
  )
}
