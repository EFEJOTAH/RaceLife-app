import { describe, expect, test } from 'vitest'
import { cleanSiteUrl, siteName } from './sites'

describe('cleanSiteUrl', () => {
  test.each([
    ['https://www.beamng.com/resources/', 'https://www.beamng.com/resources/'],
    ['beamng.com', 'https://beamng.com/'],
    ['  www.overtake.gg/downloads  ', 'https://www.overtake.gg/downloads'],
    ['http://modland.net', 'http://modland.net/'],
  ])('acepta %j', (input, out) => {
    expect(cleanSiteUrl(input)).toBe(out)
  })

  test.each(['', '   ', 'javascript:alert(1)', 'data:text/html,hola', 'ftp://beamng.com/', 'steam://url/x', 'https://user:pass@beamng.com/', 'https://beamng.com/a b', 'localhost', 'https://'])(
    'rechaza %j',
    (input) => {
      expect(cleanSiteUrl(input)).toBeNull()
    },
  )
})

test('siteName usa el nombre o, si falta, el dominio sin www', () => {
  expect(siteName({ name: ' Mi web ', url: 'https://x.com/' })).toBe('Mi web')
  expect(siteName({ name: '', url: 'https://www.overtake.gg/x' })).toBe('overtake.gg')
})
