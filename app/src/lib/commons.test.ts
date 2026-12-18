import { describe, expect, test } from 'vitest'
import { commonsSearchUrl, findCarImage, pickCommonsImage } from './commons'

const page = (title: string, o: Record<string, unknown> = {}, license = 'CC BY-SA 4.0', artist = '<a href="//x">Juan Pérez</a>') => ({
  title,
  index: 1,
  imageinfo: [
    {
      mime: 'image/jpeg',
      width: 3000,
      thumburl: `https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/${encodeURIComponent(title)}/480px-x.jpg`,
      extmetadata: { LicenseShortName: { value: license }, Artist: { value: artist } },
      ...o,
    },
  ],
})
const api = (...pages: Array<ReturnType<typeof page>>) => ({ query: { pages: Object.fromEntries(pages.map((p, i) => [String(i), { ...p, index: i + 1 }])) } })

describe('commonsSearchUrl', () => {
  test('busca archivos (espacio 6) con miniatura de 480 px y origin=* para el navegador', () => {
    const u = new URL(commonsSearchUrl('Toyota AE86'))
    expect(u.origin).toBe('https://commons.wikimedia.org')
    expect(u.searchParams.get('gsrsearch')).toBe('Toyota AE86')
    expect(u.searchParams.get('gsrnamespace')).toBe('6')
    expect(u.searchParams.get('iiurlwidth')).toBe('480')
    expect(u.searchParams.get('origin')).toBe('*')
  })
})

describe('pickCommonsImage', () => {
  test('elige la primera imagen válida y deja el crédito con autor sin HTML, licencia y fuente', () => {
    const r = pickCommonsImage(api(page('File:Toyota AE86.jpg')))!
    expect(r.thumbUrl).toContain('thumb.wikimedia.org')
    expect(r.credit).toBe('Juan Pérez · CC BY-SA 4.0 · Wikimedia Commons')
  })

  test('salta logos, interiores, motores y dibujos, y los archivos que no son foto', () => {
    const r = pickCommonsImage(
      api(page('File:Toyota logo.jpg'), page('File:AE86 interior.jpg'), page('File:AE86 engine.jpg'), page('File:AE86.svg', { mime: 'image/svg+xml' }), page('File:AE86 coupe.jpg')),
    )!
    expect(r.title).toBe('File:AE86 coupe.jpg')
  })

  test('solo licencias libres: se descartan «Fair use» y las que no se reconocen', () => {
    expect(pickCommonsImage(api(page('File:A.jpg', {}, 'Fair use')))).toBeUndefined()
    expect(pickCommonsImage(api(page('File:B.jpg', {}, 'Copyrighted free use provided that...')))).toBeUndefined()
    expect(pickCommonsImage(api(page('File:C.jpg', {}, 'CC0')))).toBeDefined()
    expect(pickCommonsImage(api(page('File:D.jpg', {}, 'Public domain')))).toBeDefined()
    expect(pickCommonsImage(api(page('File:E.jpg', {}, 'CC BY 2.0')))).toBeDefined()
  })

  test('se descartan imágenes pequeñas y miniaturas que no vienen de Wikimedia', () => {
    expect(pickCommonsImage(api(page('File:F.jpg', { width: 200 })))).toBeUndefined()
    expect(pickCommonsImage(api(page('File:G.jpg', { thumburl: 'https://evil.example/x.jpg' })))).toBeUndefined()
    expect(pickCommonsImage(api(page('File:H.jpg', { thumburl: 'http://thumb.wikimedia.org/x.jpg' })))).toBeUndefined()
  })

  test('respeta el orden de la búsqueda', () => {
    const r = pickCommonsImage(api(page('File:Primera.jpg'), page('File:Segunda.jpg')))!
    expect(r.title).toBe('File:Primera.jpg')
  })

  test.each([[null], [undefined], [5], [{}], [{ query: {} }], [{ query: { pages: 'x' } }]])('respuesta rara %j → nada', (j) => {
    expect(pickCommonsImage(j)).toBeUndefined()
  })
})

describe('findCarImage', () => {
  const png = new Uint8Array([1, 2, 3])

  test('busca, descarga la miniatura elegida y devuelve la imagen con su crédito', async () => {
    const calls: string[] = []
    const f = (async (url: string) => {
      calls.push(String(url))
      return String(url).includes('api.php')
        ? new Response(JSON.stringify(api(page('File:AE86.jpg'))))
        : new Response(png, { headers: { 'content-type': 'image/jpeg' } })
    }) as typeof fetch
    const r = await findCarImage('Toyota AE86', { fetch: f })
    expect(calls).toHaveLength(2)
    expect(r?.credit).toContain('Wikimedia Commons')
    expect(new Uint8Array(await r!.blob.arrayBuffer())).toEqual(png)
  })

  test('sin resultados válidos no descarga nada', async () => {
    let n = 0
    const f = (async () => (n++, new Response(JSON.stringify({ query: { pages: {} } })))) as typeof fetch
    expect(await findCarImage('Nada', { fetch: f })).toBeUndefined()
    expect(n).toBe(1)
  })

  test('un fallo de red o una respuesta que no es imagen da undefined, sin lanzar', async () => {
    expect(await findCarImage('X', { fetch: (async () => { throw new TypeError('offline') }) as typeof fetch })).toBeUndefined()
    const f = (async (url: string) =>
      String(url).includes('api.php') ? new Response(JSON.stringify(api(page('File:AE86.jpg')))) : new Response('<html>', { headers: { 'content-type': 'text/html' } })) as typeof fetch
    expect(await findCarImage('X', { fetch: f })).toBeUndefined()
  })
})
