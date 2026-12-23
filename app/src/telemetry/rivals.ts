// Los coches de delante y de detrás: a cuánto tiempo están y cuánto se acercan o se alejan por vuelta.
// El juego da la posición de cada coche (x, z) pero no el hueco: se mide proyectando cada coche sobre MI trazado de la última vuelta
// completa y leyendo cuánto tiempo hay entre su punto y el mío con mi propio ritmo (así lo hacen los «relativos» de los simuladores).
import { dec } from '../lib/format'
export interface RivalGap {
  /** casilla del coche en el juego (el juego no da nombres) */
  slot: number
  /** segundos hasta él con tu ritmo */
  gap: number
  meters: number
  /** segundos por vuelta: negativo = se acerca, positivo = se aleja; undefined si aún no hay datos para medirlo */
  trend?: number
}

interface Pt { x: number; z: number; s: number; t: number }

const MIN_STEP_M = 5
const MAX_JUMP_M = 100 // más que esto entre dos muestras es un teletransporte (boxes, reinicio)
const MAX_OFF_M = 30 // a más distancia del trazado no está en pista (boxes, fuera)
const MAX_GAP_S = 60
const SPAN_S = 20 // tiempo mínimo para dar una tendencia
const WINDOW_S = 90
const STALE_MS = 5000

const wrap = (v: number, total: number) => (v > total / 2 ? v - total : v < -total / 2 ? v + total : v)

export function createRivals() {
  let line: Pt[] = []
  let building: Pt[] = []
  let lapMs = 0
  let length = 0
  let me: { x: number; z: number } | undefined
  let seen = -Infinity
  const hist = new Map<number, { ts: number; gap: number }[]>()
  let now: { slot: number; gap: number; meters: number }[] = []

  /** Dónde está un punto sobre la línea: metros recorridos, tiempo y distancia al trazado. */
  function project(x: number, z: number) {
    let best: { s: number; t: number; d: number } | undefined
    for (let i = 0; i < line.length; i++) {
      const a = line[i]
      const wraps = i === line.length - 1
      const b = wraps ? { x: line[0].x, z: line[0].z, s: length, t: lapMs } : line[i + 1]
      const dx = b.x - a.x, dz = b.z - a.z
      const len2 = dx * dx + dz * dz
      const k = len2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / len2)) : 0
      const d = Math.hypot(x - (a.x + dx * k), z - (a.z + dz * k))
      if (!best || d < best.d) best = { s: a.s + (b.s - a.s) * k, t: a.t + (b.t - a.t) * k, d }
    }
    return best
  }

  return {
    /** Mi posición, con cada muestra. */
    me(x: number, z: number, ts: number): void {
      if (!Number.isFinite(x) || !Number.isFinite(z)) return
      me = { x, z }
      const last = building[building.length - 1]
      if (!last) return void building.push({ x, z, s: 0, t: ts })
      const d = Math.hypot(x - last.x, z - last.z)
      if (d > MAX_JUMP_M) return void (building = [{ x, z, s: 0, t: ts }])
      if (d >= MIN_STEP_M) building.push({ x, z, s: last.s + d, t: ts })
    },
    /** Una vuelta terminada: si se cerró sobre sí misma, pasa a ser el trazado con el que se miden los huecos. */
    lap(ms: number): void {
      const first = building[0], last = building[building.length - 1]
      if (ms > 0 && first && last && building.length > 20 && last.s > 300 && Math.hypot(last.x - first.x, last.z - first.z) < 300) {
        line = building.map((p) => ({ ...p, t: ((p.t - first.t) / (last.t - first.t)) * ms * (last.s / (last.s + Math.hypot(last.x - first.x, last.z - first.z))) }))
        length = last.s + Math.hypot(last.x - first.x, last.z - first.z)
        lapMs = ms
      }
      building = last ? [{ x: last.x, z: last.z, s: 0, t: last.t }] : []
    },
    /** Todos los demás coches: [casilla, x, z, casilla, x, z…]. */
    rivals(r: number[], ts: number): void {
      if (!line.length || !me) return
      const mine = project(me.x, me.z)
      if (!mine || mine.d > MAX_OFF_M) return
      const found: typeof now = []
      for (let i = 0; i + 2 < r.length; i += 3) {
        const [slot, x, z] = [r[i], r[i + 1], r[i + 2]]
        if (!Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > 1e5 || Math.abs(z) > 1e5) continue
        const at = project(x, z)
        if (!at || at.d > MAX_OFF_M) continue
        const gap = wrap(at.t - mine.t, lapMs) / 1000
        if (Math.abs(gap) > MAX_GAP_S || Math.abs(gap) < 0.05) continue
        found.push({ slot, gap, meters: wrap(at.s - mine.s, length) })
      }
      for (const f of found) {
        const h = hist.get(f.slot) ?? []
        const prev = h[h.length - 1]
        // cambió de lado (adelantamiento) o dio un salto raro: la serie anterior ya no sirve
        if (prev && (Math.sign(prev.gap) !== Math.sign(f.gap) || Math.abs(prev.gap - f.gap) > 8)) h.length = 0
        h.push({ ts, gap: f.gap })
        while (h.length && ts - h[0].ts > WINDOW_S * 1000) h.shift()
        hist.set(f.slot, h)
      }
      for (const slot of hist.keys()) if (!found.some((f) => f.slot === slot)) hist.delete(slot)
      now = found
      seen = ts
    },
    /** Los más cercanos delante y detrás, con su hueco y su tendencia. */
    near(ts: number, per = 3): { ahead: RivalGap[]; behind: RivalGap[] } | undefined {
      if (!line.length) return undefined
      if (ts - seen > STALE_MS) return { ahead: [], behind: [] }
      const trend = (slot: number): number | undefined => {
        const h = hist.get(slot)
        if (!h || h.length < 8 || (h[h.length - 1].ts - h[0].ts) / 1000 < SPAN_S) return undefined
        const xs = h.map((p) => (p.ts - h[0].ts) / 1000), ys = h.map((p) => Math.abs(p.gap))
        const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length
        const den = xs.reduce((a, x) => a + (x - mx) ** 2, 0)
        if (!den) return undefined
        const perLap = (xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / den) * (lapMs / 1000)
        return Math.abs(perLap) < 0.05 ? 0 : Math.round(perLap * 10) / 10
      }
      const pick = (list: typeof now) => list.slice(0, per).map((f) => ({ slot: f.slot, gap: Math.round(Math.abs(f.gap) * 10) / 10, meters: Math.round(Math.abs(f.meters)), trend: trend(f.slot) }))
      return { ahead: pick(now.filter((f) => f.gap > 0).sort((a, b) => a.gap - b.gap)), behind: pick(now.filter((f) => f.gap < 0).sort((a, b) => b.gap - a.gap)) }
    },
    reset(): void {
      line = []
      building = []
      me = undefined
      hist.clear()
      now = []
      seen = -Infinity
    },
  }
}

const num = (n: number) => dec(n)
const ORDINAL = ['el primero', 'el segundo', 'el tercero']

/** El texto que ve el ingeniero: cada coche con su hueco y si se acerca o se aleja. */
export function rivalsText(r: ReturnType<ReturnType<typeof createRivals>['near']>, per = 3): string {
  if (!r) return 'Rivales: todavía no puedo medir huecos; hace falta completar una vuelta limpia para conocer el trazado.'
  if (!r.ahead.length && !r.behind.length) return 'Rivales: no hay ningún coche a menos de 60 s delante ni detrás (o el juego no da las posiciones de los demás coches).'
  const one = (g: RivalGap, i: number, front: boolean) => {
    let t = `${ORDINAL[i] ?? `el ${i + 1}º`} a ${num(g.gap)} s (${g.meters} m)`
    if (g.trend === undefined) t += ', tendencia aún sin medir (hacen falta unos 20 s seguidos)'
    else if (g.trend === 0) t += ', a tu mismo ritmo (el hueco no cambia)'
    else {
      const closing = g.trend < 0
      t += `, ${closing ? (front ? 'lo estás alcanzando' : 'se te acerca') : front ? 'se te escapa' : 'lo estás dejando atrás'} ${num(Math.abs(g.trend))} s por vuelta`
      if (closing && g.gap / Math.abs(g.trend) <= 30) t += `, ${front ? 'lo alcanzas' : 'te alcanza'} en unas ${Math.max(1, Math.round(g.gap / Math.abs(g.trend)))} vueltas si nada cambia`
    }
    return t
  }
  const side = (name: string, list: RivalGap[], front: boolean) => `${name}: ${list.length ? list.slice(0, per).map((g, i) => one(g, i, front)).join('; ') : 'nadie cerca'}.`
  return `Rivales cercanos (hueco medido con tu ritmo en este trazado; el juego no da nombres, se les nombra por su orden). ${side('Delante', r.ahead, true)} ${side('Detrás', r.behind, false)}`
}
