import { useEffect, useMemo, useState } from 'preact/hooks'
import { momentAt } from '../../analysis/replay'
import { toLocal } from '../../domain/gpsLap'
import { fmtLapTime } from '../../domain/lapTime'
import type { LapTrace } from '../../domain/types'
import { fmtDate } from '../../lib/format'
import { fitPath, svgLine } from './draw'

/** Repetición en el mapa: dos vueltas a la vez, cada una con su punto, vista desde arriba o tumbada (3D). */
export function LapReplay({ laps }: { laps: LapTrace[] }) {
  const [aId, setAId] = useState(laps[0].id)
  const [bId, setBId] = useState(laps[1]?.id ?? '')
  const [t, setT] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [rate, setRate] = useState(1)
  const [tilt, setTilt] = useState(false)
  const a = laps.find((l) => l.id === aId) ?? laps[0]
  const b = laps.find((l) => l.id === bId && l.id !== a.id)
  const end = Math.max(a.ms, b?.ms ?? 0)
  const { map, road } = useMemo(() => { const map = fitPath(a.profile.x, a.profile.z); return { map, road: svgLine(map.path) } }, [a])
  // las dos vueltas pueden tener orígenes distintos: la segunda se desplaza a los metros de la primera
  const off = a.profile.origin && b?.profile.origin ? toLocal(a.profile.origin, b.profile.origin[0], b.profile.origin[1]) : { x: 0, z: 0 }

  useEffect(() => {
    if (!playing) return
    let raf = 0
    let last = performance.now()
    const step = (now: number) => {
      const dt = now - last
      last = now
      setT((v) => Math.min(end, v + dt * rate))
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [playing, rate, end])
  useEffect(() => {
    if (t >= end) setPlaying(false)
  }, [t, end])

  const A = momentAt(a.profile, Math.min(t, a.ms))
  const B = b && momentAt(b.profile, Math.min(t, b.ms))
  const at = (x: number, z: number) => {
    const [px, py] = map.to(x, z)
    return { cx: px * 100, cy: py * 100 }
  }
  const pick = (value: string, set: (v: string) => void, car: 'a' | 'b', none?: boolean) => (
    <label class={`field ${car}`}>{car === 'a' ? 'Vuelta' : 'Contra'}
      <select value={value} onChange={(e) => { set(e.currentTarget.value); setT(0) }}>
        {none && <option value="">Ninguna</option>}
        {laps.map((l) => <option value={l.id}>{`${fmtLapTime(l.ms)}, vuelta ${l.lap}, ${fmtDate(l.date)}`}</option>)}
      </select>
    </label>
  )

  return (
    <div class="crono-replay">
      <div class="ana-pick">
        {pick(a.id, setAId, 'a')}
        {pick(b?.id ?? '', setBId, 'b', true)}
      </div>
      <div class={`crono-stage${tilt ? ' tilt' : ''}`}>
        <svg viewBox="-6 -6 112 112" role="img" aria-label="Repetición de la vuelta sobre el mapa">
          <path class="road" d={road} />
          {B && <circle class="car b" r="2.4" {...at(B.x + off.x, B.z + off.z)} />}
          <circle class="car a" r="2.4" {...at(A.x, A.z)} />
        </svg>
      </div>
      <p class="crono-readout">
        <b>{fmtLapTime(Math.round(t))}</b>
        <span class="a">{Math.round(A.kmh)} km/h</span>
        {B && <span class="b">{Math.round(B.kmh)} km/h</span>}
      </p>
      <input class="crono-scrub" type="range" min="0" max={end} step="50" value={t} aria-label="Momento de la vuelta" onInput={(e) => { setPlaying(false); setT(Number(e.currentTarget.value)) }} />
      <div class="actions">
        <button type="button" class="primary" onClick={() => { if (t >= end) setT(0); setPlaying((p) => !p) }}>{playing ? 'Pausa' : 'Reproducir'}</button>
        <button type="button" aria-label={`Velocidad de reproducción ×${rate}`} onClick={() => setRate((r) => (r === 4 ? 1 : r * 2))}>×{rate}</button>
        <button type="button" aria-pressed={tilt} onClick={() => setTilt((v) => !v)}>{tilt ? 'Vista 2D' : 'Vista 3D'}</button>
      </div>
    </div>
  )
}
