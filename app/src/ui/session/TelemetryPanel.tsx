import { useEffect, useState } from 'preact/hooks'
import { fmtLapTime } from '../../domain/lapTime'
import { fmtKm } from '../../lib/format'
import { getMeta } from '../../db/repo'
import { receiving, SYNC_GAMES, watchSync, type SyncGame } from '../../telemetry/sync'
import { GameCover } from '../shared/GameArt'
import { useSync } from '../shared/SyncGuide'
import { getTelemetryStatus, onTelemetryStatus, saveGt7Ip, telemetryAvailable } from '../../telemetry/bridge'

function SyncRow({ game }: { game: SyncGame }) {
  const { busy, result, run, dialog } = useSync()
  const live = receiving(game.name)
  if (game.name === 'American Truck Simulator') return (
    <li>
      <span class="sync-cover"><GameCover name={game.name} /></span>
      <div><b>{game.name}</b><span>Próximamente</span></div>
    </li>
  )
  return (
    <li class={live ? 'live' : ''}>
      <span class="sync-cover"><GameCover name={game.name} /></span>
      <div>
        <b>{game.name}</b>
        <span class={live || result?.ok ? 'ok' : ''} role="status">{live ? 'Recibiendo datos' : busy ? 'Conectando…' : (result?.text ?? 'Sin datos')}</span>
      </div>
      <button type="button" disabled={busy} onClick={() => void run(game)} aria-label={`Sincronizar ${game.name}`}>{busy ? 'Probando…' : 'Sincronizar'}</button>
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
  return <ul class="sync-games">{SYNC_GAMES.map((g) => <SyncRow key={g.name} game={g} />)}</ul>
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
        <p class="muted">Solo funciona en la app de Windows: ahí se conecta sola a tus simuladores y guarda cada vuelta.</p>
      </div>
    )
  }
  const facts = [
    ['Coche', s.car],
    ['Circuito', s.track],
    ['Vueltas guardadas', s.recorded || undefined],
    ['Última vuelta', s.lastLapMs && fmtLapTime(s.lastLapMs)],
    ['Velocidad', s.kmh !== undefined && `${s.kmh} km/h`],
    ['Recorrido', s.distanceKm > 0 && fmtKm(s.distanceKm)],
    ['Velocidad media', s.distanceKm > 0 && s.avgKmh && `${Math.round(s.avgKmh)} km/h`],
    ['Tramos sin terminar', s.abandoned || undefined],
  ].filter(([, v]) => v)
  return (
    <>
      <section class={s.game ? 'panel sync-now live' : 'panel sync-now'} aria-label="Ahora mismo">
        <h2>{s.game ?? 'Esperando a que abras un simulador'}</h2>
        {facts.length > 0 && <dl>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
        {s.stageNote && <p class="muted">{s.stageNote}</p>}
        {s.error && <p class="notice bad" role="alert">{s.error}</p>}
        <p class="muted">Se conecta sola al abrir el juego: crea el coche y el circuito la primera vez y guarda cada vuelta para compararla en Telemetría.</p>
      </section>
      <section class="panel" aria-label="Simuladores">
        <h2>Simuladores</h2>
        <SyncList />
        <label class="field ps-ip">IP de tu PlayStation (Gran Turismo 7)
          <input
            inputMode="decimal"
            autocomplete="off"
            placeholder="192.168.1.50"
            value={ip ?? ''}
            onInput={(e) => {
              const v = e.currentTarget.value
              setIp(v)
              void saveGt7Ip(v)
            }}
          />
        </label>
      </section>
      <details class="panel telemetry-help">
        <summary>Qué activar en cada juego</summary>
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
    </>
  )
}
