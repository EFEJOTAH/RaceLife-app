import { unzipSync } from 'fflate'
import { beforeEach, describe, expect, test } from 'vitest'
import { exportBackup, importBackup } from '../backup/backup'
import { db } from '../db/db'
import { saveCircuit } from '../db/repo'
import { clearGroqKey, cleanKey, getGroqKey, setGroqKey } from './key'

beforeEach(async () => {
  await Promise.all([db.vehicles.clear(), db.activities.clear(), db.photos.clear(), db.meta.clear(), db.circuits.clear()])
})

describe('cleanKey', () => {
  test('quita espacios, saltos de línea y comillas envolventes', () => {
    expect(cleanKey('  "gsk_abc\n" ')).toBe('gsk_abc')
    expect(cleanKey("'gsk_abc'")).toBe('gsk_abc')
    expect(cleanKey('gsk_\r\nabc')).toBe('gsk_abc')
  })
})

describe('almacén de la clave', () => {
  test('sin clave no hay nada', async () => {
    expect(await getGroqKey()).toBeUndefined()
  })

  test('guardar, leer y borrar', async () => {
    await setGroqKey('  gsk_abc\n', 'llama-3.3-70b-versatile')
    expect(await getGroqKey()).toEqual({ key: 'gsk_abc', model: 'llama-3.3-70b-versatile' })
    await clearGroqKey()
    expect(await getGroqKey()).toBeUndefined()
  })

  test('una clave vacía tras limpiar no se guarda', async () => {
    await expect(setGroqKey(' "" \n', 'm')).rejects.toThrow()
    expect(await getGroqKey()).toBeUndefined()
  })
})

describe('la clave y las copias de seguridad', () => {
  test('no aparece en ningún archivo del ZIP exportado', async () => {
    await saveCircuit({ name: 'Monza', kind: 'circuit' })
    await setGroqKey('gsk_PRIVADA', 'm')
    const files = unzipSync(new Uint8Array(await (await exportBackup()).arrayBuffer()))
    expect(Object.keys(files).length).toBeGreaterThan(0)
    for (const [name, bytes] of Object.entries(files)) {
      expect(new TextDecoder().decode(bytes), name).not.toContain('gsk_PRIVADA')
    }
  })

  test('«Sustituir todo» no la borra', async () => {
    await saveCircuit({ name: 'Monza', kind: 'circuit' })
    const zip = await exportBackup()
    await setGroqKey('gsk_PRIVADA', 'm')
    await importBackup(new File([zip], 'copia.zip'), 'replace')
    expect(await getGroqKey()).toEqual({ key: 'gsk_PRIVADA', model: 'm' })
  })
})
