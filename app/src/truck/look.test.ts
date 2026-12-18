import { expect, test } from 'vitest'
import { cabFor, companyColor, trailerFor } from './look'

test.each([
  ['Scania S', 'ETS2', 'SCANIA', 'europea'],
  ['Volvo VNL 860', 'ATS', 'VOLVO', 'americana'],
  ['Volvo FH16', 'ETS2', 'VOLVO', 'europea'],
  ['MAN TGX', 'ETS2', 'MAN', 'europea'],
  ['Peterbilt 579', 'ATS', 'PETERBILT', 'americana'],
  ['Camión de un mod', 'ATS', '', 'americana'],
] as const)('cabina de %s', (truck, game, label, shape) => {
  expect(cabFor(truck, game)).toMatchObject({ label, shape })
})

test.each([
  ['', 'Naranjas', 'frigo'],
  ['', 'Diesel', 'cisterna'],
  ['', 'Excavadora', 'gondola'],
  ['', 'Troncos', 'madera'],
  ['', 'Acero', 'plataforma'],
  ['', 'Muebles', 'lona'],
  ['', 'algo raro', 'lona'],
  ['scs.flatbed.single', 'Muebles', 'plataforma'],
  ['reefer', 'Acero', 'frigo'],
])('remolque «%s» con %s', (trailer, cargo, kind) => {
  expect(trailerFor(trailer, cargo)).toBe(kind)
})

test('el color de una empresa no cambia', () => {
  expect(companyColor('Posped')).toBe(companyColor(' posped '))
})
