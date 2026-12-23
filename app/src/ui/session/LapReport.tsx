import { useMemo, useState } from 'preact/hooks'
import { analyzeLap, headline, type CornerInsight, type CornerMetrics, type PhaseName } from '../../analysis/corners'
import { fmtLapTime } from '../../domain/lapTime'
import type { LapTrace } from '../../domain/types'
import { sampleAt } from '../../analysis/replay'
import { Replay } from './Replay'
import { NOISE_MS, secs, tone } from './gap'
import { LapChannels, type Range } from './LapChannels'

const PHASES: Record<PhaseName, string> = { braking: 'Frenada', entry: 'Entrada', apex: 'Vértice', exit: 'Salida' }

/** La curva en la que está el coche; pasada una, la siguiente. */
function focusAt(corners: CornerInsight[], m: number): number {
  let i = 0
  while (i + 1 < corners.length && corners[i + 1].startM <= m + 1) i++
  return corners[i] && m > corners[i].endM + 40 && i + 1 < corners.length ? i + 1 : i
}

/** Los tres sectores (ms) de la vuelta, de la referencia y tus mejores. */
export type Sectors = { mine?: number[]; ref?: number[]; best?: number[] }

/**
 * El análisis de una vuelta: la torre de tiempos con lo que se pierde y dónde, los canales, la ficha de la curva y el mapa.
 * Todo va con el mismo reloj: elegir una curva lleva allí.
 */
export function LapReport({ lap, refLap, against, sectors }: { lap: LapTrace; refLap?: LapTrace; /** de quién es la referencia */ against?: string; sectors?: Sectors }) {
  const p = lap.profile
  const pedals = refLap?.rival?.pedals ?? true // de algunos rivales el juego no da los pedales: no se enseñan los calculados
  // sin referencia se compara consigo misma: salen las curvas y tus datos, sin diferencias
  const corners = useMemo(() => analyzeLap(p, (refLap ?? lap).profile).corners, [lap, refLap])
  const msAt = (m: number) => p.t[Math.max(0, Math.min(p.t.length - 1, Math.round(m / p.step)))] ?? 0
  // con referencia se abre por donde más se pierde; sin ella, la vuelta entera
  const worst = [...corners].sort((a, b) => b.lossMs - a.lossMs)[0]
  const lossy = !!refLap && !!worst && worst.lossMs > NOISE_MS
  const [ms, setMs] = useState(() => (lossy ? msAt(worst.startM) : 0))
  const [range, setRange] = useState<Range>(lossy ? 'corner' : 'lap')
  const at = sampleAt(p, ms)
  const focus = focusAt(corners, at * p.step)
  const corner = corners[focus] as CornerInsight | undefined
  const goTo = (c: CornerInsight) => {
    setMs(msAt(c.startM))
    setRange('corner')
  }
  return (
    <div class="an">
      <Wall lap={lap} refLap={refLap} against={against} sectors={sectors} corners={corners} focus={focus} goTo={goTo} />
      <LapChannels lap={p} refLap={refLap?.profile} pedals={pedals} at={at} range={range} setRange={setRange} corner={corner} corners={corners} onSeek={setMs} />
      {corner && <Detail corner={corner} compared={!!refLap} pedals={pedals} prev={corners[focus - 1]} next={corners[focus + 1]} goTo={goTo} />}
      <Replay lap={lap} refLap={refLap} ms={ms} setMs={setMs} />
    </div>
  )
}

/** Tiempo de sector con los colores de cronometraje: morado el mejor tuyo, verde mejor que la referencia, amarillo peor. */
function SectorRows({ mine, ref, best }: Sectors) {
  if (mine?.length !== 3) return null
  return (
    <ul class="tw-sectors">
      {mine.map((v, i) => {
        const other = ref?.[i]
        const kind = best && v <= best[i] ? 'best' : other === undefined ? '' : v < other ? 'faster' : v > other ? 'slower' : ''
        return (
          <li key={i} class={kind}>
            <i>S{i + 1}</i>
            <b>{fmtLapTime(v).replace(/^0:/, '')}</b>
            {other !== undefined && <em>{secs(v - other)}</em>}
          </li>
        )
      })}
    </ul>
  )
}

/** La torre de tiempos: tu vuelta, tus sectores y las tres curvas donde está el tiempo. */
function Wall({ lap, refLap, against, sectors, corners, focus, goTo }: { lap: LapTrace; refLap?: LapTrace; against?: string; sectors?: Sectors; corners: CornerInsight[]; focus: number; goTo: (c: CornerInsight) => void }) {
  const total = refLap ? lap.ms - refLap.ms : 0
  const worst = useMemo(() => (refLap ? [...corners].sort((a, b) => b.lossMs - a.lossMs).filter((c) => c.lossMs > NOISE_MS).slice(0, 3) : []), [corners, refLap])
  return (
    <div class="panel tw">
      <div class="tw-time">
        <b class="tw-lap">{fmtLapTime(lap.ms)}</b>
        {refLap && <b class={`tw-gap ${tone(total)}`}>{secs(total)}</b>}
        <p>{refLap ? <>Frente a <b>{fmtLapTime(refLap.ms)}</b>, {against}</> : 'Sin vuelta de referencia'}</p>
      </div>
      <SectorRows {...sectors} />
      <div class="tw-worst">
        <h2>Dónde ganar tiempo</h2>
        {worst.map((c) => (
          <button type="button" key={c.n} aria-current={corners[focus] === c} onClick={() => goTo(c)}>
            <i aria-label={`Curva ${c.n}`}>{c.n}</i>
            <span>{headline(c)}</span>
            <em>{secs(c.lossMs)}</em>
          </button>
        ))}
        {worst.length === 0 && <p class="muted">{refLap ? 'Vas igual o mejor que la referencia en todas las curvas.' : 'Da otra vuelta en este circuito (se guarda sola) o elige una en «Comparar con»: te diré en qué curvas ganar tiempo.'}</p>}
      </div>
    </div>
  )
}

/** Los datos de una curva que se comparan. `better` dice hacia dónde es bueno el cambio (0: depende). */
const METRICS: { key: keyof CornerMetrics; label: string; unit: string; scale?: number; better: 1 | 0 }[] = [
  { key: 'brakeStartM', label: 'Empiezas a frenar', unit: 'm', better: 0 },
  { key: 'brakePeak', label: 'Freno máximo', unit: '%', scale: 100, better: 0 },
  { key: 'entrySpeed', label: 'Velocidad de entrada', unit: 'km/h', better: 1 },
  { key: 'apexSpeed', label: 'Velocidad de vértice', unit: 'km/h', better: 1 },
  { key: 'exitSpeed', label: 'Velocidad de salida', unit: 'km/h', better: 1 },
]
const signed = (v: number) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0')

function Arrow({ d }: { d: string }) {
  return <svg class="rp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={d} /></svg>
}

/** La ficha de la curva: en qué fase se va el tiempo y tus datos frente a la referencia. */
function Detail({ corner: c, compared, pedals, prev, next, goTo }: { corner: CornerInsight; compared: boolean; pedals: boolean; prev?: CornerInsight; next?: CornerInsight; goTo: (c: CornerInsight) => void }) {
  const most = Math.max(60, ...Object.values(c.phases).map(Math.abs))
  const tips = c.tips.filter((t) => !/^(Perdiste|Ganaste) .* en (la|el) /.test(t) && (pedals || !t.startsWith('La fuerza'))).slice(-2)
  return (
    <div class="panel cd">
      <header class="cd-head">
        <button type="button" aria-label="Curva anterior" disabled={!prev} onClick={() => prev && goTo(prev)}><Arrow d="M15 5l-7 7 7 7" /></button>
        <h2>Curva {c.n}</h2>
        <button type="button" aria-label="Curva siguiente" disabled={!next} onClick={() => next && goTo(next)}><Arrow d="M9 5l7 7-7 7" /></button>
        {compared && <b class={tone(c.lossMs)}>{secs(c.lossMs)}</b>}
      </header>
      {compared && (
        <ul class="cd-phases">
          {(Object.keys(PHASES) as PhaseName[]).map((k) => (
            <li key={k} class={tone(c.phases[k])}>
              <span>{PHASES[k]}</span>
              <b>{secs(c.phases[k])}</b>
              <i><u style={{ width: `${(Math.abs(c.phases[k]) / most) * 50}%`, [c.phases[k] >= 0 ? 'left' : 'right']: '50%' }} /></i>
            </li>
          ))}
        </ul>
      )}
      <table class="cd-data">
        {compared && <thead><tr><td /><th scope="col">Tú</th><th scope="col">Ref.</th><th scope="col">Dif.</th></tr></thead>}
        <tbody>
          {METRICS.map((m) => {
            const known = c.ref && (pedals || m.key !== 'brakePeak')
            const mine = Math.round(c.lap[m.key] * (m.scale ?? 1)), theirs = known ? Math.round(c.ref![m.key] * (m.scale ?? 1)) : undefined
            const diff = theirs === undefined ? undefined : mine - theirs
            const kind = !m.better || !diff || Math.abs(diff) < 3 ? '' : diff > 0 ? 'gain' : 'lose'
            return (
              <tr key={m.key}>
                <th scope="row">{m.label} <small>{m.unit}</small></th>
                <td>{mine}</td>
                {compared && <td>{theirs ?? '—'}</td>}
                {compared && <td class={kind}>{diff === undefined ? '—' : signed(diff)}</td>}
              </tr>
            )
          })}
        </tbody>
      </table>
      {compared && tips.length > 0 && <p class="cd-tips">{tips.join(' ')}</p>}
    </div>
  )
}

