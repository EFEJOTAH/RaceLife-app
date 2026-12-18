import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'

const { modFolder } = createRequire(import.meta.url)('../../../desktop/modfolders.cjs') as {
  modFolder(id: string, dirs: { home: string; documents: string; localAppData: string; libraries: string[] }): string | undefined
}

test('abre la carpeta que exista y nada para juegos sin instalar o ids inventados', () => {
  const root = mkdtempSync(join(tmpdir(), 'mods-'))
  const dirs = { home: root, documents: root, localAppData: root, libraries: [join(root, 'c'), join(root, 'f')] }
  const ac = join(root, 'f', 'steamapps', 'common', 'assettocorsa', 'content')
  mkdirSync(ac, { recursive: true })
  expect(modFolder('ac', dirs)).toBe(ac) // en la segunda biblioteca de Steam
  expect(modFolder('ets2', dirs)).toBeUndefined()
  expect(modFolder('toString', dirs)).toBeUndefined()
  rmSync(root, { recursive: true })
})

test('con Assetto Corsa instalado dos veces, gana la que sale en el registro del juego', () => {
  const root = mkdtempSync(join(tmpdir(), 'mods-'))
  const dirs = { home: root, documents: root, localAppData: root, libraries: [join(root, 'vieja')] }
  const old = join(root, 'vieja', 'steamapps', 'common', 'assettocorsa', 'content')
  const played = join(root, 'jugada', 'assettocorsa', 'content')
  mkdirSync(old, { recursive: true })
  mkdirSync(played, { recursive: true })
  expect(modFolder('ac', dirs)).toBe(old) // sin registro
  mkdirSync(join(root, 'Assetto Corsa', 'logs'), { recursive: true })
  writeFileSync(join(root, 'Assetto Corsa', 'logs', 'log.txt'), `AC v1.16\nAPP: ${join(root, 'jugada', 'assettocorsa', 'apps', 'x.py')}\n`)
  expect(modFolder('ac', dirs)).toBe(played)
  rmSync(root, { recursive: true })
})

test('la carpeta elegida a mano manda; si desaparece o el id es inventado, vuelve a la detectada', () => {
  const { saveChosen, findFolder } = createRequire(import.meta.url)('../../../desktop/modfolders.cjs') as {
    saveChosen(file: string, id: string, dir: string): boolean
    findFolder(id: string, file: string, dirs: object): string | undefined
  }
  const root = mkdtempSync(join(tmpdir(), 'mods-'))
  const dirs = { home: root, documents: root, localAppData: root, libraries: [] }
  const file = join(root, 'mod-folders.json')
  const auto = join(root, 'Euro Truck Simulator 2', 'mod')
  const mine = join(root, 'mis-mods')
  mkdirSync(auto, { recursive: true })
  expect(findFolder('ets2', file, dirs)).toBe(auto) // sin archivo todavía
  mkdirSync(mine)
  expect(saveChosen(file, 'ets2', mine)).toBe(true)
  expect(findFolder('ets2', file, dirs)).toBe(mine)
  expect(saveChosen(file, 'toString', mine)).toBe(false)
  rmSync(mine, { recursive: true })
  expect(findFolder('ets2', file, dirs)).toBe(auto)
  rmSync(root, { recursive: true })
})

test('RBR: se reconoce por sus archivos, esté donde esté, y la carpeta elegida solo vale para leer nombres si es la del juego', () => {
  const { modFolder, saveChosen, rbrRoot } = createRequire(import.meta.url)('../../../desktop/modfolders.cjs') as {
    modFolder(id: string, dirs: object): string | undefined
    saveChosen(file: string, id: string, dir: string): boolean
    rbrRoot(file: string, dirs: object): string | undefined
  }
  const root = mkdtempSync(join(tmpdir(), 'mods-'))
  const dirs = { home: root, documents: root, localAppData: root, libraries: [], drives: [root] }
  const game = join(root, 'Richard Burns Rally')
  mkdirSync(game)
  expect(modFolder('rbr', dirs)).toBeUndefined() // una carpeta vacía no es el juego
  mkdirSync(join(game, 'Maps'))
  writeFileSync(join(game, 'Maps', 'Tracks.ini'), '')
  expect(modFolder('rbr', dirs)).toBe(game)
  const file = join(root, 'mod-folders.json')
  expect(saveChosen(file, 'rbr', join(game, 'Maps'))).toBe(true)
  expect(rbrRoot(file, dirs)).toBe(game)
  rmSync(root, { recursive: true })
})
