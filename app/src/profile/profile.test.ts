import { beforeEach, describe, expect, test } from 'vitest'
import { db } from '../db/db'
import { ageFromBirth, bornFromAge, getProfile, profileFromJson, profileToJson, saveProfile, validateProfile, type Profile } from './profile'
import { countryOptions } from '../domain/countries'

beforeEach(async () => {
  await db.meta.clear()
})

const bytes = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 7 + 3) & 255).buffer as ArrayBuffer
const photo = (n = 100) => ({ mime: 'image/jpeg', bytes: bytes(n) })

describe('validateProfile', () => {
  test('un perfil vacío, con nombre o con foto es válido', () => {
    expect(validateProfile({})).toEqual([])
    expect(validateProfile({ name: 'Piloto' })).toEqual([])
    expect(validateProfile({ name: 'Ana', photo: photo() })).toEqual([])
  })

  test.each([
    ['nombre que no es texto', { name: 5 }],
    ['nombre de más de 60 caracteres', { name: 'x'.repeat(61) }],
    ['foto con tipo que no es imagen', { photo: { mime: 'text/html', bytes: bytes(10) } }],
    ['foto sin bytes', { photo: { mime: 'image/png' } }],
    ['foto de más de 1 MiB', { photo: { mime: 'image/jpeg', bytes: bytes(1024 * 1024 + 1) } }],
    ['foto vacía', { photo: { mime: 'image/jpeg', bytes: bytes(0) } }],
    ['no es un objeto', 'hola'],
  ])('rechaza: %s', (_n, p) => {
    expect(validateProfile(p).length).toBeGreaterThan(0)
  })
})

describe('guardar y leer', () => {
  test('sin nada guardado el perfil es vacío', async () => {
    expect(await getProfile()).toEqual({})
  })

  test('el nombre se recorta y se conserva con la foto', async () => {
    await saveProfile({ name: '  Piloto  ', photo: photo(500) })
    const p = await getProfile()
    expect(p.name).toBe('Piloto')
    expect(p.photo?.mime).toBe('image/jpeg')
    expect(new Uint8Array(p.photo!.bytes)).toEqual(new Uint8Array(bytes(500)))
  })

  test('un perfil vacío borra lo guardado', async () => {
    await saveProfile({ name: 'Ana' })
    await saveProfile({})
    expect(await getProfile()).toEqual({})
    expect(await db.meta.get('profile')).toBeUndefined()
  })

  test('un nombre de solo espacios cuenta como sin nombre', async () => {
    await saveProfile({ name: '   ' })
    expect((await getProfile()).name).toBeUndefined()
  })

  test('un perfil inválido no se guarda', async () => {
    await expect(saveProfile({ name: 'x'.repeat(61) })).rejects.toThrow()
    expect(await getProfile()).toEqual({})
  })
})

describe('para la copia de seguridad', () => {
  test('ida y vuelta conserva nombre y bytes de la foto', () => {
    const p: Profile = { name: 'Ana', photo: photo(2000) }
    const back = profileFromJson(JSON.parse(JSON.stringify(profileToJson(p))))
    expect(back.name).toBe('Ana')
    expect(back.photo?.mime).toBe('image/jpeg')
    expect(new Uint8Array(back.photo!.bytes)).toEqual(new Uint8Array(p.photo!.bytes))
  })

  test('un perfil vacío no genera nada', () => {
    expect(profileToJson({})).toBeUndefined()
  })

  test.each([
    ['no es un objeto', 5],
    ['nombre demasiado largo', { name: 'x'.repeat(100) }],
    ['foto sin datos', { photo: { mime: 'image/png' } }],
    ['foto que no es imagen', { photo: { mime: 'application/zip', data: 'AAAA' } }],
    ['foto con base64 roto', { photo: { mime: 'image/png', data: '***no-es-base64***' } }],
    ['foto enorme (se rechaza sin decodificarla)', { photo: { mime: 'image/png', data: 'A'.repeat(2_000_000) } }],
  ])('profileFromJson rechaza: %s', (_n, json) => {
    expect(() => profileFromJson(json)).toThrow()
  })
})

import { needsWelcome } from './profile'

describe('needsWelcome', () => {
  test('pregunta el nombre si no hay ninguno y no se ha pospuesto', () => {
    expect(needsWelcome({}, false)).toBe(true)
    expect(needsWelcome({ photo: { mime: 'image/png', bytes: new ArrayBuffer(1) } }, false)).toBe(true)
  })

  test('no pregunta si ya hay nombre o si dijiste «ahora no»', () => {
    expect(needsWelcome({ name: 'Piloto' }, false)).toBe(false)
    expect(needsWelcome({}, true)).toBe(false)
  })
})

describe('edad, género y nacionalidad', () => {
  test('se validan', () => {
    expect(validateProfile({ born: bornFromAge(30), gender: 'm', country: 'ES' })).toEqual([])
    expect(validateProfile({ born: bornFromAge(2) }).length).toBe(1)
    expect(validateProfile({ born: bornFromAge(120) }).length).toBe(1)
    expect(validateProfile({ born: 1990.5 }).length).toBe(1)
    expect(validateProfile({ gender: 'z' }).length).toBe(1)
    expect(validateProfile({ gender: 'x' }).length).toBe(1)
    expect(validateProfile({ country: 'España' }).length).toBe(1)
  })

  test('se guardan, viajan en la copia y vuelven igual', async () => {
    const p: Profile = { name: 'Ana', born: bornFromAge(28), gender: 'f', country: 'es' }
    await saveProfile(p)
    const saved = await getProfile()
    expect(saved).toEqual({ name: 'Ana', born: bornFromAge(28), gender: 'f', country: 'ES' })
    expect(profileFromJson(JSON.parse(JSON.stringify(profileToJson(saved))))).toEqual(saved)
  })

  test('un perfil solo con nacionalidad también se guarda', async () => {
    await saveProfile({ country: 'IT' })
    expect(await getProfile()).toEqual({ country: 'IT' })
  })

  test('la lista de países viene en español y ordenada', () => {
    const list = countryOptions()
    expect(list.find((c) => c.code === 'ES')?.name).toBe('España')
    expect(list.length).toBeGreaterThan(190)
    expect(list.map((c) => c.name)).toEqual([...list.map((c) => c.name)].sort((a, b) => a.localeCompare(b, 'es')))
  })
})

describe('fecha de nacimiento', () => {
  test('la edad cuenta los años cumplidos', () => {
    const now = new Date(2026, 5, 10) // 10 de junio de 2026
    expect(ageFromBirth('2000-06-10', now)).toBe(26)
    expect(ageFromBirth('2000-06-11', now)).toBe(25)
    expect(ageFromBirth('2000-02-30', now)).toBeUndefined()
    expect(ageFromBirth('no', now)).toBeUndefined()
  })
  test('se guarda con el año y se rechaza una fecha imposible', async () => {
    await saveProfile({ name: 'Ana', birth: '1990-05-17' })
    expect(await getProfile()).toMatchObject({ birth: '1990-05-17', born: 1990 })
    await expect(saveProfile({ birth: '2999-01-01' })).rejects.toThrow()
  })
})
