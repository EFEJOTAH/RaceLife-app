// Lectores mínimos de los formatos de SCS: PMG 0x15 (geometría), PMD 0x04 (variantes y materiales) y DDS a PNG.
const fs = require('node:fs')
const zlib = require('node:zlib')

const tok = (v) => { let s = ''; for (; v > 0n; v /= 38n) s += '0123456789abcdefghijklmnopqrstuvwxyz_'[Number(v % 38n) - 1] ?? ''; return s }

function pmg(file) {
  const b = fs.readFileSync(file)
  if (b[0] !== 0x15) throw new Error('pmg versión ' + b[0])
  const i32 = (o) => b.readInt32LE(o), f = (o) => b.readFloatLE(o), t = (o) => tok(b.readBigUInt64LE(o))
  const [nPiece, nPart, nBone, , nLoc] = [4, 8, 12, 16, 20].map(i32)
  const parts = Array.from({ length: nPart }, (_, k) => { const o = i32(76) + k * 24; return { name: t(o), pieces: i32(o + 8), first: i32(o + 12), locs: i32(o + 16), firstLoc: i32(o + 20) } })
  const locs = Array.from({ length: nLoc }, (_, k) => { const o = i32(80) + k * 44; return { name: t(o), pos: [f(o + 8), f(o + 12), f(o + 16)], scale: f(o + 20), rot: [f(o + 24), f(o + 28), f(o + 32), f(o + 36)] } })
  const pieces = Array.from({ length: nPiece }, (_, k) => {
    const o = i32(84) + k * 100
    const nIdx = i32(o), nV = i32(o + 4), uvW = i32(o + 12)
    const P = i32(o + 64), N = i32(o + 68), T = i32(o + 72), I = i32(o + 96)
    let stride = 24
    if (i32(o + 84) >= 0) stride += 16
    if (i32(o + 76) >= 0) stride += 4
    if (i32(o + 80) >= 0) stride += 4
    stride += uvW * 8
    if (nBone > 0) stride += 8
    const ch = Math.min(1, uvW - 1) // el segundo juego de UV es el de la rotulación de empresa
    const pos = [], nor = [], uv = [], uv2 = []
    for (let v = 0; v < nV; v++) {
      for (let c = 0; c < 3; c++) { pos.push(f(P + v * stride + c * 4)); nor.push(f(N + v * stride + c * 4)) }
      if (uvW > 0 && T >= 0) { uv.push(f(T + v * stride), f(T + v * stride + 4)); uv2.push(f(T + v * stride + ch * 8), f(T + v * stride + ch * 8 + 4)) } else { uv.push(0, 0); uv2.push(0, 0) }
    }
    const idx = Array.from({ length: nIdx }, (_, j) => b.readUInt16LE(I + j * 2))
    return { material: i32(o + 16), pos, nor, uv, uv2, idx }
  })
  return { parts, locs, pieces }
}

function pmd(file) {
  const b = fs.readFileSync(file), u = (o) => b.readUInt32LE(o)
  if (u(0) !== 4) throw new Error('pmd versión ' + u(0))
  const [nMat, nLook, , nVar, nPart, nAttr, valSize] = [4, 8, 12, 16, 20, 24, 28].map(u)
  const names = (off, n) => Array.from({ length: n }, (_, k) => tok(b.readBigUInt64LE(off + k * 8)))
  const looks = names(u(36), nLook), variants = names(u(40), nVar)
  const links = Array.from({ length: nPart }, (_, k) => [b.readInt32LE(u(44) + k * 8), b.readInt32LE(u(44) + k * 8 + 4)])
  const defs = Array.from({ length: nAttr }, (_, k) => ({ name: tok(b.readBigUInt64LE(u(52) + k * 16)), off: b.readInt32LE(u(52) + k * 16 + 12) }))
  const visible = variants.map((_, v) => links.map(([from, to]) => {
    for (let a = from; a < to; a++) if (defs[a].name === 'visible') return b.readInt32LE(u(48) + v * valSize + defs[a].off) !== 0
    return true
  }))
  const str = (o) => b.toString('utf8', o, b.indexOf(0, o))
  const materials = looks.map((_, l) => Array.from({ length: nMat }, (_, m) => {
    const p = u(56) + (l * nMat + m) * 4
    for (const at of [u(p), u(60) + u(p), p + u(p)]) { if (at > 0 && at < b.length) { const s = str(at); if (/^[\w/.\-]+$/.test(s)) return s } }
    return '?'
  }))
  return { looks, variants, visible, materials }
}

function dds(b) {
  if (b.toString('ascii', 0, 4) !== 'DDS ') throw new Error('no es DDS')
  const h = b.readUInt32LE(12), w = b.readUInt32LE(16), cc = b.toString('ascii', 84, 88)
  let off = 128, fmt = cc
  if (cc === 'DX10') {
    const f = b.readUInt32LE(128)
    off = 148
    fmt = { 28: 'RGBA', 29: 'RGBA', 87: 'BGRA', 91: 'BGRA', 71: 'DXT1', 72: 'DXT1', 74: 'DXT3', 75: 'DXT3', 77: 'DXT5', 78: 'DXT5' }[f]
    if (!fmt) throw new Error('DXGI ' + f)
  } else if (!/^DXT[135]$/.test(cc)) {
    if (b.readUInt32LE(88) !== 32) throw new Error('bits ' + b.readUInt32LE(88))
    fmt = b.readUInt32LE(92) === 0xff ? 'RGBA' : 'BGRA'
  }
  const out = Buffer.alloc(w * h * 4)
  if (fmt === 'RGBA' || fmt === 'BGRA') {
    const bgr = fmt === 'BGRA'
    for (let i = 0; i < w * h * 4; i += 4) {
      const s = off + i
      out[i] = b[s + (bgr ? 2 : 0)]; out[i + 1] = b[s + 1]; out[i + 2] = b[s + (bgr ? 0 : 2)]; out[i + 3] = b[s + 3]
    }
    return { w, h, out }
  }
  const c565 = (v) => [((v >> 11) & 31) * 255 / 31, ((v >> 5) & 63) * 255 / 63, (v & 31) * 255 / 31]
  let p = off
  for (let by = 0; by < h; by += 4) for (let bx = 0; bx < w; bx += 4) {
    let alpha = null
    if (fmt === 'DXT5') {
      const a0 = b[p], a1 = b[p + 1], bits = b.readUIntLE(p + 2, 6), t = [a0, a1]
      if (a0 > a1) for (let k = 1; k < 7; k++) t.push(((7 - k) * a0 + k * a1) / 7)
      else { for (let k = 1; k < 5; k++) t.push(((5 - k) * a0 + k * a1) / 5); t.push(0, 255) }
      alpha = Array.from({ length: 16 }, (_, i) => t[Math.floor(bits / 2 ** (3 * i)) & 7])
      p += 8
    } else if (fmt === 'DXT3') {
      alpha = Array.from({ length: 16 }, (_, i) => ((b[p + (i >> 1)] >> ((i & 1) * 4)) & 15) * 17)
      p += 8
    }
    const v0 = b.readUInt16LE(p), v1 = b.readUInt16LE(p + 2), idx = b.readUInt32LE(p + 4)
    const A = c565(v0), B = c565(v1), mix = (x, y) => A.map((a, i) => a * x + B[i] * y)
    const four = fmt !== 'DXT1' || v0 > v1
    const pal = four ? [A, B, mix(2 / 3, 1 / 3), mix(1 / 3, 2 / 3)] : [A, B, mix(0.5, 0.5), [0, 0, 0]]
    for (let i = 0; i < 16; i++) {
      const x = bx + (i & 3), y = by + (i >> 2)
      if (x >= w || y >= h) continue
      const k = (idx >>> (2 * i)) & 3, o = (y * w + x) * 4
      out[o] = pal[k][0]; out[o + 1] = pal[k][1]; out[o + 2] = pal[k][2]
      out[o + 3] = alpha ? alpha[i] : (!four && k === 3 ? 0 : 255)
    }
    p += 8
  }
  return { w, h, out }
}

/** Recorta el margen transparente (los logotipos vienen centrados en un lienzo ancho). */
function trim({ w, h, out }) {
  let x0 = w, x1 = -1, y0 = h, y1 = -1
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (out[(y * w + x) * 4 + 3] > 32) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  if (x1 < 0) return { w, h, out }
  const nw = x1 - x0 + 1, nh = y1 - y0 + 1, cut = Buffer.alloc(nw * nh * 4)
  for (let y = 0; y < nh; y++) out.copy(cut, y * nw * 4, ((y + y0) * w + x0) * 4, ((y + y0) * w + x1 + 1) * 4)
  return { w: nw, h: nh, out: cut }
}

function png({ w, h, out }) {
  const chunk = (t, d) => {
    const c = Buffer.alloc(12 + d.length)
    c.writeUInt32BE(d.length); c.write(t, 4); d.copy(c, 8)
    c.writeUInt32BE(zlib.crc32(c.subarray(4, 8 + d.length)), 8 + d.length)
    return c
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w); ihdr.writeUInt32BE(h, 4); ihdr.set([8, 6, 0, 0, 0], 8)
  const raw = Buffer.alloc(h * (1 + w * 4))
  for (let y = 0; y < h; y++) out.copy(raw, y * (1 + w * 4) + 1, y * w * 4, (y + 1) * w * 4)
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

module.exports = { pmg, pmd, dds, trim, png }
