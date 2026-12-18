import type { GameId } from './types'

const MAX_BYTES = 4 * 1024 ** 3 // 4 GiB

export type InstallPlan =
  | { ok: true; fileName: string; /** Dónde suele estar la carpeta, para enseñárselo al usuario. */ folderHint: string; /** Nombres de carpeta esperados, en minúsculas; vacío = no se comprueba. */ folderNames: string[]; /** false = no guardar la carpeta elegida. */ remember: boolean }
  | { ok: false; reason: string }

interface Target {
  exts: string[]
  folderNames: string[]
  folderHint: string
  /** false = la carpeta cambia de un archivo a otro (una por coche): se pide cada vez. */
  remember?: boolean
}

// Solo copiar un archivo a una carpeta: lo que pide cada juego según las fuentes del diseño (sección 9).
// Las rutas concretas NO están comprobadas en un PC real.
const TARGETS: Partial<Record<GameId, Target | Target[]>> = {
  beamng: {
    exts: ['.zip'],
    folderNames: ['mods'],
    folderHint: 'la carpeta «mods» de tu carpeta de usuario de BeamNG (suele estar en %LOCALAPPDATA%\\BeamNG\\BeamNG.drive\\<versión>\\mods; por confirmar)',
  },
  ets2: {
    exts: ['.scs', '.zip'],
    folderNames: ['mod'],
    folderHint: 'la carpeta «mod» de Documentos\\Euro Truck Simulator 2 (por confirmar)',
  },
  ace: {
    exts: ['.kspkg'],
    folderNames: [],
    folderHint: 'la carpeta de mods de Evo, en Saved Games\\ACE (por confirmar con la web oficial de Kunos)',
  },
  rbr: [
    { exts: ['.rpl'], folderNames: ['replays'], folderHint: 'la carpeta «Replays» de tu Richard Burns Rally' },
    { exts: ['.lsp'], folderNames: [], folderHint: 'la carpeta de tu coche dentro de «SavedGames», en Richard Burns Rally', remember: false },
  ],
}

/** ¿Hay algo que instalar desde aquí para este juego? */
export const canInstall = (gameId: GameId): boolean => gameId in TARGETS

const NOT_INSTALLABLE: Partial<Record<GameId, string>> = {
  ac: 'Assetto Corsa se instala con Content Manager: arrastra el archivo a su ventana.',
  acr: 'Assetto Corsa Rally solo admite pinturas, no mods completos.',
}

const BAD_NAME = /[\\/:\u0000-\u001f]/

/** Decide si un archivo se puede instalar para ese juego y a qué carpeta debería ir. No toca el disco. */
export function planInstall(gameId: GameId, file: { name: string; size: number }): InstallPlan {
  const targets = [TARGETS[gameId] ?? []].flat()
  if (!targets.length) return { ok: false, reason: NOT_INSTALLABLE[gameId] ?? 'Este juego no se puede instalar desde aquí.' }

  const name = file.name
  if (typeof name !== 'string' || name.trim() === '') return { ok: false, reason: 'El archivo no tiene nombre.' }
  if (BAD_NAME.test(name)) return { ok: false, reason: 'El nombre del archivo no es válido (lleva barras, «:» o caracteres raros).' }

  const lower = name.toLowerCase()
  const target = targets.find((t) => t.exts.some((e) => lower.endsWith(e)))
  if (!target) {
    return { ok: false, reason: `Este juego espera un archivo ${targets.flatMap((t) => t.exts).join(' o ')}, y has elegido «${name}».` }
  }
  if (!Number.isFinite(file.size) || file.size <= 0) return { ok: false, reason: 'El archivo está vacío.' }
  if (file.size > MAX_BYTES) return { ok: false, reason: 'El archivo pesa más de 4 GB: es demasiado grande para copiarlo desde aquí.' }

  return { ok: true, fileName: name, folderHint: target.folderHint, folderNames: target.folderNames, remember: target.remember !== false }
}

/** ¿Parece la carpeta elegida la que espera el juego? Si el plan no fija nombre, siempre. */
export function folderLooksRight(plan: Extract<InstallPlan, { ok: true }>, folderName: string): boolean {
  return plan.folderNames.length === 0 || plan.folderNames.includes(folderName.toLowerCase())
}

/** El navegador puede elegir carpetas con permiso de escritura (Chrome y Edge de escritorio). */
export function canInstallFromBrowser(win: { showDirectoryPicker?: unknown }): boolean {
  return typeof win.showDirectoryPicker === 'function'
}

/** La parte mínima de FileSystemDirectoryHandle que usa la instalación. */
export interface DirLike {
  removeEntry(name: string): Promise<void>
  getFileHandle(name: string, options?: { create?: boolean }): Promise<{ createWritable(): Promise<WritableStream<Uint8Array>> }>
}

/**
 * Copia el archivo a la carpeta, por streaming (sin cargarlo entero en memoria). Si ya existe un archivo con ese nombre
 * y no se pide sustituir, no toca nada y devuelve 'exists'. Cualquier otro error (permiso, disco lleno) se propaga.
 */
export async function installFile(dir: DirLike, file: File, opts: { overwrite: boolean }): Promise<'copied' | 'exists'> {
  let exists = true
  try {
    await dir.getFileHandle(file.name)
  } catch (e) {
    if ((e as { name?: string } | null)?.name !== 'NotFoundError') throw e
    exists = false
  }
  if (exists && !opts.overwrite) return 'exists'

  const handle = await dir.getFileHandle(file.name, { create: true })
  try {
    const writable = await handle.createWritable()
    await file.stream().pipeTo(writable) // cierra la escritura al terminar
  } catch (e) {
    // getFileHandle(create) ya dejó un archivo vacío: si era nuevo, se quita para no dejar un mod roto en el juego.
    if (!exists) await dir.removeEntry(file.name).catch(() => {})
    throw e
  }
  return 'copied'
}
