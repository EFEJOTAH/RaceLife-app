import { expect, test } from 'vitest'
import { cityPos } from './destination'
import { toLatLon } from './gameMap'

test('encuentra la ciudad y cae donde toca en el mapa', () => {
  const p = cityPos('ETS2', 'Tirana')!
  const [lat, lon] = toLatLon('ETS2', p[0], p[1])
  expect(lat).toBeCloseTo(41.33, 0)
  expect(lon).toBeCloseTo(19.82, 0)
  expect(cityPos('ETS2', 'Ciudad inventada')).toBeUndefined()
  expect(cityPos('ATS', 'Blythe')).toBeDefined()
})
