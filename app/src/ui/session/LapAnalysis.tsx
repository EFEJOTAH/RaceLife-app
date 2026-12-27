import type { ComponentChildren } from 'preact'
import { useMemo, useState } from 'preact/hooks'
import { listActivities, listAllLapTraces, listCircuits, listRivalTraces, listVehicles } from '../../db/repo'
import { fmtLapTime } from '../../domain/lapTime'
import type { LapTrace } from '../../domain/types'
import { optimalLap, OPTIMAL_ID } from '../../analysis/optimal'
import { vehicleNamer } from '../../domain/vehicleName'
import { fmtDate } from '../../lib/format'
import { useLive } from './useLive'
import { getMode } from '../shared/mode'
import { LapReport } from './LapReport'
import { Handling } from './Handling'
import { onMyLine } from '../../telemetry/rivalLaps'

const NO_TIMES: number[] = []

/** Elige la vuelta y con cuál compararla: otra tuya, la óptima o la de un rival de tus sesiones. Debajo, el informe. */
export function LapAnalysis({ head }: { head: ComponentChildren }) {
  const allTraces = useLive(listAllLapTraces)
  const allRivals = useLive(listRivalTraces)
  const circuits = useLive(listCircuits)
  const activities = useLive(listActivities)
  const vehicles = useLive(listVehicles)
  const [circuitId, setCircuitId] = useState<string>()
  const [vehicleId, setVehicleId] = useState<string>()
  const [lapId, setLapId] = useState<string>()
  const [refId, setRefId] = useState<string>()

  const traces = useMemo(() => {
    const mine = new Set((vehicles ?? []).filter((v) => v.type === getMode()).map((v) => v.id))
    return (allTraces ?? []).filter((t) => mine.has(t.vehicleId))
  }, [allTraces, vehicles])

  if (!allTraces || !circuits || !vehicles) return null

  const circuitIds = [...new Set([...traces].sort((a, b) => b.at - a.at).map((t) => t.circuitId))] // el primero es el de la última vuelta
  const cid = circuitId && circuitIds.includes(circuitId) ? circuitId : circuitIds[0]
  const inCircuit = traces.filter((t) => t.circuitId === cid)
  const vehicleIds = [...new Set(inCircuit.map((t) => t.vehicleId))]
  const vid = vehicleId && vehicleIds.includes(vehicleId) ? vehicleId : vehicleIds[0]
  const laps = inCircuit.filter((t) => t.vehicleId === vid).sort((a, b) => a.ms - b.ms)
  const best = laps[0]
  const optimal = optimalLap(laps)
  const rivals = (allRivals ?? []).filter((t) => t.circuitId === cid).sort((a, b) => a.ms - b.ms)
  const lap = (lapId === OPTIMAL_ID ? optimal : laps.find((t) => t.id === lapId)) ?? [...laps].sort((a, b) => b.at - a.at)[0]
  const ref = (refId === OPTIMAL_ID ? optimal : [...inCircuit, ...rivals].find((t) => t.id === refId)) ?? (best && best.id !== lap?.id ? best : laps[1])
  const circuitName = (id: string) => circuits.find((c) => c.id === id)?.name ?? 'Circuito'
  const vehicleName = vehicleNamer(vehicles)
  const lapLabel = (t: LapTrace) => `${fmtLapTime(t.ms)}, vuelta ${t.lap} del ${fmtDate(t.date)}${t.id === best?.id ? ' (tu mejor)' : ''}`
  const optimalOption = optimal && <option value={OPTIMAL_ID}>{`${fmtLapTime(optimal.ms)}, vuelta óptima`}</option>
  const refLap = ref && lap && ref.id !== lap.id ? (ref.rival ? { ...ref, profile: onMyLine(ref.profile, lap.profile) } : ref) : undefined
  const others = inCircuit.filter((t) => t.vehicleId !== vid).sort((a, b) => a.ms - b.ms)
  const against = !refLap ? undefined : refLap.id === OPTIMAL_ID ? 'tu vuelta óptima' : refLap.rival ? `${refLap.driver}, ${refLap.rival.car}` : refLap.vehicleId === vid ? (refLap.id === best?.id ? 'tu mejor vuelta' : 'otra vuelta tuya') : vehicleName(refLap.vehicleId)
  // cómo se la nombra dentro de una frase, y si es el mismo coche: solo entonces se comparan marchas y revoluciones
  const refName = refLap?.rival ? `la vuelta de ${refLap.driver}` : refLap && refLap.vehicleId !== vid ? `tu vuelta con el ${against}` : against === 'otra vuelta tuya' ? 'esa otra vuelta' : against
  const sameCar = !!refLap && !!vid && (refLap.rival ? refLap.rival.car.trim().toLowerCase() === vehicleName(vid).trim().toLowerCase() : refLap.vehicleId === vid)
  // los sectores los guarda la actividad, en el orden de sus vueltas
  const sectorsOf = (t?: LapTrace) => (t ? activities?.find((a) => a.id === t.activityId)?.sectors?.[t.lap - 1] : undefined)
  const all = (activities ?? []).filter((a) => a.circuitId === cid && a.vehicleId === vid).flatMap((a) => a.sectors ?? []).filter((s) => s.length === 3)
  const theirs = sectorsOf(refLap)
  const sectors = { mine: sectorsOf(lap), ref: theirs?.length === 3 ? theirs : undefined, best: all.length ? [0, 1, 2].map((i) => Math.min(...all.map((s) => s[i]))) : undefined }

  return (
    traces.length === 0 ? (
        <>
        {head}
        <p class="empty-state">
          Aún no hay vueltas con datos de conducción. Se guardan solas con la telemetría de la app de Windows (simuladores) o con el Crono GPS (tu coche real); necesitas al menos dos vueltas del mismo coche en el mismo circuito para compararlas.
          <a class="cta" href="#/ajustes/juego">Configurar mi juego</a>
        </p>
        </>
      ) : (
        <>
        <div class="tele-first">
          {head}
          <div class="ana-pick">
            <label class="field">Circuito
              <select value={cid} onChange={(e) => { setCircuitId(e.currentTarget.value); setVehicleId(undefined); setLapId(undefined); setRefId(undefined) }}>
                {circuitIds.map((id) => <option value={id}>{circuitName(id)}</option>)}
              </select>
            </label>
            <label class="field">Coche
              <select value={vid} onChange={(e) => { setVehicleId(e.currentTarget.value); setLapId(undefined); setRefId(undefined) }}>
                {vehicleIds.map((id) => <option value={id}>{vehicleName(id)}</option>)}
              </select>
            </label>
            <label class="field">Tu vuelta
              <select value={lap?.id} onChange={(e) => setLapId(e.currentTarget.value)}>
                {optimalOption}
                {laps.map((t) => <option value={t.id}>{lapLabel(t)}</option>)}
              </select>
            </label>
            <label class="field">Comparar con
              <select value={ref?.id} onChange={(e) => setRefId(e.currentTarget.value)}>
                {optimalOption}
                <optgroup label="Tus vueltas">{laps.map((t) => <option value={t.id}>{lapLabel(t)}</option>)}</optgroup>
                {others.length > 0 && <optgroup label="Tus otros coches">{others.map((t) => <option value={t.id}>{`${vehicleName(t.vehicleId)}, ${lapLabel(t)}`}</option>)}</optgroup>}
                {rivals.length > 0 && <optgroup label="Rivales más rápidos">{rivals.map((t) => <option value={t.id}>{`${fmtLapTime(t.ms)}, ${t.driver}, ${t.rival?.car} (${fmtDate(t.date)})`}</option>)}</optgroup>}
              </select>
            </label>
            {optimal && best && (
              <button type="button" class="ana-optimal" title="Tus mejores tramos de 200 m juntos, comparados con tu mejor vuelta" aria-pressed={ref?.id === OPTIMAL_ID && lap?.id === best.id}
                onClick={() => { setLapId(best.id); setRefId(OPTIMAL_ID) }}>
                Vuelta óptima <b>{fmtLapTime(optimal.ms)}</b>
              </button>
            )}
          </div>

          {lap && <LapReport key={lap.id} lap={lap} refLap={refLap} against={against} refName={refName} sameCar={sameCar} sectors={sectors} car={vehicleName(lap.vehicleId)} circuit={circuitName(lap.circuitId)} category={vehicles.find((v) => v.id === lap.vehicleId)?.category} history={traces} times={activities?.find((a) => a.id === lap.activityId)?.lapTimes ?? NO_TIMES} />}
        </div>
          {lap && <Handling lap={lap.profile} />}
        </>
      )
  )
}
