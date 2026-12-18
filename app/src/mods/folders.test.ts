import { beforeEach, describe, expect, test } from 'vitest'
import { db } from '../db/db'
import { ensureWritable, forgetFolder, recallFolder, rememberFolder, type FolderHandle } from './folders'

beforeEach(async () => {
  await db.meta.clear()
})

// Un manejador real no se puede crear en node: se usa un objeto simple que Dexie guarda igual (clonado estructurado).
const handle = (name: string): FolderHandle => ({ name }) as FolderHandle

describe('carpetas recordadas', () => {
  test('sin nada guardado no hay carpeta', async () => {
    expect(await recallFolder('beamng')).toBeUndefined()
  })

  test('se guarda y se recupera por juego, sin mezclar', async () => {
    await rememberFolder('beamng', handle('mods'))
    await rememberFolder('ets2', handle('mod'))
    expect((await recallFolder('beamng'))?.name).toBe('mods')
    expect((await recallFolder('ets2'))?.name).toBe('mod')
  })

  test('olvidar una carpeta no toca las demás', async () => {
    await rememberFolder('beamng', handle('mods'))
    await rememberFolder('ets2', handle('mod'))
    await forgetFolder('beamng')
    expect(await recallFolder('beamng')).toBeUndefined()
    expect((await recallFolder('ets2'))?.name).toBe('mod')
  })

  test('la carpeta recordada no se cuela en la copia de seguridad (usa la tabla meta, que no se exporta)', async () => {
    await rememberFolder('beamng', handle('mods'))
    expect((await db.meta.get('modFolder:beamng'))?.key).toBe('modFolder:beamng')
  })
})

describe('ensureWritable', () => {
  const withPermission = (state: string, ask: string): FolderHandle =>
    ({
      name: 'mods',
      queryPermission: async () => state,
      requestPermission: async () => ask,
    }) as unknown as FolderHandle

  test('si ya hay permiso no vuelve a pedirlo', async () => {
    let asked = false
    const h = { ...withPermission('granted', 'denied'), requestPermission: async () => ((asked = true), 'granted') } as unknown as FolderHandle
    expect(await ensureWritable(h)).toBe(true)
    expect(asked).toBe(false)
  })

  test('si falta, lo pide y respeta la respuesta', async () => {
    expect(await ensureWritable(withPermission('prompt', 'granted'))).toBe(true)
    expect(await ensureWritable(withPermission('prompt', 'denied'))).toBe(false)
  })

  test('un navegador sin esas funciones cuenta como sin permiso', async () => {
    expect(await ensureWritable({ name: 'mods' } as FolderHandle)).toBe(false)
  })
})
