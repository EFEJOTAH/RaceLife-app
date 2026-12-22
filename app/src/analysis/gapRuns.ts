/** Por debajo de esto (ms por metro) no se gana ni se pierde: es ruido. */
const NOISE = 0.2

export type GapKind = 'lose' | 'gain' | 'even'
export type GapRun = { from: number; to: number; kind: GapKind }

/** La vuelta en tramos seguidos según si el hueco con la referencia crece, baja o se queda igual. `step`: metros entre muestras. */
export function gapRuns(t: number[], ref: number[], step: number, half = 8): GapRun[] {
  const n = Math.min(t.length, ref.length)
  const runs: GapRun[] = []
  for (let i = 0; i < n - 1; i++) {
    const a = Math.max(0, i - half), b = Math.min(n - 1, i + half)
    const rate = (t[b] - ref[b] - (t[a] - ref[a])) / ((b - a) * step || 1)
    const kind: GapKind = rate > NOISE ? 'lose' : rate < -NOISE ? 'gain' : 'even'
    const last = runs[runs.length - 1]
    if (last?.kind === kind) last.to = i + 1
    else runs.push({ from: i, to: i + 1, kind })
  }
  return runs
}
