import { describe, expect, test } from 'vitest'
import { GroqError, parseRealCarSpecs } from '../ai/groq'
import type { Vehicle } from '../domain/types'
import { findCarText, pickWikiText, wikiSearchUrl } from '../lib/wiki'
import { adjustVehicleData, type SpecsDeps } from './specs'

const car = (o: Partial<Vehicle> = {}): Vehicle => ({ id: 'v1', make: 'Seat', model: 'Ibiza', year: 2008, type: 'real', updatedAt: 3, ...o })

function setup(over: Partial<SpecsDeps> = {}) {
  const saved: Array<Record<string, unknown>> = []
  const queries: string[] = []
  const deps: SpecsDeps = {
    findText: async (q) => {
      queries.push(q)
      return { title: 'SEAT Ibiza', text: 'The Ibiza 1.4 produces 85 PS' }
    },
    describe: async () => ({ powerHp: 85, category: 'Utilitario', country: 'ES', version: 'FR', notes: 'Motor: 1.4\nPeso: 1100 kg\n0-100: 9 s' }),
    save: async (input) => {
      saved.push(input as Record<string, unknown>)
    },
    ...over,
  }
  return { deps, saved, queries }
}

describe('adjustVehicleData: clase de competición por el nombre', () => {
  const rally = car({ make: 'Skoda', model: 'Fabia RS Rally2', year: 2022 })

  test('el nombre manda sobre lo que conteste la IA', async () => {
    const { deps, saved } = setup({ describe: async () => ({ powerHp: 290, category: 'Deportivo', subcategory: 'Coupé' }) })
    await adjustVehicleData(rally, deps)
    expect(saved[0]).toMatchObject({ category: 'Rally2', subcategory: 'Rally', powerHp: 290 })
  })

  test('se rellena aunque la IA falle o no haya clave', async () => {
    const { deps, saved } = setup({ describe: async () => { throw new Error('sin clave') } })
    const r = await adjustVehicleData(rally, deps)
    expect(r.fields).toEqual(['categoría', 'subcategoría'])
    expect(saved[0]).toMatchObject({ category: 'Rally2', subcategory: 'Rally' })
  })
})

describe('adjustVehicleData', () => {
  test('rellena lo que falta con modelo y año en la consulta, y guarda sin tocar updatedAt', async () => {
    const { deps, saved, queries } = setup()
    const r = await adjustVehicleData(car(), deps)
    expect(queries).toEqual(['Seat Ibiza 2008'])
    expect(r.fields.sort()).toEqual(['categoría', 'ficha técnica', 'país', 'potencia', 'versión'])
    expect(saved[0]).toMatchObject({ id: 'v1', powerHp: 85, category: 'Utilitario', country: 'ES', version: 'FR' })
    expect('updatedAt' in saved[0]).toBe(false)
  })

  test('no sobrescribe lo que ya tienes, salvo que se pida corregir', async () => {
    const { deps, saved } = setup()
    const mine = car({ powerHp: 90, category: 'Mi categoría', subcategory: 'Mía', country: 'ES', version: 'Mía', notes: 'Mis notas' })
    expect(await adjustVehicleData(mine, deps)).toEqual({ fields: [], reason: 'complete' })
    expect(saved).toEqual([])
    const r = await adjustVehicleData(mine, deps, { overwrite: true })
    expect(r.fields.sort()).toEqual(['categoría', 'potencia', 'versión'])
    expect(saved[0]).toMatchObject({ powerHp: 85, category: 'Utilitario' })
  })

  test('un coche de simulador también se rellena con los datos de su modelo real', async () => {
    const { deps, queries } = setup()
    expect((await adjustVehicleData(car({ type: 'virtual' }), deps)).fields.length).toBeGreaterThan(0)
    expect(queries.length).toBe(1)
  })

  test('sin texto en Wikipedia, o si la IA falla, no se guarda nada', async () => {
    const a = setup({ findText: async () => undefined, describe: async () => { throw new Error('sin datos') } })
    expect((await adjustVehicleData(car(), a.deps)).reason).toBe('ai')
    const b = setup({ describe: async () => { throw new Error('limite') } })
    expect((await adjustVehicleData(car(), b.deps)).reason).toBe('ai')
    expect(a.saved.length + b.saved.length).toBe(0)
  })

  test('si la IA no aporta nada nuevo, no guarda', async () => {
    const { deps, saved } = setup({ describe: async () => ({ powerHp: 85 }) })
    const r = await adjustVehicleData(car({ powerHp: 85, category: 'x', subcategory: 'y', country: 'ES', version: 'v', notes: 'n' }), deps, { overwrite: true })
    expect(r).toEqual({ fields: [], reason: 'no-data' })
    expect(saved).toEqual([])
  })
})

describe('parseRealCarSpecs', () => {
  test('acepta los campos válidos y descarta los absurdos', () => {
    expect(parseRealCarSpecs('{"powerHp": "85", "category": " Utilitario ", "country": "es", "subcategory": ""}')).toEqual({ powerHp: 85, category: 'Utilitario', country: 'ES' })
    expect(parseRealCarSpecs('{"powerHp": 99999, "category": "Berlina"}')).toEqual({ category: 'Berlina' })
  })
  test('sin ningún dato válido o sin JSON falla', () => {
    expect(() => parseRealCarSpecs('{"powerHp": 5}')).toThrow(GroqError)
    expect(() => parseRealCarSpecs('hola')).toThrow(GroqError)
    expect(() => parseRealCarSpecs(undefined)).toThrow(GroqError)
  })
})

describe('wiki', () => {
  test('la URL pide un solo artículo con su texto y CORS abierto', () => {
    const u = new URL(wikiSearchUrl('Seat Ibiza 2008', 'en'))
    expect(u.hostname).toBe('en.wikipedia.org')
    expect(u.searchParams.get('gsrsearch')).toBe('Seat Ibiza 2008')
    expect(u.searchParams.get('origin')).toBe('*')
    expect(u.searchParams.get('explaintext')).toBe('1')
  })
  test('pickWikiText coge el primer artículo con texto', () => {
    expect(pickWikiText({ query: { pages: { 1: { title: 'A', extract: '  hola  ' } } } })).toEqual({ title: 'A', text: 'hola' })
    expect(pickWikiText({ query: { pages: { 1: { title: 'A', extract: '' } } } })).toBeUndefined()
    expect(pickWikiText({})).toBeUndefined()
  })
  test('findCarText prueba en español si en inglés no hay nada, y no lanza si falla la red', async () => {
    const urls: string[] = []
    const fetcher = (async (url: string) => {
      urls.push(url)
      return url.includes('//en.') ? { ok: true, json: async () => ({}) } : { ok: true, json: async () => ({ query: { pages: { 7: { title: 'Seat Ibiza', extract: 'texto' } } } }) }
    }) as unknown as typeof fetch
    expect(await findCarText('x', { fetch: fetcher })).toEqual({ title: 'Seat Ibiza', text: 'texto' })
    expect(urls).toHaveLength(2)
    const broken = (async () => { throw new Error('offline') }) as unknown as typeof fetch
    expect(await findCarText('x', { fetch: broken })).toBeUndefined()
  })
})
