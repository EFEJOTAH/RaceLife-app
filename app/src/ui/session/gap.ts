import { fmtSec } from '../../lib/format'

/** Menos de esto (ms) es ruido: ni pierdes ni ganas. */
export const NOISE_MS = 30

/** Diferencia de tiempo con signo: + pierdes, − ganas. */
export const secs = (ms: number) => `${ms > 0 ? '+' : ms < 0 ? '−' : ''}${fmtSec(ms)} s`

/** gain / lose / even según lo que se gana o se pierde. */
export const tone = (ms: number) => (ms > NOISE_MS ? 'lose' : ms < -NOISE_MS ? 'gain' : 'even')
