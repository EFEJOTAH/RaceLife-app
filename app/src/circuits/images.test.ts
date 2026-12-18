import { createRequire } from 'node:module'
import { describe, expect, test } from 'vitest'

// images.cjs es el buscador de fotos de la app de escritorio (Node); aquí se prueba el análisis de resultados de Google y el bloqueo de direcciones privadas
const images = createRequire(import.meta.url)('../../../desktop/images.cjs') as {
  parseGoogle(html: string): Array<{ url: string; thumb?: string; title?: string; source: string }>
  isPublicHttp(url: string): boolean
}

/** Un resultado con la forma que tiene en la página de Google Imágenes: la foto con su alto y ancho y, detrás, la página, el título y la miniatura. */
const result = (url: string, h: number, w: number, title = 'Un título', thumb = 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ABC&s=10') =>
  `["${url}",${h},${w}],null,0,"rgb(1,2,3)",null,0,{"2000":[null,"web.com","1MB"],"2003":[null,"id1","https://web.com/pagina","${title}",null,0,null,"${thumb}",null,0]}`

describe('parseGoogle', () => {
  test('saca la foto original, su título y su miniatura', () => {
    const html = result('https://media.formula1.com/foto.webp', 1908, 3392, 'Gran Premio de Italia | Formula 1®')
    expect(images.parseGoogle(html)).toEqual([
      { url: 'https://media.formula1.com/foto.webp', thumb: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ABC&s=10', title: 'Gran Premio de Italia | Formula 1®', source: 'web' },
    ])
  })

  test('entiende los escapes del JSON de la página (\\u0026, \\u003d)', () => {
    const html = result('https://x.com/a.jpg?id\\u003d5\\u0026w\\u003d900', 800, 1200, 'Rally \\u0026 Stage')
    const [r] = images.parseGoogle(html)
    expect(r.url).toBe('https://x.com/a.jpg?id=5&w=900')
    expect(r.title).toBe('Rally & Stage')
  })

  test('descarta iconos pequeños, repetidos, miniaturas de gstatic y direcciones no públicas', () => {
    const html = [
      result('https://a.com/1.jpg', 800, 1200), result('https://a.com/1.jpg', 800, 1200), // repetido
      result('https://a.com/icono.png', 48, 48), // icono
      result('https://encrypted-tbn0.gstatic.com/images?q=tbn:Z', 800, 1200), // miniatura de Google
      result('http://192.168.1.5/foto.jpg', 800, 1200), result('file:///C:/secreto.png', 800, 1200),
    ].join('')
    expect(images.parseGoogle(html).map((r) => r.url)).toEqual(['https://a.com/1.jpg'])
  })

  test('sin resultados, lista vacía', () => {
    expect(images.parseGoogle('<html></html>')).toEqual([])
  })
})

describe('isPublicHttp', () => {
  test.each(['https://upload.wikimedia.org/a.jpg', 'http://example.com/x.png', 'https://8.8.8.8/x.jpg'])('%s sí', (u) => {
    expect(images.isPublicHttp(u)).toBe(true)
  })
  test.each([
    'http://localhost:8765/', 'https://127.0.0.1/x', 'http://192.168.1.39/', 'http://10.0.0.2/', 'http://172.20.1.1/', 'http://169.254.169.254/latest',
    'http://[::1]/', 'https://impresora.local/', 'file:///C:/Users/x.png', 'ftp://example.com/x', 'no es una dirección',
  ])('%s no', (u) => {
    expect(images.isPublicHttp(u)).toBe(false)
  })
})
