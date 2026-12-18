import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { streamFiles } from './extras'
import { defaultPrefs } from './store'

const extras = createRequire(import.meta.url)('../../../desktop/truck-extras.cjs') as {
  cleanOverlay(data: unknown): { pos: string; lines: string[] } | null
  writeStream(dir: string, files: unknown): void
  findShortcut(dirs: string[], app: string): string | undefined
  STREAM_FILES: string[]
}

test('el cartel recorta lo que llega y los textos solo tienen nombres fijos', () => {
  expect(extras.cleanOverlay({ pos: 'zz', lines: Array(20).fill('x'.repeat(999)) })).toMatchObject({ pos: 'tc', lines: expect.arrayContaining(['x'.repeat(160)]) })
  expect(extras.cleanOverlay({ pos: 'tl', lines: [] })).toBeNull()
  // la app y Windows tienen que hablar de los mismos archivos
  expect(Object.keys(streamFiles(undefined, undefined, defaultPrefs())).sort()).toEqual([...extras.STREAM_FILES].sort())

  const dir = mkdtempSync(join(tmpdir(), 'racelife-'))
  try {
    extras.writeStream(dir, { from: 'Madrid', '../fuera': 'no' })
    expect(readdirSync(dir)).toHaveLength(extras.STREAM_FILES.length)
    expect(readFileSync(join(dir, 'from.txt'), 'utf8')).toBe('Madrid')

    const menu = join(dir, 'menu', 'TruckersMP')
    mkdirSync(menu, { recursive: true })
    writeFileSync(join(menu, 'TruckersMP Uninstall.lnk'), '')
    writeFileSync(join(menu, 'TruckersMP Launcher.lnk'), '')
    expect(extras.findShortcut([join(dir, 'menu')], 'truckersmp')).toBe(join(menu, 'TruckersMP Launcher.lnk'))
    expect(extras.findShortcut([join(dir, 'menu')], 'otra')).toBeUndefined()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
