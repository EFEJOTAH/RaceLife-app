import { describe, expect, test } from 'vitest'
import { describeCircuit, GroqError, parseCircuitInfo, parsePhotoQueries, suggestPhotoQueries } from './groq'

const reply = (content: string, status = 200) => Promise.resolve(new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status }))

describe('parseCircuitInfo', () => {
  test('país en código, longitud, descripción y tipo', () => {
    expect(parseCircuitInfo('{"country":"fr","lengthKm":"4,6","notes":"Tramo de asfalto en Alsacia, cerca de Obersteigen.","kind":"stage"}')).toEqual({
      countryCode: 'FR', lengthKm: 4.6, notes: 'Tramo de asfalto en Alsacia, cerca de Obersteigen.', kind: 'stage',
    })
  })

  test('descarta lo inválido y falla si no queda nada', () => {
    expect(parseCircuitInfo('{"country":"FR","lengthKm":99999,"notes":"No especificado","kind":"otro"}')).toEqual({ countryCode: 'FR' })
    expect(() => parseCircuitInfo('{"country":"Francia","lengthKm":0}')).toThrow(GroqError)
    expect(() => parseCircuitInfo('no es json')).toThrow(GroqError)
  })
})

describe('parsePhotoQueries', () => {
  test('hasta tres búsquedas, sin repetidos ni textos demasiado cortos', () => {
    expect(parsePhotoQueries('{"queries":["Obersteigen Alsace","Obersteigen Alsace","x","Obersteigen rally stage","más","otra búsqueda"]}')).toEqual(['Obersteigen Alsace', 'Obersteigen rally stage', 'más'])
    expect(() => parsePhotoQueries('{"queries":[]}')).toThrow(GroqError)
  })
})

describe('describeCircuit', () => {
  test('usa el modelo con búsqueda en internet y, si falla, el normal', async () => {
    const models: string[] = []
    const fetchFake = (async (_url: string, init: RequestInit) => {
      const m = JSON.parse(String(init.body)).model as string
      models.push(m)
      return m === 'openai/gpt-oss-120b' ? reply('sin datos') : reply('{"country":"IT","lengthKm":5.793}')
    }) as unknown as typeof fetch
    expect(await describeCircuit({ name: 'Monza' }, 'k', 'llama', { fetch: fetchFake })).toEqual({ countryCode: 'IT', lengthKm: 5.793 })
    expect(models).toEqual(['openai/gpt-oss-120b', 'llama'])
  })

  test('una clave no válida no se reintenta con otro modelo', async () => {
    let calls = 0
    const fetchFake = (async () => { calls++; return reply('', 401) }) as unknown as typeof fetch
    await expect(describeCircuit({ name: 'Monza' }, 'k', 'llama', { fetch: fetchFake })).rejects.toThrow('clave')
    expect(calls).toBe(1)
  })
})

describe('suggestPhotoQueries', () => {
  test('devuelve las búsquedas que propone la IA', async () => {
    const fetchFake = (async () => reply('{"queries":["Obersteigen Alsace rally","Obersteigen road"]}')) as unknown as typeof fetch
    expect(await suggestPhotoQueries({ name: 'Alsacia Obersteigen', sim: 'Assetto Corsa Rally' }, 'k', 'llama', { fetch: fetchFake })).toEqual(['Obersteigen Alsace rally', 'Obersteigen road'])
  })
})
