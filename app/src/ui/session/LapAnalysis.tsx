import { useMemo, useState } from 'preact/hooks'
import { analyzeLap } from '../../analysis/corners'
import { listAllLapTraces, listCircuits, listVehicles } from '../../db/repo'
import { fmtLapTime } from '../../domain/lapTime'
import type { LapTrace } from '../../domain/types'
import { fmtDate } from '../../lib/format'
import { useLive } from './useLive'
import { secs, tone } from './Workbench'
import { getMode } from '../shared/mode'
import { LapReport } from './LapReport'
import { Handling } from './Handling'

/** Compara una vuelta con otra en una sola vista: canales y repetición arriba, y debajo el resumen. */
export function LapAnalysis({ open }: { open?: LapTrace }) {
  const allTraces = useLive(listAllLapTraces)
  const circuits = useLive(listCircuits)
  const vehicles = useLive(listVehicles)
  const [circuitId, setCircuitId] = useState(open?.circuitId)
  const [vehicleId, setVehicleId] = useState(open?.vehicleId)
  const [lapId, setLapId] = useState(open?.id)
  const [refId, setRefId] = useState<string>()

  if (!allTraces || !circuits || !vehicles) return null
  const mine = new Set(vehicles.filter((v) => v.type === getMode()).map((v) => v.id))
  const traces = allTraces.filter((t) => mine.has(t.vehicleId))

  const circuitIds = [...new Set([...traces].sort((a, b) => b.at - a.at).map((t) => t.circuitId))] // el primero es el de la última vuelta
  const cid = circuitId && circuitIds.includes(circuitId) ? circuitId : circuitIds[0]
  const inCircuit = traces.filter((t) => t.circuitId === cid)
  const vehicleIds = [...new Set(inCircuit.map((t) => t.vehicleId))]
  const vid = vehicleId && vehicleIds.includes(vehicleId) ? vehicleId : vehicleIds[0]
  const laps = inCircuit.filter((t) => t.vehicleId === vid).sort((a, b) => a.ms - b.ms)
  const best = laps[0]
  const lap = laps.find((t) => t.id === lapId) ?? [...laps].sort((a, b) => b.at - a.at)[0]
  const ref = inCircuit.find((t) => t.id === refId) ?? (best && best.id !== lap?.id ? best : laps[1])
  const circuitName = (id: string) => circuits.find((c) => c.id === id)?.name ?? 'Circuito'
  const vehicleName = (id: string) => {
    const v = vehicles.find((x) => x.id === id)
    return v ? `${v.make} ${v.model}` : 'Vehículo'
  }
  const lapLabel = (t: LapTrace) => `${fmtLapTime(t.ms)} · ${fmtDate(t.date)} · vuelta ${t.lap}${t.id === best?.id ? ' · la mejor' : ''}`
  const refLap = ref && lap && ref.id !== lap.id ? ref : undefined

  return (
    <section class="ana">
      {traces.length === 0 ? (
        <p class="empty-state">
          Aún no hay vueltas con datos de conducción. Se guardan solas con la telemetría de la app de Windows (simuladores) o con el Crono GPS (tu coche real); necesitas al menos dos vueltas del mismo coche en el mismo circuito para compararlas.
        </p>
      ) : (
        <>
          <div class="ana-pick">
            <label class="field">Circuito
              <select value={cid} onChange={(e) => { setCircuitId((e.currentTarget as HTMLSelectElement).value); setVehicleId(undefined); setLapId(undefined); setRefId(undefined) }}>
                {circuitIds.map((id) => <option value={id}>{circuitName(id)}</option>)}
              </select>
            </label>
            <label class="field">Coche
              <select value={vid} onChange={(e) => { setVehicleId((e.currentTarget as HTMLSelectElement).value); setLapId(undefined); setRefId(undefined) }}>
                {vehicleIds.map((id) => <option value={id}>{vehicleName(id)}</option>)}
              </select>
            </label>
            <label class="field">Tu vuelta
              <select value={lap?.id} onChange={(e) => setLapId((e.currentTarget as HTMLSelectElement).value)}>
                {laps.map((t) => <option value={t.id}>{lapLabel(t)}</option>)}
              </select>
            </label>
            <label class="field">Comparar con
              <select value={ref?.id} onChange={(e) => setRefId((e.currentTarget as HTMLSelectElement).value)}>
                {[...inCircuit].sort((a, b) => a.ms - b.ms).map((t) => <option value={t.id}>{`${vehicleName(t.vehicleId)} · ${lapLabel(t)}`}</option>)}
              </select>
            </label>
          </div>

          {lap && (
            <LapReport key={lap.id} lap={lap} refLap={refLap} />
          )}
          {lap && <Handling lap={lap.profile} />}
          {lap && <Analysis key={`${lap.id}-${refLap?.id}`} lap={lap} refLap={refLap} />}
        </>
      )}
    </section>
  )
}

function Analysis({ lap, refLap }: { lap: LapTrace; refLap?: LapTrace }) {
  const corners = useMemo(() => (refLap ? analyzeLap(lap.profile, refLap.profile).corners : []), [lap, refLap])
  const worst = [...corners].sort((a, b) => b.lossMs - a.lossMs)[0]
  const bestGain = [...corners].sort((a, b) => a.lossMs - b.lossMs)[0]
  const total = refLap ? lap.ms - refLap.ms : 0

  return (
    <div class="ana-summary panel">
      <div><span>Tu vuelta</span><b>{fmtLapTime(lap.ms)}</b></div>
      {refLap ? (
        <>
          <div><span>Referencia</span><b class="t-purple">{fmtLapTime(refLap.ms)}</b></div>
          <div class={`ana-total ${tone(total)}`}><span>Diferencia</span><b>{secs(total)}</b><small>{total > 30 ? 'más lenta que la referencia' : total < -30 ? 'más rápida que la referencia' : 'casi igual'}</small></div>
          {worst && worst.lossMs > 30 && (
            <div class="ana-jump lose"><span>Donde más pierdes</span><b>Curva {worst.n}</b><small>{secs(worst.lossMs)}</small></div>
          )}
          {bestGain && bestGain.lossMs < -30 && (
            <div class="ana-jump gain"><span>Donde más ganas</span><b>Curva {bestGain.n}</b><small>{secs(bestGain.lossMs)}</small></div>
          )}
        </>
      ) : (
        <p class="muted">Elige otra vuelta en «Comparar con» para ver dónde ganas y pierdes tiempo.</p>
      )}
    </div>
  )
}
