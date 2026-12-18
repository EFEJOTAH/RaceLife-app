import { describe, expect, test } from 'vitest'
import type { Vehicle } from '../domain/types'
import { enrichVehicle, type EnrichDeps } from './enrich'

const veh = (o: Partial<Vehicle> = {}): Vehicle => ({ id: 'v1', make: 'Toyota', model: 'AE86', type: 'virtual', updatedAt: 5, ...o })
const png = { bytes: new Uint8Array([1, 2, 3]).buffer as ArrayBuffer, mime: 'image/png' }

function setup(over: Partial<EnrichDeps> = {}) {
  const saved: Array<{ input: Record<string, unknown>; photo?: unknown }> = []
  const queries: string[] = []
  const deps: EnrichDeps = {
    findImage: async (q) => {
      queries.push(q)
      return { blob: new Blob(['x']), credit: 'Autor · CC BY 4.0 · Wikimedia Commons' }
    },
    toPng: async () => png,
    save: async (input, photo) => {
      saved.push({ input: input as Record<string, unknown>, photo })
    },
    ...over,
  }
  return { deps, saved, queries }
}

describe('enrichVehicle', () => {
  test('pone el país por la marca y la foto descargada convertida a PNG, con su crédito', async () => {
    const { deps, saved, queries } = setup()
    const r = await enrichVehicle(veh(), deps)
    expect(r).toEqual({ photo: true, country: true })
    expect(queries).toEqual(['Toyota AE86'])
    expect(saved).toHaveLength(1)
    expect(saved[0].input).toMatchObject({ id: 'v1', country: 'JP', photoCredit: 'Autor · CC BY 4.0 · Wikimedia Commons' })
    expect('updatedAt' in saved[0].input).toBe(false)
    expect(saved[0].photo).toEqual(png)
  })

  test('con IA, usa su consulta y su país cuando la marca no se conoce', async () => {
    const { deps, saved, queries } = setup({ describe: async () => ({ query: 'Marca Rara Modelo X', country: 'sk' }) })
    await enrichVehicle(veh({ make: 'Marca Rara' }), deps)
    expect(queries[0]).toBe('Marca Rara Modelo X')
    expect(saved[0].input.country).toBe('SK')
  })

  test('si la IA falla, sigue con marca y modelo', async () => {
    const { deps, queries } = setup({ describe: async () => { throw new Error('limite') } })
    const r = await enrichVehicle(veh(), deps)
    expect(queries).toEqual(['Toyota AE86'])
    expect(r.photo).toBe(true)
  })

  test('si la consulta de la IA no encuentra foto, prueba con marca y modelo', async () => {
    const asked: string[] = []
    const { deps } = setup({
      describe: async () => ({ query: 'Toyota Corolla Levin AE86' }),
      findImage: async (q) => {
        asked.push(q)
        return asked.length === 1 ? undefined : { blob: new Blob(['x']), credit: 'c · CC0 · Wikimedia Commons' }
      },
    })
    const r = await enrichVehicle(veh(), deps)
    expect(r.photo).toBe(true)
    expect(asked).toEqual(['Toyota Corolla Levin AE86', 'Toyota AE86'])
  })

  test('un vehículo que ya tiene foto y país no se toca ni consulta nada', async () => {
    const { deps, saved, queries } = setup()
    const r = await enrichVehicle(veh({ photoId: 'p1', country: 'JP' }), deps)
    expect(r).toEqual({ photo: false, country: false })
    expect(saved).toEqual([])
    expect(queries).toEqual([])
  })

  test('con foto pero sin país, solo completa el país y no descarga nada', async () => {
    const { deps, saved, queries } = setup()
    const r = await enrichVehicle(veh({ photoId: 'p1' }), deps)
    expect(r).toEqual({ photo: false, country: true })
    expect(queries).toEqual([])
    expect(saved[0].photo).toBeUndefined()
  })

  test('sin foto encontrada guarda igualmente el país', async () => {
    const { deps, saved } = setup({ findImage: async () => undefined })
    const r = await enrichVehicle(veh(), deps)
    expect(r).toEqual({ photo: false, country: true })
    expect(saved[0].input.country).toBe('JP')
    expect(saved[0].input.photoCredit).toBeUndefined()
  })

  test('si no se puede convertir a PNG no se guarda esa foto, pero sí el país', async () => {
    const { deps, saved } = setup({ toPng: async () => { throw new Error('imagen rota') } })
    const r = await enrichVehicle(veh(), deps)
    expect(r).toEqual({ photo: false, country: true })
    expect(saved[0].photo).toBeUndefined()
  })

  test('sin nada que guardar no llama a save', async () => {
    const { deps, saved } = setup({ findImage: async () => undefined })
    const r = await enrichVehicle(veh({ make: 'Marca Rara' }), deps)
    expect(r).toEqual({ photo: false, country: false })
    expect(saved).toEqual([])
  })

  describe('rehacer', () => {
    test('con redo, una foto descargada antes (tiene crédito) se vuelve a descargar y sustituye a la anterior', async () => {
      const { deps, saved, queries } = setup()
      const r = await enrichVehicle(veh({ photoId: 'p1', country: 'JP', photoCredit: 'Autor · CC0 · Wikimedia Commons' }), deps, { redo: true })
      expect(r.photo).toBe(true)
      expect(queries).toEqual(['Toyota AE86'])
      expect(saved[0].photo).toEqual(png)
    })

    test('con redo, la foto que subiste tú (sin crédito) no se toca', async () => {
      const { deps, saved, queries } = setup()
      const r = await enrichVehicle(veh({ photoId: 'mia', country: 'JP' }), deps, { redo: true })
      expect(r).toEqual({ photo: false, country: false })
      expect(saved).toEqual([])
      expect(queries).toEqual([])
    })

    test('sin redo, una foto descargada antes no se repite', async () => {
      const { deps, queries } = setup()
      await enrichVehicle(veh({ photoId: 'p1', country: 'JP', photoCredit: 'x' }), deps)
      expect(queries).toEqual([])
    })
  })
})
