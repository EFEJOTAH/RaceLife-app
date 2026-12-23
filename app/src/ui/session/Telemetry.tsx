import { useEffect, useState } from 'preact/hooks'
import { getTelemetryStatus, onTelemetryStatus } from '../../telemetry/bridge'
import { LapAnalysis } from './LapAnalysis'
import { RadioPanel } from './RadioPanel'

export function Telemetry() {
  const [game, setGame] = useState(getTelemetryStatus().game)
  useEffect(() => onTelemetryStatus((s) => setGame(s.game)), [])
  return (
    <section class="tele">
      <LapAnalysis head={
        <header class="bar">
          <h1>Telemetría</h1>
          <span class={`tele-game${game ? ' on' : ''}`}>{game ?? 'Sin juego abierto'}</span>
        </header>
      } />
      <RadioPanel />
    </section>
  )
}
