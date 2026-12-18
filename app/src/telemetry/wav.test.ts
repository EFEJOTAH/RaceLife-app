import { expect, test } from 'vitest'
import { encodeWav } from './wav'

test('el WAV lleva su cabecera y una muestra de 16 bits por valor', () => {
  const w = encodeWav(new Float32Array([0, 1, -1, 0.5]), 16000)
  const v = new DataView(w.buffer)
  expect(String.fromCharCode(...w.slice(0, 4))).toBe('RIFF')
  expect(String.fromCharCode(...w.slice(8, 12))).toBe('WAVE')
  expect(v.getUint32(24, true)).toBe(16000)
  expect(v.getUint32(40, true)).toBe(8)
  expect([v.getInt16(44, true), v.getInt16(46, true), v.getInt16(48, true)]).toEqual([0, 32767, -32767])
  expect(w.length).toBe(52)
})
