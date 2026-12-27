// Cuentas de ingeniero que se piden de viva voz: con sus números, sin IA. Son física de punto, sin aerodinámica ni desnivel.
import { plain } from '../lib/text'

const G = 9.81
const fmt = (n: number, d = 0) => n.toLocaleString('es-ES', { maximumFractionDigits: d, minimumFractionDigits: 0, useGrouping: false })
const num = (s: string) => Number(s.replace(',', '.'))
const N = String.raw`(\d+(?:[.,]\d+)?)`

/** La cuenta que se pide, hecha; undefined si no es una de las que sabe. */
export function calcSaid(question: string): string | undefined {
  const q = plain(question).replace(/[¿?¡!]/g, '')
  const g = q.match(new RegExp(`${N} ?g\\b`))

  const brake = q.match(new RegExp(`(?:fren|metros|distancia|bajar).*?\\bde ${N}(?: ?km/?h| kilometros por hora)? a ${N}`))
  if (brake) {
    const [v1, v0] = [num(brake[1]) / 3.6, num(brake[2]) / 3.6]
    const a = g ? num(g[1]) : 1.5
    if (v1 <= v0 || !a) return undefined
    return `De ${brake[1]} a ${brake[2]} con ${fmt(a, 1)} g de media: ${fmt((v1 ** 2 - v0 ** 2) / (2 * a * G))} metros y ${fmt((v1 - v0) / (a * G), 1)} segundos.${g ? '' : ' He puesto 1,5 g, lo normal en un GT; un coche de calle anda por 1 y un Fórmula 1 pasa de 4.'}`
  }

  const corner = q.match(new RegExp(`radio (?:de )?${N}|${N} metros de radio`))
  if (corner) {
    const r = num(corner[1] ?? corner[2]), a = g ? num(g[1]) : 1.5
    if (!r || !a) return undefined
    return `En una curva de ${fmt(r)} metros de radio, con ${fmt(a, 1)} g laterales, el límite está en ${fmt(Math.sqrt(a * G * r) * 3.6)} kilómetros por hora.${g ? '' : ' He puesto 1,5 g, lo de un GT sin mucha carga.'}`
  }

  const travel = q.match(new RegExp(`${N} ?(decimas|milisegundos|segundos?|s\\b).*?\\ba ${N}`))
  if (travel && /metros|distancia|recorr/.test(q)) {
    const t = num(travel[1]) * (travel[2] === 'decimas' ? 0.1 : travel[2] === 'milisegundos' ? 0.001 : 1)
    return `A ${travel[3]} kilómetros por hora, en ${fmt(t, 3)} segundos recorres ${fmt((num(travel[3]) / 3.6) * t, 1)} metros.`
  }

  const unit = q.match(new RegExp(`${N} ?(psi|libras|bar|bares)\\b`))
  if (unit && /\ba (psi|libras|bar|bares)\b|en (psi|libras|bar|bares)\b|cuant[oa]s? (son|psi|bar)/.test(q)) {
    const psi = /psi|libras/.test(unit[2])
    return psi ? `${unit[1]} psi son ${fmt(num(unit[1]) / 14.504, 2)} bares.` : `${unit[1]} bares son ${fmt(num(unit[1]) * 14.504, 1)} psi.`
  }
  return undefined
}
