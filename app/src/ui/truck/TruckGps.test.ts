import { expect, test } from 'vitest'
import { parseOnline } from './TruckGps'

test('lee los camiones del rastreador y descarta lo roto', () => {
  expect(parseOnline({ Data: [{ X: 10, Y: -20, Heading: 0.5 }, { X: 'a', Y: 1 }, { x: 3, y: 4 }] })).toEqual([{ x: 10, z: -20, heading: 0.5 }, { x: 3, z: 4, heading: 0 }])
  expect(parseOnline(null)).toEqual([])
})
