import { db } from '../db/db'
import type { GameId } from './types'

/** Un manejador de carpeta del navegador (FileSystemDirectoryHandle) con los permisos que usa la instalación. */
export type FolderHandle = FileSystemDirectoryHandle & {
  queryPermission?(d: { mode: 'readwrite' }): Promise<PermissionState>
  requestPermission?(d: { mode: 'readwrite' }): Promise<PermissionState>
}

// La carpeta concedida se guarda en la tabla `meta`, que la copia de seguridad no exporta.
const key = (gameId: GameId) => `modFolder:${gameId}`

export async function rememberFolder(gameId: GameId, handle: FolderHandle): Promise<void> {
  await db.meta.put({ key: key(gameId), value: handle })
}

export async function recallFolder(gameId: GameId): Promise<FolderHandle | undefined> {
  return (await db.meta.get(key(gameId)))?.value as FolderHandle | undefined
}

export async function forgetFolder(gameId: GameId): Promise<void> {
  await db.meta.delete(key(gameId))
}

/** ¿Se puede escribir en la carpeta? Si falta el permiso, lo pide (debe llamarse desde un toque del usuario). */
export async function ensureWritable(handle: FolderHandle): Promise<boolean> {
  const opts = { mode: 'readwrite' } as const
  if (typeof handle.queryPermission !== 'function' || typeof handle.requestPermission !== 'function') return false
  if ((await handle.queryPermission(opts)) === 'granted') return true
  return (await handle.requestPermission(opts)) === 'granted'
}
