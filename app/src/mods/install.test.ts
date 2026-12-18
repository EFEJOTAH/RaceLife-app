import { describe, expect, test } from 'vitest'
import { canInstallFromBrowser, folderLooksRight, installFile, planInstall, type DirLike } from './install'

const GIB = 1024 ** 3

describe('planInstall', () => {
  test('BeamNG: un ZIP va a la carpeta mods', () => {
    const p = planInstall('beamng', { name: 'mod.zip', size: 1000 })
    expect(p).toMatchObject({ ok: true, fileName: 'mod.zip', folderNames: ['mods'] })
    if (p.ok) expect(p.folderHint).toContain('mods')
  })

  test.each([
    ['extensión equivocada (.rar)', 'beamng', { name: 'mod.rar', size: 1000 }],
    ['extensión de otro juego (.scs)', 'beamng', { name: 'mod.scs', size: 1000 }],
    ['sin nombre', 'beamng', { name: '', size: 1000 }],
    ['solo espacios', 'beamng', { name: '   ', size: 1000 }],
    ['con ..', 'beamng', { name: '../mod.zip', size: 1000 }],
    ['con barra', 'beamng', { name: 'a/b.zip', size: 1000 }],
    ['con barra invertida', 'beamng', { name: 'a\\b.zip', size: 1000 }],
    ['con letra de unidad', 'beamng', { name: 'C:mod.zip', size: 1000 }],
    ['con carácter de control', 'beamng', { name: 'mo\u0000d.zip', size: 1000 }],
    ['vacío', 'beamng', { name: 'mod.zip', size: 0 }],
    ['de más de 4 GiB', 'beamng', { name: 'mod.zip', size: 4 * GIB + 1 }],
    ['negativo', 'beamng', { name: 'mod.zip', size: -5 }],
    ['sin número', 'beamng', { name: 'mod.zip', size: Number.NaN }],
  ] as const)('rechaza: %s', (_n, game, file) => {
    const p = planInstall(game, file)
    expect(p.ok).toBe(false)
    if (!p.ok) expect(p.reason.length).toBeGreaterThan(5)
  })

  test('un nombre válido con dos puntos seguidos (mod_v1..2.zip) se acepta', () => {
    expect(planInstall('beamng', { name: 'mod_v1..2.zip', size: 10 }).ok).toBe(true)
  })

  test('exactamente 4 GiB sí se acepta', () => {
    expect(planInstall('beamng', { name: 'mod.zip', size: 4 * GIB }).ok).toBe(true)
  })

  test('ETS2 acepta .scs y .zip, también en mayúsculas', () => {
    expect(planInstall('ets2', { name: 'mod.scs', size: 10 })).toMatchObject({ ok: true, folderNames: ['mod'] })
    expect(planInstall('ets2', { name: 'mod.zip', size: 10 }).ok).toBe(true)
    expect(planInstall('ets2', { name: 'MOD.SCS', size: 10 }).ok).toBe(true)
    expect(planInstall('ets2', { name: 'mod.kspkg', size: 10 }).ok).toBe(false)
  })

  test('Evo acepta .kspkg y no .zip', () => {
    expect(planInstall('ace', { name: 'coche.kspkg', size: 10 })).toMatchObject({ ok: true, folderNames: [] })
    expect(planInstall('ace', { name: 'coche.zip', size: 10 }).ok).toBe(false)
  })

  test('Assetto Corsa remite a Content Manager y Rally a las pinturas', () => {
    const ac = planInstall('ac', { name: 'mod.zip', size: 10 })
    expect(!ac.ok && ac.reason).toContain('Content Manager')
    const acr = planInstall('acr', { name: 'mod.zip', size: 10 })
    expect(!acr.ok && acr.reason).toContain('pinturas')
  })
})

describe('folderLooksRight', () => {
  test('BeamNG pide que la carpeta se llame mods (sin importar mayúsculas)', () => {
    const p = planInstall('beamng', { name: 'mod.zip', size: 10 })
    if (!p.ok) throw new Error('plan')
    expect(folderLooksRight(p, 'mods')).toBe(true)
    expect(folderLooksRight(p, 'MODS')).toBe(true)
    expect(folderLooksRight(p, 'Downloads')).toBe(false)
  })

  test('Evo no comprueba el nombre', () => {
    const p = planInstall('ace', { name: 'coche.kspkg', size: 10 })
    if (!p.ok) throw new Error('plan')
    expect(folderLooksRight(p, 'lo-que-sea')).toBe(true)
  })
})

describe('canInstallFromBrowser', () => {
  test('solo si el navegador tiene el selector de carpetas', () => {
    expect(canInstallFromBrowser({})).toBe(false)
    expect(canInstallFromBrowser({ showDirectoryPicker: undefined })).toBe(false)
    expect(canInstallFromBrowser({ showDirectoryPicker: () => {} })).toBe(true)
  })
})

/** Carpeta falsa en memoria con la parte de FileSystemDirectoryHandle que usa installFile. */
function fakeDir(initial: Record<string, Uint8Array> = {}, opts: { failAfterBytes?: number } = {}) {
  const files = new Map<string, Uint8Array>(Object.entries(initial))
  const dir: DirLike = {
    async removeEntry(name) {
      files.delete(name)
    },
    async getFileHandle(name, o) {
      if (!files.has(name)) {
        if (!o?.create) throw Object.assign(new Error('no existe'), { name: 'NotFoundError' })
        files.set(name, new Uint8Array())
      }
      return {
        async createWritable() {
          const chunks: Uint8Array[] = []
          let total = 0
          return new WritableStream<Uint8Array>({
            write(chunk) {
              chunks.push(chunk)
              total += chunk.length
              if (opts.failAfterBytes !== undefined && total > opts.failAfterBytes) throw new Error('disco lleno')
            },
            close() {
              const out = new Uint8Array(total)
              let at = 0
              for (const c of chunks) {
                out.set(c, at)
                at += c.length
              }
              files.set(name, out)
            },
          })
        },
      }
    },
  }
  return { dir, files }
}

const bytes = (n: number, seed = 7) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + seed) & 255)

describe('installFile', () => {
  test('copia el contenido exacto de un archivo de 1 MiB', async () => {
    const data = bytes(1024 * 1024)
    const { dir, files } = fakeDir()
    const r = await installFile(dir, new File([data], 'mod.zip'), { overwrite: false })
    expect(r).toBe('copied')
    expect(files.get('mod.zip')).toEqual(data)
  })

  test('si ya existe y no se pide sustituir, no toca nada', async () => {
    const old = bytes(100, 1)
    const { dir, files } = fakeDir({ 'mod.zip': old })
    const r = await installFile(dir, new File([bytes(200, 2)], 'mod.zip'), { overwrite: false })
    expect(r).toBe('exists')
    expect(files.get('mod.zip')).toEqual(old)
  })

  test('con overwrite sustituye el archivo', async () => {
    const fresh = bytes(200, 2)
    const { dir, files } = fakeDir({ 'mod.zip': bytes(100, 1) })
    expect(await installFile(dir, new File([fresh], 'mod.zip'), { overwrite: true })).toBe('copied')
    expect(files.get('mod.zip')).toEqual(fresh)
  })

  test('si la escritura falla a mitad, el error se propaga', async () => {
    const { dir } = fakeDir({}, { failAfterBytes: 10 })
    await expect(installFile(dir, new File([bytes(100_000)], 'mod.zip'), { overwrite: false })).rejects.toThrow('disco lleno')
  })

  test('si la copia de un archivo NUEVO falla, no se deja un archivo vacío en la carpeta', async () => {
    const { dir, files } = fakeDir({}, { failAfterBytes: 10 })
    await expect(installFile(dir, new File([bytes(100_000)], 'mod.zip'), { overwrite: false })).rejects.toThrow('disco lleno')
    expect(files.has('mod.zip')).toBe(false)
  })

  test('si falla al SUSTITUIR, el archivo anterior no se borra', async () => {
    const old = bytes(100, 1)
    const { dir, files } = fakeDir({ 'mod.zip': old }, { failAfterBytes: 10 })
    await expect(installFile(dir, new File([bytes(100_000)], 'mod.zip'), { overwrite: true })).rejects.toThrow('disco lleno')
    expect(files.get('mod.zip')).toEqual(old)
  })

  test('otro error al mirar si existe (permiso) también se propaga', async () => {
    const dir: DirLike = {
      async removeEntry() {},
      async getFileHandle() {
        throw Object.assign(new Error('sin permiso'), { name: 'NotAllowedError' })
      },
    }
    await expect(installFile(dir, new File([bytes(10)], 'mod.zip'), { overwrite: false })).rejects.toThrow('sin permiso')
  })
})

test('RBR: las repeticiones van a Replays y los reglajes a la carpeta del coche (sin recordarla)', () => {
  expect(planInstall('rbr', { name: 'vuelta.rpl', size: 10 })).toMatchObject({ ok: true, folderNames: ['replays'], remember: true })
  expect(planInstall('rbr', { name: 'tarmac.lsp', size: 10 })).toMatchObject({ ok: true, folderNames: [], remember: false })
  const zip = planInstall('rbr', { name: 'coche.zip', size: 10 })
  expect(!zip.ok && zip.reason).toContain('.rpl o .lsp')
})
