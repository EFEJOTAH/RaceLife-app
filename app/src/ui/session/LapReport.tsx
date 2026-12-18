import { useMemo, useState } from 'preact/hooks'
import { detectCorners } from '../../analysis/corners'
import type { LapProfile } from '../../analysis/profile'
import type { LapTrace } from '../../domain/types'
import { Replay } from './Replay'

/** El informe de una vuelta en una sola pantalla: canales a la izquierda y repetición a la derecha. Todo va con el mismo reloj. */
export function LapReport({ lap, refLap }: { lap: LapTrace; refLap?: LapTrace }) {
  const [ms, setMs] = useState(0)
  return (
    <div class="lr">
      <Channels lap={lap.profile} refLap={refLap?.profile} ms={ms} onSeek={setMs} />
      <Replay lap={lap} refLap={refLap} ms={ms} setMs={setMs} />
    </div>
  )
}

type Row = { key: string; label: string; color: string; values: (p: LapProfile) => number[]; unit: string; min?: number; max?: number; digits?: number }
const ROWS: Row[] = [
  { key: 'brake', label: 'Freno', color: '#ff5a52', values: (p) => p.brake.map((v) => v * 100), unit: '%', min: 0, max: 100 },
  { key: 'speed', label: 'Velocidad', color: '#f5b83d', values: (p) => p.speed, unit: 'km/h' },
  { key: 'delta', label: 'Delta', color: '#f4f5f7', values: () => [], unit: 's', digits: 2 },
  { key: 'gas', label: 'Acelerador', color: '#43d17a', values: (p) => p.gas.map((v) => v * 100), unit: '%', min: 0, max: 100 },
  { key: 'steer', label: 'Dirección', color: '#4cc9ff', values: (p) => p.steer.map((v) => v * 450), unit: '°' },
]

function Channels({ lap, refLap, ms, onSeek }: { lap: LapProfile; refLap?: LapProfile; ms: number; onSeek: (ms: number) => void }) {
  const corners = useMemo(() => detectCorners(lap), [lap])
  const n = lap.speed.length
  let i = 0
  while (i < n - 1 && lap.t[i + 1] <= ms) i++
  const pct = (k: number) => (k / Math.max(1, n - 1)) * 100
  const seek = (e: PointerEvent) => {
    if (e.type === 'pointermove' && !e.buttons) return
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    onSeek(lap.t[Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (n - 1))])
  }
  return (
    <div class="panel lr-ch">
      <div class="lr-turns" aria-hidden="true">{corners.map((c) => <span key={c.n} style={{ left: `${pct(c.apex)}%` }}>{c.n}</span>)}</div>
      <div class="lr-rows" onPointerDown={seek} onPointerMove={seek} role="slider" aria-label="Punto de la vuelta" aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={i}>
        {ROWS.map((row) => {
          const values = row.key === 'delta' ? (refLap ? lap.t.slice(0, refLap.t.length).map((t, k) => (t - refLap.t[k]) / 1000) : []) : row.values(lap)
          const ref = refLap && row.key !== 'delta' ? row.values(refLap) : undefined
          const all = ref ? [...values, ...ref] : values
          let min = row.min ?? Math.min(0, ...all), max = row.max ?? Math.max(0.05, ...all)
          if (row.key === 'speed' && all.length) min = Math.min(...all)
          const y = (v: number) => 96 - ((v - min) / (max - min || 1)) * 92
          const path = (v: number[]) => v.map((x, k) => `${k ? 'L' : 'M'}${pct(k).toFixed(2)} ${y(x).toFixed(1)}`).join('')
          const now = values[Math.min(i, values.length - 1)]
          return (
            <div class="lr-row" key={row.key}>
              <span class="lr-label">{row.label}</span>
              <span class="lr-now" style={{ color: row.color }}>{now === undefined ? '—' : `${now.toFixed(row.digits ?? 0)} ${row.unit}`}</span>
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                {corners.map((c) => <line key={c.n} x1={pct(c.brakeStart)} x2={pct(c.brakeStart)} y1="0" y2="100" class="lr-grid" />)}
                {ref && <path d={path(ref)} fill="none" stroke="rgba(255,255,255,.35)" vector-effect="non-scaling-stroke" />}
                {values.length > 1 && <path d={path(values)} fill="none" stroke={row.color} stroke-width="1.5" vector-effect="non-scaling-stroke" />}
                {values.length > 1 && (row.key === 'gas' || row.key === 'speed') && <path d={`${path(values)}L${pct(values.length - 1)} 100L0 100Z`} fill={row.color} opacity=".12" />}
                <line x1={pct(i)} x2={pct(i)} y1="0" y2="100" class="lr-cursor" />
              </svg>
            </div>
          )
        })}
      </div>
      <div class="lr-axis" aria-hidden="true">{[0, 0.25, 0.5, 0.75, 1].map((f) => <span key={f}>{Math.round(lap.length * f)} m</span>)}</div>
    </div>
  )
}
