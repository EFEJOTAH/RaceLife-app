import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import { listActivities, listAllLapTraces, listCircuits, listVehicles } from '../../db/repo'
import { fmtLapTime } from '../../domain/lapTime'
import type { LapTrace } from '../../domain/types'
import { optimalLap, OPTIMAL_ID } from '../../analysis/optimal'
import { fmtDate } from '../../lib/format'
import { useLive } from './useLive'
import { getMode } from '../shared/mode'
import { LapReport } from './LapReport'
import { Handling } from './Handling'
import { secs } from './Workbench'

/** Elige la vuelta y con cuál compararla; debajo, el informe. */
export function LapAnalysis({ open, status }: { open?: LapTrace; status?: ComponentChildren }) {
  const allTraces = useLive(listAllLapTraces)
  const circuits = useLive(listCircuits)
  const activities = useLive(listActivities)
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
  const optimal = optimalLap(laps)
  const lap = (lapId === OPTIMAL_ID ? optimal : laps.find((t) => t.id === lapId)) ?? [...laps].sort((a, b) => b.at - a.at)[0]
  const ref = (refId === OPTIMAL_ID ? optimal : inCircuit.find((t) => t.id === refId)) ?? (best && best.id !== lap?.id ? best : laps[1])
  const circuitName = (id: string) => circuits.find((c) => c.id === id)?.name ?? 'Circuito'
  const vehicleName = (id: string) => {
    const v = vehicles.find((x) => x.id === id)
    return v ? `${v.make} ${v.model}` : 'Vehículo'
  }
  const lapLabel = (t: LapTrace) => `${fmtLapTime(t.ms)} · ${fmtDate(t.date)} · vuelta ${t.lap}${t.id === best?.id ? ' · la mejor' : ''}`
  const optimalOption = optimal && <option value={OPTIMAL_ID}>{`Vuelta óptima · ${fmtLapTime(optimal.ms)}`}</option>
  const refLap = ref && lap && ref.id !== lap.id ? ref : undefined
  // los sectores los guarda la actividad, en el orden de sus vueltas
  const sectorsOf = (t?: LapTrace) => (t ? activities?.find((a) => a.id === t.activityId)?.sectors?.[t.lap - 1] : undefined)
  const all = (activities ?? []).filter((a) => a.circuitId === cid && a.vehicleId === vid).flatMap((a) => a.sectors ?? []).filter((s) => s.length === 3)
  const sectors = { mine: sectorsOf(lap), ref: sectorsOf(refLap)?.length === 3 ? sectorsOf(refLap) : undefined, best: all.length ? [0, 1, 2].map((i) => Math.min(...all.map((s) => s[i]))) : undefined }

  return (
    <section class="ana">
      {traces.length === 0 ? (
        <>
        {status}
        <p class="empty-state">
          Aún no hay vueltas con datos de conducción. Se guardan solas con la telemetría de la app de Windows (simuladores) o con el Crono GPS (tu coche real); necesitas al menos dos vueltas del mismo coche en el mismo circuito para compararlas.
          <a class="cta" href="#/ajustes/juego">Configurar mi juego</a>
        </p>
        </>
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
                {optimalOption}
                {laps.map((t) => <option value={t.id}>{lapLabel(t)}</option>)}
              </select>
            </label>
            <label class="field">Comparar con
              <select value={ref?.id} onChange={(e) => setRefId((e.currentTarget as HTMLSelectElement).value)}>
                {optimalOption}
                {[...inCircuit].sort((a, b) => a.ms - b.ms).map((t) => <option value={t.id}>{`${vehicleName(t.vehicleId)} · ${lapLabel(t)}`}</option>)}
              </select>
            </label>
            {optimal && best && (
              <button type="button" class="ana-optimal" title="Tus mejores tramos de 200 m juntos, comparados con tu mejor vuelta" aria-pressed={ref?.id === OPTIMAL_ID && lap?.id === best.id}
                onClick={() => { setLapId(best.id); setRefId(OPTIMAL_ID) }}>
                Vuelta óptima <b>{fmtLapTime(optimal.ms)}</b><small>{secs(optimal.ms - best.ms)} sobre tu mejor</small>
              </button>
            )}
            {status}
          </div>

          {lap && <LapReport key={lap.id} lap={lap} refLap={refLap} sectors={sectors} />}
          {lap && <Handling lap={lap.profile} />}
        </>
      )}
    </section>
  )
}
