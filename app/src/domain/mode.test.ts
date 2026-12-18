import { describe, expect, test } from 'vitest'
import { byMode, sectionInMode } from './mode'
import type { Activity, Circuit, Vehicle } from './types'

const vehicles = [{ id: 'r', type: 'real' }, { id: 'v', type: 'virtual' }] as Vehicle[]
const activities = [{ vehicleId: 'r', circuitId: 'jarama' }, { vehicleId: 'v', circuitId: 'monza' }] as Activity[]
const circuits = [{ id: 'jarama' }, { id: 'monza' }, { id: 'rbr', sim: 'Richard Burns Rally' }, { id: 'nuevo' }] as Circuit[]

describe('modo real / virtual', () => {
  test('cada modo ve sus coches, sus actividades y sus localizaciones', () => {
    const real = byMode('real', vehicles, activities, circuits)
    expect(real.vehicles.map((v) => v.id)).toEqual(['r'])
    expect(real.activities.map((a) => a.circuitId)).toEqual(['jarama'])
    expect(real.circuits.map((c) => c.id)).toEqual(['jarama', 'nuevo'])
    expect(byMode('virtual', vehicles, activities, circuits).circuits.map((c) => c.id)).toEqual(['monza', 'rbr', 'nuevo'])
  })
  test('las secciones de un solo modo no salen en el otro', () => {
    expect(sectionInMode('crono', 'virtual')).toBe(false)
    expect(sectionInMode('camiones', 'real')).toBe(false)
    expect(sectionInMode('garaje', 'real') && sectionInMode('garaje', 'virtual')).toBe(true)
  })
})
