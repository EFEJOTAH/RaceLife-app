import { describe, expect, test } from 'vitest'
import { gameStageImages } from './gameImages'
import { ACR_STAGE_IMAGES } from './stageImages'

describe('gameStageImages', () => {
  test('el tramo de tu partida: «Alsacia Obersteigen» → su imagen oficial', () => {
    expect(gameStageImages({ name: 'Alsacia Obersteigen', sim: 'Assetto Corsa Rally' }).map((i) => i.file)).toEqual(['saverne__t-obersteigen.jpg'])
  })

  test('«Circuito De Livigno Circuito Pri» → las imágenes de Livigno, sin que «circuito» cuente', () => {
    const r = gameStageImages({ name: 'Circuito De Livigno Circuito Pri', sim: 'Assetto Corsa Rally' })
    expect(r.map((i) => i.file).sort()).toEqual(['livigno__t-livignofullforward.jpg', 'livigno__t-livignofullreverse.jpg'])
  })

  test('por la localidad salen todos sus tramos, y sin tildes ni mayúsculas', () => {
    const r = gameStageImages({ name: 'SAVERNE', sim: 'assetto corsa rally' })
    expect(r.length).toBe(5)
    expect(r.every((i) => i.file.startsWith('saverne__'))).toBe(true)
  })

  test('un tramo que no está en el juego, o un circuito de otro juego, no tiene imagen', () => {
    expect(gameStageImages({ name: 'Gales Cwmbiga', sim: 'Assetto Corsa Rally' })).toEqual([])
    expect(gameStageImages({ name: 'Monza', sim: 'Assetto Corsa Rally' })).toEqual([])
    expect(gameStageImages({ name: 'Obersteigen', sim: 'Assetto Corsa' })).toEqual([])
    expect(gameStageImages({ name: 'Circuito Rally', sim: 'Assetto Corsa Rally' })).toEqual([])
  })

  test('el juego dice «Gales» y «Alsacia»: valen sus imágenes aunque el archivo esté en inglés o sin la región', () => {
    expect(gameStageImages({ name: 'Gales Afon Bidno', sim: 'Assetto Corsa Rally' }).map((i) => i.file)).toEqual(['wales__t-afon.jpg'])
    expect(gameStageImages({ name: 'Alsacia La Mossig', sim: 'Assetto Corsa Rally' }).map((i) => i.file)).toEqual(['saverne__t-latraversedelamossig.jpg'])
  })

  test('un circuito sin juego indicado también se empareja por nombre', () => {
    expect(gameStageImages({ name: 'Obersteigen' })).toHaveLength(1)
  })

  test('todos los archivos del índice existen en public/stages/acr', async () => {
    const { existsSync } = await import('node:fs')
    for (const img of ACR_STAGE_IMAGES) expect(existsSync(`public/stages/acr/${img.file}`), img.file).toBe(true)
  })
})
