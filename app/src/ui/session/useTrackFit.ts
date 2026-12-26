import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { away } from '../../analysis/away'
import { placer, type Georef } from '../../analysis/georef'
import { anchorsFor, corrected } from '../../analysis/georefFix'
import type { LapProfile } from '../../analysis/profile'
import { georefOnPhoto } from '../../analysis/onPhoto'
import { findTrack, realName, roadsAround } from '../../circuits/findTrack'
import { realTraces } from '../../circuits/realTracks'
import { saveCircuit } from '../../db/repo'
import type { Circuit, LapTrace } from '../../domain/types'
import { readLocal, writeLocal } from '../../lib/store'
import { applyTrace } from '../../osm/apply'
import { warmUp } from './satTiles'

type Points = [number, number][]

// el trazado de la variante que se conduce, sacado del asfalto del mapa la primera vez
const fittedKey = (circuitId: string) => `racelife.replay.trace.${circuitId}`
const savedFit = (circuitId: string) => (readLocal(fittedKey(circuitId)) as Points | null | undefined) ?? undefined
const tried = new Set<string>() // circuitos de los que ya se ha buscado el trazado solo
const failure = (e: unknown) => (e instanceof Error ? e.message : 'No se pudo buscar el circuito.')

function placed(p: LapProfile, g: Georef): LapProfile {
  const pts = p.x.map((x, k) => g.place(x, p.z[k]))
  return { ...p, x: pts.map((q) => q[0]), z: pts.map((q) => q[1]) }
}

/**
 * Coloca una vuelta sobre el satélite: prueba los trazados que trae la app, el del circuito y el sacado del asfalto, y afina con la foto.
 * Lo que falte lo busca solo en el mapa; `missing` dice por qué no se puede enseñar.
 */
export function useTrackFit(lap: LapTrace, refLap: LapTrace | undefined, circuit: Circuit | undefined, on: boolean) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [fitted, setFitted] = useState(0)
  const trace = circuit?.traceSource === 'osm' || circuit?.traceSource === 'manual' ? circuit.trace : undefined

  // los trazados que trae la app para este circuito; `undefined` mientras se leen
  const [bundle, setBundle] = useState<{ name: string; traces: Points[] }>()
  useEffect(() => {
    const name = circuit?.name
    if (name === undefined) return
    let off = false
    void realTraces(name).then((traces) => !off && setBundle({ name, traces }))
    return () => { off = true }
  }, [circuit?.name])
  const known = circuit && bundle?.name === circuit.name ? bundle.traces : undefined

  // primero la variante de la app que mejor casa; si no, el trazado guardado o el sacado del asfalto. `null` si no sirve ninguno
  const [match, setMatch] = useState<{ ask: object; found: { g: Georef; plain: Georef } | null }>()
  const ask = useMemo(() => ({}), [on, known, trace, lap.id, fitted])
  useEffect(() => {
    if (!on || !known) return
    let off = false
    const { x, z } = lap.profile
    away('bestLine', [{ x, z }, known, [trace, savedFit(lap.circuitId)].filter((l) => !!l)])
      .then((r) => r && { g: placer(r.fit), plain: placer({ ...r.fit, zones: undefined }) })
      .catch((e) => void console.warn('Encaje con el mapa:', e))
      .then((found) => !off && setMatch({ ask, found: found ?? null }))
    return () => { off = true }
  }, [ask])
  const answer = match?.ask === ask ? match.found : undefined
  const found = answer ?? undefined

  // en cuanto están las fotos, la trazada se ajusta al asfalto; hasta entonces, o si no se puede, vale el encaje con el mapa
  const [onPhoto, setOnPhoto] = useState<{ lap: string; g: Georef }>()
  useEffect(() => {
    if (!found || !circuit) return
    let off = false
    void georefOnPhoto(lap.profile, found.plain, circuit.id).then((g) => { if (g && !off) setOnPhoto({ lap: lap.id, g }) }, () => undefined)
    return () => { off = true }
  }, [found, circuit?.id, lap.id])
  // mientras se calcula la de esta vuelta vale la de otra de la misma salida: mismo juego, mismas coordenadas
  const last = useRef<{ from: string; g: Georef } | undefined>(undefined)
  const fresh = found && onPhoto?.lap === lap.id ? onPhoto.g : found?.g
  if (fresh) last.current = { from: lap.activityId, g: fresh }
  const base = fresh ?? (on && answer === undefined && last.current?.from === lap.activityId ? last.current.g : undefined)
  const geo = useMemo(() => base && corrected(base, anchorsFor(circuit?.name ?? '')), [base, circuit?.name])

  // si el trazado guardado es de otra variante (Indy frente a GP), se busca la buena en el asfalto de alrededor, sin preguntar
  const misfit = on && answer === null && !!trace
  useEffect(() => {
    if (!misfit || !trace) return
    let gone = false
    setBusy(true)
    setError(undefined)
    roadsAround(trace)
      .then((roads) => away('lineFromRoads', [{ x: lap.profile.x, z: lap.profile.z }, roads]))
      .then((line) => {
        if (gone) return
        setBusy(false)
        if (!line) return
        writeLocal(fittedKey(lap.circuitId), line)
        setFitted((n) => n + 1)
      })
      .catch((e) => {
        if (gone) return
        setBusy(false)
        setError(failure(e))
      })
    return () => { gone = true }
  }, [misfit, lap.id])

  async function search(name: string) {
    if (!circuit) return
    setBusy(true)
    setError(undefined)
    try {
      await saveCircuit(applyTrace(circuit, await findTrack(name.trim() || realName(circuit.name))))
    } catch (e) {
      setError(failure(e))
    } finally {
      setBusy(false)
    }
  }
  // con el satélite puesto y sin trazado real, lo busca solo (una vez por circuito y sesión); si falla, queda el aviso con el botón
  useEffect(() => {
    if (!on || trace || !circuit || known?.length !== 0 || tried.has(circuit.id)) return
    tried.add(circuit.id)
    void search('')
  }, [on, trace, circuit?.id, known])

  const shown = useMemo(() => (geo ? placed(lap.profile, geo) : lap.profile), [geo, lap.id])
  // la referencia usa el mismo encaje: es el mismo circuito en el mismo juego
  const shownRef = useMemo(() => (geo && refLap ? placed(refLap.profile, geo) : refLap?.profile), [geo, refLap?.id])
  useEffect(() => {
    if (geo) warmUp(geo, shown.x, shown.z)
  }, [geo, shown])

  const missing: 'trace' | 'fit' | undefined = on && answer === null ? (trace ? 'fit' : 'trace') : undefined
  return { geo, shown, shownRef, missing, busy, error, search }
}
