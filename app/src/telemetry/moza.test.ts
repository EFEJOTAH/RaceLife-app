import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deflateRawSync } from 'node:zlib'
import { expect, test } from 'vitest'

const { readMoza } = createRequire(import.meta.url)('../../../desktop/moza.cjs')

const u16 = (n: number) => Buffer.from([n >> 8, n & 255])
const u32 = (n: number) => Buffer.from([(n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255])

/** Un .rcc (formato 1, sin comprimir) con las rutas que se le den. */
function rcc(files: Record<string, string>): Buffer {
  type Node = { name: string; kids: Node[]; data?: Buffer }
  const root: Node = { name: '', kids: [] }
  for (const [path, text] of Object.entries(files)) {
    let at = root
    for (const part of path.slice(1).split('/')) {
      let next = at.kids.find((k) => k.name === part)
      if (!next) at.kids.push((next = { name: part, kids: [] }))
      at = next
    }
    at.data = Buffer.from(text)
  }
  const nodes = [root]
  for (let i = 0; i < nodes.length; i++) nodes.push(...nodes[i].kids)
  const names: Buffer[] = []
  const datas: Buffer[] = []
  const len = (l: Buffer[]) => l.reduce((n, b) => n + b.length, 0)
  const tree = nodes.map((n) => {
    const nameAt = len(names)
    names.push(u16(n.name.length), u32(0), Buffer.from(n.name, 'utf16le').swap16())
    if (!n.data) return Buffer.concat([u32(nameAt), u16(2), u32(n.kids.length), u32(n.kids.length ? nodes.indexOf(n.kids[0]) : 0)])
    const dataAt = len(datas)
    datas.push(u32(n.data.length), n.data)
    return Buffer.concat([u32(nameAt), u16(0), u32(0), u32(dataAt)])
  })
  const [t, d, m] = [Buffer.concat(tree), Buffer.concat(datas), Buffer.concat(names)]
  return Buffer.concat([Buffer.from('qres'), u32(1), u32(20), u32(20 + t.length), u32(20 + t.length + d.length), t, d, m])
}

/** Un zip con un solo fichero, comprimido. */
function zip(name: string, text: string): Buffer {
  const le = (n: number, size: number) => Buffer.from(Array.from({ length: size }, (_, i) => (n >>> (8 * i)) & 255))
  const body = deflateRawSync(Buffer.from(text))
  const local = Buffer.concat([le(0x04034b50, 4), Buffer.alloc(14), le(body.length, 4), Buffer.alloc(4), le(name.length, 2), le(0, 2), Buffer.from(name), body])
  const central = Buffer.concat([le(0x02014b50, 4), Buffer.alloc(6), le(8, 2), Buffer.alloc(8), le(body.length, 4), Buffer.alloc(4), le(name.length, 2), Buffer.alloc(12), le(0, 4), Buffer.from(name)])
  const end = Buffer.concat([le(0x06054b50, 4), Buffer.alloc(6), le(1, 2), le(central.length, 4), le(local.length, 4), le(0, 2)])
  return Buffer.concat([local, central, end])
}

test('saca el aro puesto, la base y el giro de lo que guarda Pit House', () => {
  const root = mkdtempSync(join(tmpdir(), 'moza-'))
  const bin = join(root, 'bin')
  const docs = join(root, 'docs')
  for (const d of [bin, join(docs, 'LocalParameters', 'Steering'), join(docs, 'Presets', 'Motor')]) mkdirSync(d, { recursive: true })
  const products = [
    { productCategory: 'Steering Wheel', names: { en_US: 'Comodín' }, imageFileName: 'img_w06@2x', productTypeRegexPattern: '.*' },
    { productCategory: 'Steering Wheel', names: { en_US: 'CS V2 Steering Wheel' }, imageFileName: 'img_w01@2x', productTypeRegexPattern: '^CS$|^CS V2.1$' },
    { productCategory: 'Wheel Base', names: { en_US: 'R5 Pro Base' }, imageFileName: 'img_d13_r5@2x' },
  ]
  writeFileSync(join(bin, 'general.product_infos.rcc'), rcc({ '/general.product_infos/config.json': '﻿' + JSON.stringify(products), '/general.product_infos/images/img_d13_r5@2x.png': 'base' }))
  writeFileSync(join(bin, 'resource.rcc'), rcc({ '/images/Steering/img_W01_Wheel.png': 'aro', '/images/Steering/ButtonId/Dark/img_w01_buttonId.png': 'mapa' }))
  writeFileSync(join(docs, 'LocalParameters', 'Steering', 'CS V2.1.json'), '{}')
  writeFileSync(join(docs, 'Presets', 'config.ini'), '[LastUsedPreset]\nabc=p1\n\n[Other]\nversion=100\n')
  writeFileSync(join(docs, 'Presets', 'Motor', 'p1.mzpreset'), zip('preset.json', JSON.stringify({ name: 'Mi ajuste', devices: ['R5 Pro'], deviceParams: { maximumSteeringAngle: 270, gameForceFeedbackStrength: 100 } })))
  try {
    const m = readMoza(bin, docs)
    const b64 = (s: string) => `data:image/png;base64,${Buffer.from(s).toString('base64')}`
    expect(m.rim).toEqual({ code: 'w01', name: 'CS V2 Steering Wheel', photo: b64('aro'), map: b64('mapa') })
    expect(m.gear).toEqual([{ kind: 'Base', name: 'R5 Pro Base', photo: b64('base'), preset: 'Mi ajuste' }])
    expect(m.degrees).toBe(540)
    expect(m.ffb).toBe(100)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('la app de Windows carga el lector (sin él falla en silencio y no salen ni el aro ni las fotos)', () => {
  const main = readFileSync(createRequire(import.meta.url).resolve('../../../desktop/main.cjs'), 'utf8')
  expect(main).toContain("const { readMoza } = require('./moza.cjs')")
  expect(main).not.toMatch(/(?<![.\w])join\(/) // `join` suelto tampoco existe ahí
})
