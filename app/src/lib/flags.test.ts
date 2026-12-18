import { beforeEach, describe, expect, test } from 'vitest'
import { db } from '../db/db'
import { flagUrl, getFlag } from './flags'

beforeEach(async () => {
  await db.meta.clear()
})

const png = new Uint8Array([137, 80, 78, 71])
const ok = () => new Response(png, { headers: { 'content-type': 'image/png' } })

describe('flagUrl', () => {
  test('PNG de 80 px de flagcdn en minúsculas', () => {
    expect(flagUrl('IT')).toBe('https://flagcdn.com/w80/it.png')
  })
})

describe('getFlag', () => {
  test('la descarga una vez, la guarda en el dispositivo y la segunda vez no usa la red', async () => {
    let n = 0
    const f = (async () => (n++, ok())) as typeof fetch
    const a = await getFlag('it', { fetch: f })
    const b = await getFlag('IT', { fetch: f })
    expect(n).toBe(1)
    expect(a?.mime).toBe('image/png')
    expect(new Uint8Array(b!.bytes)).toEqual(png)
  })

  test('un código que no es de dos letras no hace ninguna petición', async () => {
    let n = 0
    const f = (async () => (n++, ok())) as typeof fetch
    expect(await getFlag('ITA', { fetch: f })).toBeUndefined()
    expect(await getFlag('', { fetch: f })).toBeUndefined()
    expect(n).toBe(0)
  })

  test.each([
    ['sin conexión', () => { throw new TypeError('offline') }],
    ['404', () => new Response('no', { status: 404 })],
    ['no es una imagen', () => new Response('<html>', { headers: { 'content-type': 'text/html' } })],
  ])('si falla (%s) no hay bandera y no se guarda nada', async (_n, make) => {
    const f = (async () => make()) as typeof fetch
    expect(await getFlag('es', { fetch: f })).toBeUndefined()
    expect(await db.meta.get('flag:ES')).toBeUndefined()
  })
})
