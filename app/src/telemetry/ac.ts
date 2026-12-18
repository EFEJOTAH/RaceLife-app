/**
 * Telemetría UDP de Assetto Corsa («remote telemetry», puerto 9996). La app de escritorio manda un saludo y AC contesta con el coche
 * y el circuito; después, al suscribirse a los «spot events», AC envía un paquete por cada vuelta completada.
 * Los textos son UTF-16 con 50 caracteres como máximo.
 */
export const AC_PORT = 9996
export const AC_SIM = 'Assetto Corsa'

const OP_HANDSHAKE = 0
const OP_SUBSCRIBE_SPOT = 2

export type AcSession = { car: string; driver: string; track: string; trackConfig: string }
export type AcLap = { lap: number; ms: number; car: string; driver: string; /** ausente = el coche 0, el tuyo */ carId?: number }
/** AC avisa de las vueltas de todos los coches, también los de la IA: la tuya es la del coche 0 o la de tu nombre de piloto. */
export const isOwnLap = (lap: AcLap, session?: AcSession): boolean => !lap.carId || lap.driver === session?.driver
export type AcPacket = { type: 'session'; session: AcSession } | { type: 'lap'; lap: AcLap }

/** Paquete de 12 bytes (identificador, versión, operación) que se manda a AC. */
function request(op: number): Uint8Array {
  const b = new DataView(new ArrayBuffer(12))
  b.setInt32(0, 1, true)
  b.setInt32(4, 1, true)
  b.setInt32(8, op, true)
  return new Uint8Array(b.buffer)
}
export const handshakeRequest = (): Uint8Array => request(OP_HANDSHAKE)
export const subscribeLapsRequest = (): Uint8Array => request(OP_SUBSCRIBE_SPOT)

function text(v: DataView, offset: number): string {
  let out = ''
  for (let i = 0; i < 50; i++) {
    const c = v.getUint16(offset + i * 2, true)
    if (c === 0 || c === 0x25) break // fin del texto: AC rellena con 0 o con «%»
    out += String.fromCharCode(c)
  }
  return out.trim()
}

/** Interpreta un paquete recibido de AC; devuelve undefined si no es ni la respuesta al saludo (408 bytes) ni una vuelta (212). */
export function parseAcPacket(bytes: Uint8Array): AcPacket | undefined {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes.byteLength === 408) {
    return { type: 'session', session: { car: text(v, 0), driver: text(v, 100), track: text(v, 208), trackConfig: text(v, 308) } }
  }
  if (bytes.byteLength === 212) {
    const ms = v.getInt32(208, true)
    if (ms < 1) return undefined
    const carId = v.getInt32(0, true)
    return { type: 'lap', lap: { lap: v.getInt32(4, true), driver: text(v, 8), car: text(v, 108), ms, ...(carId ? { carId } : {}) } }
  }
  return undefined
}

const title = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

/** «ks_ferrari_488_gt3» → marca «Ferrari», modelo «488 GT3». Es solo una primera propuesta: luego se puede editar en el Garaje. */
export function carFromId(id: string): { make: string; model: string } {
  const tokens = id.replace(/^ks_/i, '').split(/[_\s]+/).filter(Boolean)
  const make = tokens[0] ?? id
  const fmt = (t: string) => (/\d/.test(t) && t.length <= 4 ? t.toUpperCase() : title(t))
  const model = tokens.slice(1).map(fmt).join(' ')
  return { make: make.length <= 3 ? make.toUpperCase() : title(make), model: model || title(make) }
}

/** «monza» + «junior» → «Monza (Junior)»; los id llevan guiones bajos («spa», «ks_nordschleife»). */
export function trackName(track: string, config: string): string {
  const words = (s: string) => s.replace(/^ks_/i, '').split(/[_\s]+/).filter(Boolean).map(title).join(' ')
  return config ? `${words(track)} (${words(config)})` : words(track)
}
