import { describe, expect, it } from 'vitest'
import { isController, layout, readReport, type HidCollection } from './hid'

// como una base de volante: 40 botones, volante de 16 bits declarado 0…-1, cruceta de 4 bits y relleno
const wheel: HidCollection[] = [
  {
    usagePage: 1,
    usage: 4,
    inputReports: [
      {
        reportId: 1,
        items: [
          { isRange: true, usageMinimum: 0x90001, usageMaximum: 0x90028, reportSize: 1, reportCount: 40, logicalMinimum: 0, logicalMaximum: 1 },
          { usages: [0x10030], reportSize: 16, reportCount: 1, logicalMinimum: 0, logicalMaximum: -1 },
          { usages: [0x10039], reportSize: 4, reportCount: 1, logicalMinimum: 0, logicalMaximum: 7 },
          { isConstant: true, reportSize: 4, reportCount: 1 },
          { usages: [0x10036, 0x10036], reportSize: 8, reportCount: 2, logicalMinimum: -127, logicalMaximum: 127 },
        ],
      },
    ],
  },
]

describe('lectura de volantes y botoneras', () => {
  const fields = layout(wheel)
  // botones 1 y 37 pulsados, volante al máximo, cruceta a la derecha, deslizadores al mínimo y al máximo
  const data = new DataView(new Uint8Array([0x01, 0, 0, 0, 0x10, 0xff, 0xff, 0x02, 0x81, 0x7f]).buffer)
  const values = Object.fromEntries(readReport(fields, 1, data).map(([f, v]) => [f.kind === 'button' ? `b${f.id}` : f.id, v]))

  it('ve todos los botones con su número, también por encima del 32', () => {
    expect(fields.filter((f) => f.kind === 'button')).toHaveLength(40)
    expect(Object.keys(values).filter((k) => k.startsWith('b') && values[k])).toEqual(['b1', 'b37'])
  })

  it('escala los ejes y la cruceta, saltando el relleno', () => {
    expect(values.X).toBe(1)
    expect(values.Cruceta).toBe(2)
    expect(values.Deslizador).toBe(0)
    expect(values['Deslizador 2']).toBe(1)
  })

  it('no lee informes de otro número ni toma teclados por volantes', () => {
    expect(readReport(fields, 2, data)).toEqual([])
    expect(isController(wheel)).toBe(true)
    expect(isController([{ usagePage: 1, usage: 6 }])).toBe(false)
  })
})
