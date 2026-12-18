import { expect, test } from 'vitest'
import { gameCompany, gameTruck } from './gameArt'

test.each([
  ['Scania S 730', 'scania.s_2016'],
  ['Scania R', 'scania.r_2016'],
  ['Scania Streamline', 'scania.streamline'],
  ['Volvo FH16', 'volvo.fh16_2012'],
  ['MAN TGX', 'man.tgx_euro6'],
  ['DAF XF 105', 'daf.xf'],
  ['Mercedes-Benz New Actros', 'mercedes.actros2014'],
  ['Renault T', 'renault.t'],
])('%s', (truck, id) => {
  expect(gameTruck(truck)).toContain(`render/${id}.webp`)
})

test('un camión que no está en ETS2 no tiene imagen del juego', () => {
  expect(gameTruck('Peterbilt 579')).toBeUndefined()
})

test('el logo sale del nombre de la empresa', () => {
  expect(gameCompany(' Posped ')).toContain('empresas/posped.png')
})
