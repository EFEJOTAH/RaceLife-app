import { describe, expect, test } from 'vitest'
import { baseQueries, downloadCandidate, findCandidates, parseCommons, parseOpenverse, placeWords, rankCandidates, relevance, type PhotoCandidate } from './photoSearch'

const json = (body: unknown, ok = true) => Promise.resolve(new Response(JSON.stringify(body), { status: ok ? 200 : 500, headers: { 'content-type': 'application/json' } }))
const noBridge = async () => ({ bytes: new Uint8Array(), mime: 'image/jpeg' })

describe('baseQueries', () => {
  test('un tramo se busca con palabras de rally y un circuito con palabras de carreras; nunca con el nombre de un juego', () => {
    expect(baseQueries({ name: 'Alsacia Obersteigen', kind: 'stage', sim: 'Assetto Corsa Rally' })).toEqual([
      'Alsacia Obersteigen rally', 'Obersteigen rally stage', 'Obersteigen rallye', 'Alsacia Obersteigen WRC',
    ])
    expect(baseQueries({ name: 'Monza', kind: 'circuit' })).toEqual(['Monza circuit racing', 'Monza race track', 'Monza circuito'])
    for (const q of [...baseQueries({ name: 'Alsacia Obersteigen', kind: 'stage', sim: 'Assetto Corsa Rally' }), ...baseQueries({ name: 'Monza', kind: 'circuit', sim: 'Assetto Corsa' })]) {
      expect(q).not.toMatch(/assetto/i)
    }
  })
})

describe('placeWords', () => {
  test('las palabras que nombran el lugar, sin las de carreras ni las cortas', () => {
    expect(placeWords(['Alsacia Obersteigen', 'Obersteigen rally stage', 'Rallye d’Alsace WRC'])).toEqual(['alsacia', 'obersteigen', 'alsace'])
    expect(placeWords(['Autódromo de Monza', 'Monza circuit racing'])).toEqual(['monza'])
  })
})

describe('relevance / rankCandidates', () => {
  const place = ['alsacia', 'obersteigen', 'alsace']
  const c = (title?: string, url?: string): PhotoCandidate => ({ url: url ?? `https://x.com/${title}`, title, source: 'web' })

  test('pasa una foto de carreras que nombra el lugar', () => {
    expect(relevance(c('Rallye Alsace Vosges 2023 - Obersteigen stage'), place)).toBeGreaterThanOrEqual(5)
    expect(relevance(c('Monza Grand Prix 2019'), ['monza'])).toBeGreaterThanOrEqual(3)
  })

  test('no pasa si no es de carreras (la capilla del pueblo) ni si es de carreras en otro sitio (un rally de Tennessee)', () => {
    expect(relevance(c("Chapelle Ste Marie de l'Assomption (Obersteigen) 31"), place)).toBe(0)
    expect(relevance(c('Overmountain Rally Tennessee spectators'), place)).toBe(0)
    expect(relevance(c(undefined), place)).toBe(0)
  })

  test('nunca vídeos de YouTube ni imágenes de videojuegos, aunque nombren el lugar y las carreras', () => {
    expect(relevance(c('AC Rally - Alsace Obersteigen Stage - YouTube'), place)).toBe(0)
    expect(relevance(c('Assetto Corsa Rally – Obersteigen rally stage'), place)).toBe(0)
    expect(relevance(c('Obersteigen rally stage gameplay'), place)).toBe(0)
    expect(relevance(c('Obersteigen rally stage onboard'), place)).toBe(0)
    expect(relevance(c('Obersteigen rally stage', 'https://i.ytimg.com/vi/abc/maxresdefault.jpg'), place)).toBe(0)
    expect(relevance(c('Obersteigen rally stage', 'https://cdn.cloudflare.steamstatic.com/foto.jpg'), place)).toBe(0)
  })

  test('las de bancos de fotos y medios de carreras puntúan un punto más', () => {
    const t = 'Rally Alsace Obersteigen stage'
    expect(relevance(c(t, 'https://c8.alamy.com/foto.jpg'), place)).toBe(relevance(c(t, 'https://otra.com/foto.jpg'), place) + 1)
  })

  test('deja solo las válidas, las que más nombran el lugar primero, y conserva el orden entre iguales', () => {
    const list = [c('Rally Alsace 2022'), c('Chapelle (Obersteigen)'), c('Obersteigen rally stage alsace'), c('Rally Alsace 2023'), c('Obersteigen rally - YouTube')]
    expect(rankCandidates(list, place).map((x) => x.title)).toEqual(['Obersteigen rally stage alsace', 'Rally Alsace 2022', 'Rally Alsace 2023'])
  })
})

describe('parseOpenverse / parseCommons', () => {
  test('Openverse: usa su miniatura grande, que se puede descargar desde el navegador', () => {
    const r = parseOpenverse({ results: [{ id: 'abc', title: 'Capilla', url: 'https://x/y.jpg', thumbnail: 'https://api.openverse.org/v1/images/abc/thumb/' }, { title: 'sin id' }] })
    expect(r).toEqual([{ url: 'https://api.openverse.org/v1/images/abc/thumb/', thumb: 'https://api.openverse.org/v1/images/abc/thumb/', title: 'Capilla', source: 'openverse' }])
    expect(parseOpenverse({})).toEqual([])
  })

  test('Commons: solo imágenes jpg, png o webp, con el título sin «File:»', () => {
    const r = parseCommons({ query: { pages: { 1: { title: 'File:Obersteigen.jpg', imageinfo: [{ thumburl: 'https://up/1280px-O.jpg', mime: 'image/jpeg' }] }, 2: { title: 'File:Mapa.svg', imageinfo: [{ thumburl: 'https://up/m.svg.png', mime: 'image/svg+xml' }] } } } })
    expect(r).toEqual([{ url: 'https://up/1280px-O.jpg', title: 'Obersteigen.jpg', source: 'commons' }])
    expect(parseCommons(null)).toEqual([])
  })
})

describe('findCandidates', () => {
  const web: PhotoCandidate[] = [{ url: 'https://w/1.jpg', source: 'web' }, { url: 'https://w/2.jpg', source: 'web' }]
  const fetchOk = ((url: string) =>
    String(url).includes('openverse')
      ? json({ results: [{ id: 'a', url: 'u' }] })
      : json({ query: { pages: { 1: { title: 'File:C.jpg', imageinfo: [{ thumburl: 'https://c/c.jpg', mime: 'image/jpeg' }] } } } })) as unknown as typeof fetch

  test('en la app de Windows, la web va primero; después Openverse y Commons', async () => {
    const r = await findCandidates(['q'], { fetch: fetchOk, bridge: { search: async () => web, fetch: noBridge } })
    expect(r.map((c) => c.source)).toEqual(['web', 'web', 'openverse', 'commons'])
  })

  test('en el navegador (iPhone) solo hay Openverse y Commons', async () => {
    const r = await findCandidates(['q'], { fetch: fetchOk })
    expect(r.map((c) => c.source)).toEqual(['openverse', 'commons'])
  })

  test('si una fuente falla, se sigue con las demás', async () => {
    const failing = ((url: string) => (String(url).includes('openverse') ? json({}, false) : fetchOk(url))) as unknown as typeof fetch
    const r = await findCandidates(['q'], { fetch: failing, bridge: { search: async () => { throw new Error('bing caído') }, fetch: noBridge } })
    expect(r.map((c) => c.source)).toEqual(['commons'])
  })

  test('no repite la misma imagen entre búsquedas', async () => {
    const r = await findCandidates(['a', 'b'], { fetch: fetchOk, bridge: { search: async () => web, fetch: noBridge } })
    expect(r.filter((c) => c.url === 'https://w/1.jpg')).toHaveLength(1)
  })
})

describe('downloadCandidate', () => {
  test('con el puente de Windows entrega un archivo con el tipo de la imagen', async () => {
    const f = await downloadCandidate({ url: 'https://x/a.png', source: 'web' }, { bridge: { search: async () => [], fetch: async () => ({ bytes: new Uint8Array([1, 2, 3]), mime: 'image/png' }) } })
    expect(f.type).toBe('image/png')
    expect(f.size).toBe(3)
  })

  test('en el navegador rechaza lo que no sea una imagen', async () => {
    const html = (async () => new Response('<html>', { headers: { 'content-type': 'text/html' } })) as unknown as typeof fetch
    await expect(downloadCandidate({ url: 'https://x/a', source: 'commons' }, { fetch: html })).rejects.toThrow('no es una imagen')
  })
})
