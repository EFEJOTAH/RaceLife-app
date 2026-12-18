import { beforeEach, describe, expect, test, vi } from 'vitest'
import { db } from '../db/db'
import { saveCircuit } from '../db/repo'

vi.mock('../ai/key', () => ({ getGroqKey: vi.fn() }))
vi.mock('../ai/groq', () => ({ describeCircuit: vi.fn(), suggestPhotoQueries: vi.fn() }))

import { describeCircuit } from '../ai/groq'
import { getGroqKey } from '../ai/key'
import { fillCircuitData } from './autoFill'

const key = vi.mocked(getGroqKey)
const ai = vi.mocked(describeCircuit)

beforeEach(async () => {
  await db.circuits.clear()
  key.mockReset()
  ai.mockReset()
})

describe('fillCircuitData', () => {
  test('la bandera sale del país que ya tiene el circuito, sin preguntar a la IA', async () => {
    const c = await saveCircuit({ name: 'Monza', kind: 'circuit', country: 'Italia', lengthKm: 5.8, notes: 'Autódromo histórico.' })
    const r = await fillCircuitData(c)
    expect(r).toEqual({ fields: ['bandera'] })
    expect(ai).not.toHaveBeenCalled()
    expect((await db.circuits.get(c.id))?.countryCode).toBe('IT')
  })

  test('con clave, la IA rellena país, bandera, longitud y descripción', async () => {
    key.mockResolvedValue({ key: 'k', model: 'm' })
    ai.mockResolvedValue({ countryCode: 'FR', lengthKm: 4.6, notes: 'Tramo de asfalto en Alsacia.' })
    const c = await saveCircuit({ name: 'Circuito de Alsacia', kind: 'circuit' })
    const r = await fillCircuitData(c)
    expect(r.fields).toEqual(['país y bandera', 'longitud', 'descripción'])
    expect(await db.circuits.get(c.id)).toMatchObject({ countryCode: 'FR', country: 'Francia', lengthKm: 4.6, notes: 'Tramo de asfalto en Alsacia.' })
  })

  test('en un tramo la IA no pone la longitud (la mide la telemetría y decide si un tramo se terminó)', async () => {
    key.mockResolvedValue({ key: 'k', model: 'm' })
    ai.mockResolvedValue({ countryCode: 'FR', lengthKm: 12.5, notes: 'Tramo de asfalto en Alsacia.' })
    const c = await saveCircuit({ name: 'Alsacia Obersteigen', kind: 'stage' })
    const r = await fillCircuitData(c)
    expect(r.fields).toEqual(['país y bandera', 'descripción'])
    expect((await db.circuits.get(c.id))?.lengthKm).toBeUndefined()
  })

  test('nunca pisa lo que ya hay (la longitud medida por la telemetría, el país escrito)', async () => {
    key.mockResolvedValue({ key: 'k', model: 'm' })
    ai.mockResolvedValue({ countryCode: 'DE', lengthKm: 9, notes: 'Otra descripción.' })
    const c = await saveCircuit({ name: 'Tramo', kind: 'stage', country: 'Francia', lengthKm: 4.6 })
    await fillCircuitData(c)
    expect(await db.circuits.get(c.id)).toMatchObject({ country: 'Francia', countryCode: 'FR', lengthKm: 4.6, notes: 'Otra descripción.' })
  })

  test('sin clave de Groq y sin nada que deducir, lo dice', async () => {
    key.mockResolvedValue(undefined)
    const c = await saveCircuit({ name: 'Tramo', kind: 'stage' })
    expect(await fillCircuitData(c)).toEqual({ fields: [], reason: 'no-key' })
  })
})
