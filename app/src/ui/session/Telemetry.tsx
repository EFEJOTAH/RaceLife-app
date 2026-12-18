import { useEffect, useState } from 'preact/hooks'
import { getTelemetryStatus, onTelemetryStatus } from '../../telemetry/bridge'
import { LapAnalysis } from './LapAnalysis'
import { RadioPanel } from './RadioPanel'

export function Telemetry() {
  const [game, setGame] = useState(getTelemetryStatus().game)
  useEffect(() => onTelemetryStatus((s) => setGame(s.game)), [])
  return (
    <div class="tele">
      <header class="tele-bar"><div class="tele-brand"><b>RaceLife Coach</b><span class={`tele-game${game ? ' on' : ''}`}>{game ?? 'Sin juego abierto'}</span></div></header>
      <LapAnalysis />
      <RadioPanel />
    </div>
  )
}
