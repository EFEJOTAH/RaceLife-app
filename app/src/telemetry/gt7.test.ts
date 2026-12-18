import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'

// gt7.cjs es el lector de la app de escritorio (Node); aquí se prueba su descifrado y la conversión a eventos
const gt7 = createRequire(import.meta.url)('../../../desktop/gt7.cjs') as {
  salsa20(key: Buffer, nonce: Buffer, data: Buffer): Buffer
  decrypt(msg: Buffer): Buffer | undefined
  createConverter(emit: (e: Record<string, unknown>) => void): (p: Buffer, now?: number) => void
}

/** Paquete GT7 de prueba cifrado igual que lo hace la consola. */
function packet(fields: { lap: number; lastLapMs: number; mps: number; car: number; id?: number; flags?: number }): Buffer {
  const p = Buffer.alloc(296)
  p.writeUInt32LE(0x47375330, 0)
  p.writeFloatLE(7200, 0x3c)
  p.writeFloatLE(41.5, 0x44)
  p.writeFloatLE(fields.mps, 0x4c)
  p.writeFloatLE(6.4, 0x54) // presión de aceite: no es la velocidad
  p.writeInt32LE(fields.id ?? 1, 0x70)
  p.writeInt16LE(fields.lap, 0x74)
  p.writeInt32LE(fields.lastLapMs, 0x7c)
  p[0x8e] = fields.flags ?? 1
  p[0x90] = 3
  p[0x91] = 255
  p.writeInt32LE(fields.car, 0x124)
  const iv1 = 0x12345678
  const nonce = Buffer.alloc(8)
  nonce.writeUInt32LE((iv1 ^ 0xdeadbeaf) >>> 0, 0)
  nonce.writeUInt32LE(iv1, 4)
  const key = Buffer.from('Simulator Interface Packet GT7 ver 0.0').subarray(0, 32)
  const enc = gt7.salsa20(key, nonce, p)
  enc.writeUInt32LE(iv1, 0x40) // el vector de inicio viaja a la vista dentro del paquete
  return enc
}

describe('gt7', () => {
  it('Salsa20 cumple el vector de prueba de eSTREAM', () => {
    const key = Buffer.alloc(32)
    key[0] = 0x80
    expect(gt7.salsa20(key, Buffer.alloc(8), Buffer.alloc(16)).toString('hex')).toBe('e3be8fdd8beca2e3ea8ef9475b29a6e7')
  })

  it('descifra un paquete y rechaza basura', () => {
    expect(gt7.decrypt(packet({ lap: 1, lastLapMs: 0, mps: 10, car: 7 }))).toBeDefined()
    expect(gt7.decrypt(Buffer.alloc(296, 1))).toBeUndefined()
    expect(gt7.decrypt(Buffer.alloc(10))).toBeUndefined()
  })

  it('emite muestras y una vuelta al cambiar el contador', () => {
    const events: Array<Record<string, unknown>> = []
    const convert = gt7.createConverter((e) => events.push(e))
    const dec = (f: Parameters<typeof packet>[0]) => gt7.decrypt(packet(f))!
    convert(dec({ lap: 1, lastLapMs: 0, mps: 10, car: 42, id: 100 }))
    convert(dec({ lap: 1, lastLapMs: 0, mps: 10, car: 42, id: 160 }))
    convert(dec({ lap: 2, lastLapMs: 81234, mps: 10, car: 42, id: 220 }))
    const laps = events.filter((e) => e.type === 'lap')
    expect(laps).toEqual([{ type: 'lap', game: 'Gran Turismo 7', lap: 1, ms: 81234, car: 'gt7 Coche 42', track: 'Gran Turismo 7' }])
    const last = events.filter((e) => e.type === 'sample').pop()!
    expect(last.dist).toBeCloseTo(20) // 120 paquetes a 60 por segundo: 2 s a 10 m/s
    expect(last.ts).toBeCloseTo(2000)
    expect(last.kmh).toBeCloseTo(36)
    expect(last.rpm).toBeCloseTo(7200)
    expect(last.fuel).toBeCloseTo(41.5)
    expect(last.gas).toBe(1)
  })

  it('en pausa o fuera de pista no manda muestras ni suma distancia, y descarta paquetes desordenados', () => {
    const events: Array<Record<string, unknown>> = []
    const convert = gt7.createConverter((e) => events.push(e))
    const dec = (id: number, flags = 1) => gt7.decrypt(packet({ lap: 1, lastLapMs: 0, mps: 10, car: 1, id, flags }))!
    convert(dec(60))
    convert(dec(120, 3)) // pausa
    convert(dec(180, 0)) // menú
    convert(dec(240))
    convert(dec(200)) // llega tarde
    expect(events.map((e) => e.dist)).toEqual([0, 10])
  })
})
