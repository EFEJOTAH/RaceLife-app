// El spotter: avisa de los coches que tienes al lado. Portado de Spotter y Radar de AiMotor (SpotterCaller, SpotterPhrasebook, ProximityRadar).

export type Call = 'carLeft' | 'carRight' | 'inTheMiddle' | 'threeWideOnLeft' | 'threeWideOnRight' | 'stillThere' | 'clearLeft' | 'clearRight' | 'clearAllRound'

/** Las frases en español de AiMotor. */
export const PHRASES: Record<Call, string> = {
  carLeft: 'Coche a la izquierda',
  carRight: 'Coche a la derecha',
  inTheMiddle: 'Tres en paralelo, vas en medio',
  threeWideOnLeft: 'Tres en paralelo, vas por la izquierda',
  threeWideOnRight: 'Tres en paralelo, vas por la derecha',
  stillThere: 'Sigue ahí',
  clearLeft: 'Libre a la izquierda',
  clearRight: 'Libre a la derecha',
  clearAllRound: 'Todo libre',
}

const CLEAR_DELAY_S = 0.15
const THREE_WIDE_DELAY_S = 0.3
const STILL_THERE_EVERY_S = 4

/** Cuándo hablar y qué decir según cuántos coches hay a cada lado (0, 1 o 2). Es SpotterCaller de AiMotor, línea a línea. */
export function createCaller() {
  let prevLeft = 0, prevRight = 0
  let calledLeft = false, calledRight = false, wasInMiddle = false
  let next: Call | undefined
  let due = 0

  const reset = () => { prevLeft = prevRight = 0; calledLeft = calledRight = wasInMiddle = false; next = undefined; due = 0 }

  function newOverlap(call: Call, sideCalled: boolean, now: number): void {
    if (sideCalled && call !== 'threeWideOnLeft' && call !== 'threeWideOnRight') { next = 'stillThere'; due = now + STILL_THERE_EVERY_S }
    else { next = call; due = sideCalled ? now + THREE_WIDE_DELAY_S : now }
  }

  function decide(left: number, right: number, now: number): void {
    if (left === 0 && right === 0 && prevLeft > 0 && prevRight > 0) { next = 'clearAllRound'; due = now + CLEAR_DELAY_S }
    else if (left === 0 && prevLeft > 0 && ((right === 0 && prevRight === 0) || (right > 0 && prevRight > 0))) { next = 'clearLeft'; due = now + CLEAR_DELAY_S }
    else if (right === 0 && prevRight > 0 && ((left === 0 && prevLeft === 0) || (left > 0 && prevLeft > 0))) { next = 'clearRight'; due = now + CLEAR_DELAY_S }
    else if (left === 0 && prevLeft > 0 && right > 0 && prevRight === 0) { calledLeft = false; newOverlap(right <= 1 ? 'carRight' : 'threeWideOnLeft', calledRight, now) }
    else if (right === 0 && prevRight > 0 && left > 0 && prevLeft === 0) { calledRight = false; newOverlap(left > 1 ? 'threeWideOnRight' : 'carLeft', calledLeft, now) }
    else if (left > 0 && right > 0 && (prevLeft === 0 || prevRight === 0)) newOverlap('inTheMiddle', calledLeft && calledRight, now)
    else if (left > 0 && right === 0 && prevLeft === 0 && prevRight === 0) newOverlap(left > 1 ? 'threeWideOnRight' : 'carLeft', calledLeft, now)
    else if (right > 0 && left === 0 && prevLeft === 0 && prevRight === 0) newOverlap(right <= 1 ? 'carRight' : 'threeWideOnLeft', calledRight, now)
    else if (left > 1 && right === 0 && prevLeft === 1 && prevRight === 0) { due = calledLeft ? now + THREE_WIDE_DELAY_S : now; next = 'threeWideOnRight' }
    else if (right > 1 && left === 0 && prevRight === 1 && prevLeft === 0) { due = calledRight ? now + THREE_WIDE_DELAY_S : now; next = 'threeWideOnLeft' }
    else if (left === 1 && right === 0 && prevLeft > 1 && prevRight === 0) next = 'carLeft'
    else if (right === 1 && left === 0 && prevRight > 1 && prevLeft === 0) next = 'carRight'
  }

  const valid = (c: Call, left: number, right: number): boolean =>
    c === 'carLeft' ? left > 0 : c === 'carRight' ? right > 0 : c === 'inTheMiddle' ? left > 0 && right > 0 : c === 'stillThere' ? left > 0 || right > 0
      : c === 'threeWideOnLeft' ? right > 1 : c === 'threeWideOnRight' ? left > 1 : true

  const hold = (c: Call, now: number): Call => { next = 'stillThere'; due = now + STILL_THERE_EVERY_S; return c }

  function clear(left: boolean, otherOccupied: boolean, now: number): Call | undefined {
    const was = left ? calledLeft : calledRight
    if (left) calledLeft = false
    else calledRight = false
    if (!was) {
      next = (calledLeft || calledRight) && otherOccupied ? 'stillThere' : undefined
      if (next) due = now + STILL_THERE_EVERY_S
      return undefined
    }
    const other = left ? calledRight : calledLeft
    if (!otherOccupied && (wasInMiddle || other)) { calledLeft = calledRight = wasInMiddle = false; next = undefined; return 'clearAllRound' }
    if (wasInMiddle && otherOccupied) { wasInMiddle = false; next = left ? 'carRight' : 'carLeft'; due = now + STILL_THERE_EVERY_S }
    else if (otherOccupied && other) { next = 'stillThere'; due = now + STILL_THERE_EVERY_S }
    else { next = undefined; wasInMiddle = false }
    return left ? 'clearLeft' : 'clearRight'
  }

  function emit(left: number, right: number, now: number): Call | undefined {
    const c = next
    if (c === undefined || now < due || !valid(c, left, right)) return undefined
    switch (c) {
      case 'inTheMiddle': calledLeft = calledRight = wasInMiddle = true; return hold(c, now)
      case 'threeWideOnLeft': calledRight = true; return hold(c, now)
      case 'threeWideOnRight': calledLeft = true; return hold(c, now)
      case 'carLeft': calledLeft = true; return hold(c, now)
      case 'carRight': calledRight = true; return hold(c, now)
      case 'clearAllRound': {
        const spoke = calledLeft || calledRight
        calledLeft = calledRight = wasInMiddle = false
        next = undefined
        return spoke ? c : undefined
      }
      case 'clearLeft': return clear(true, right > 0, now)
      case 'clearRight': return clear(false, left > 0, now)
      case 'stillThere':
        if (!calledLeft && !calledRight) { next = undefined; return undefined }
        due = now + STILL_THERE_EVERY_S
        return c
    }
  }

  return {
    reset,
    /** `active` falso (parado, en boxes…) lo borra todo y no dice nada. */
    observe(look: { nowS: number; active: boolean; left: number; right: number }): Call | undefined {
      if (!look.active) { reset(); return undefined }
      const left = Math.min(2, Math.max(0, look.left)), right = Math.min(2, Math.max(0, look.right))
      decide(left, right, look.nowS)
      const out = emit(left, right, look.nowS)
      prevLeft = left; prevRight = right
      return out
    },
  }
}

const MIN_SPEED_KMH = 36
// AiMotor usa 43,2 km/h; así no se cantaban los adelantamientos con mucha diferencia de ritmo (clases distintas, salida de carrera)
const MAX_CLOSING_KMH = 90
const ALONGSIDE_M = 5.5
const MIN_LANE_M = 1
// shortcut: AiMotor no acota el ancho; aquí un coche a más de 7 m al lado se toma por otro tramo de pista. Subir si hay circuitos muy anchos.
const MAX_LANE_M = 7
const CLOSING_SMOOTH = 0.2
const MAX_GAP_STEP_M = 25
const MAX_BEAT_S = 0.5
const MIN_HEADING_M = 3
const HEADING_FRESH_S = 1.5
const HAND_EVIDENCE = 3 // puntos de giro que fijan hacia qué lado crece el eje x
const HAND_WAIT_S = 30 // sin pruebas tras tanto rodar, se usa la convención por defecto

export interface SpotterState { active: boolean; left: number; right: number; aheadM?: number; behindM?: number; lastCall?: Call; lastCallAgoS?: number }

/** Posiciones de los coches (mundo x, z) → coches a cada lado. Sin sensor de proximidad: todo sale de la geometría. */
export function createSpotter(clock: () => number = () => performance.now() / 1000, saved?: { get(): 1 | -1 | undefined; set(h: 1 | -1): void }) {
  const caller = createCaller()
  let hist: { t: number; x: number; z: number }[] = []
  let kmh = 0
  let hand: 1 | -1 = saved?.get() ?? 1 // +1: derecha = (fz, −fx) (x a la derecha, z al frente); −1: el eje al revés. Se aprende al conducir y se recuerda.
  let handSure = saved?.get() !== undefined // sin saber de qué lado crece el eje, derecha e izquierda saldrían cambiadas: no se canta hasta saberlo
  let handScore = 0
  let drivenS = 0
  const prev = new Map<number, { ahead: number; t: number; closing: number }>()
  let lastCall: Call | undefined, lastCallAt = -Infinity
  let state: SpotterState = { active: false, left: 0, right: 0 }
  let seenAt = -Infinity
  let lastMotionAt: number | undefined

  /** Rumbo de marcha: del punto de hace más de 3 m al actual. */
  function heading(): { x: number; z: number } | undefined {
    const cur = hist.at(-1)
    if (!cur) return undefined
    for (let i = hist.length - 2; i >= 0; i--) {
      const dx = cur.x - hist[i].x, dz = cur.z - hist[i].z, d = Math.hypot(dx, dz)
      if (d >= MIN_HEADING_M) return { x: dx / d, z: dz / d }
    }
    return undefined
  }

  /** El giro del rumbo frente al volante dice hacia qué lado crece el eje x: positivo = derecha. */
  function learn(steer: number): void {
    if (hist.length < 6 || Math.abs(steer) < 0.03 || kmh < MIN_SPEED_KMH) return
    const a = hist[hist.length - 6], b = hist[hist.length - 3], c = hist[hist.length - 1]
    const v1x = b.x - a.x, v1z = b.z - a.z, v2x = c.x - b.x, v2z = c.z - b.z
    const n = Math.hypot(v1x, v1z) * Math.hypot(v2x, v2z)
    if (n < 1) return
    const cross = (v1x * v2z - v1z * v2x) / n
    handScore += -Math.sign(cross) * Math.sign(steer) * Math.min(1, Math.abs(cross) * 20)
    if (Math.abs(handScore) > HAND_EVIDENCE) {
      const h = handScore > 0 ? 1 : -1
      if (!handSure || h !== hand) saved?.set(h)
      hand = h
      handSure = true
    }
  }

  return {
    /** Última velocidad y volante del coche (positivo = derecha). */
    motion(speedKmh: number, steer: number): void {
      kmh = speedKmh
      learn(steer)
      if (kmh >= MIN_SPEED_KMH) { const n = clock(); if (lastMotionAt !== undefined && n - lastMotionAt < 1) drivenS += n - lastMotionAt; lastMotionAt = n }
    },
    /** Una foto de la parrilla: yo (x, z) y `flat` = [casilla, x, z, …]. Devuelve la llamada, si toca. */
    update(me: [number, number], flat: number[], tsMs: number): Call | undefined {
      const t = tsMs / 1000, now = clock()
      if (me[0] === 0 && me[1] === 0) return undefined
      hist.push({ t, x: me[0], z: me[1] })
      hist = hist.filter((h) => t - h.t <= 2)
      const h = heading()
      const moving = kmh >= MIN_SPEED_KMH
      let left = 0, right = 0, ahead: number | undefined, behind: number | undefined
      let leftSlow = false, rightSlow = false
      const seenSlots = new Set<number>()
      if (h) {
        seenAt = now
        for (let i = 0; i + 2 < flat.length; i += 3) {
          const slot = flat[i], dx = flat[i + 1] - me[0], dz = flat[i + 2] - me[1]
          seenSlots.add(slot)
          const fwd = dx * h.x + dz * h.z
          const side = hand * (dx * h.z - dz * h.x) // + derecha
          const p = prev.get(slot)
          let closing = p?.closing ?? 0
          if (p && t - p.t > 0 && t - p.t <= MAX_BEAT_S && Math.abs(fwd - p.ahead) <= MAX_GAP_STEP_M) closing = CLOSING_SMOOTH * (Math.abs(fwd - p.ahead) / (t - p.t)) * 3.6 + (1 - CLOSING_SMOOTH) * closing
          prev.set(slot, { ahead: fwd, t, closing })
          if (Math.abs(side) <= MAX_LANE_M) {
            if (fwd > 0 && (ahead === undefined || fwd < ahead)) ahead = fwd
            if (fwd < 0 && (behind === undefined || -fwd < behind)) behind = -fwd
          }
          if (Math.abs(fwd) <= ALONGSIDE_M && Math.abs(side) >= MIN_LANE_M && Math.abs(side) <= MAX_LANE_M) {
            const slow = closing <= MAX_CLOSING_KMH
            if (side > 0) { right++; rightSlow ||= slow } else { left++; leftSlow ||= slow }
          }
        }
        // un coche que pasa a toda velocidad por el lado no es un coche al lado
        if (!leftSlow) left = 0
        if (!rightSlow) right = 0
      }
      for (const slot of prev.keys()) if (!seenSlots.has(slot)) prev.delete(slot) // coches que ya no están
      const active = moving && h !== undefined && now - seenAt <= HEADING_FRESH_S && (handSure || drivenS >= HAND_WAIT_S)
      const call = caller.observe({ nowS: now, active, left, right })
      if (call) { lastCall = call; lastCallAt = now }
      state = { active, left, right, aheadM: ahead && Math.round(ahead), behindM: behind && Math.round(behind), lastCall, lastCallAgoS: lastCall ? Math.round((now - lastCallAt) * 10) / 10 : undefined }
      return call
    },
    state: (): SpotterState => state,
    reset(): void { caller.reset(); hist = []; prev.clear(); state = { active: false, left: 0, right: 0 }; handScore = 0; drivenS = 0; lastMotionAt = undefined; hand = saved?.get() ?? 1; handSure = saved?.get() !== undefined },
  }
}
