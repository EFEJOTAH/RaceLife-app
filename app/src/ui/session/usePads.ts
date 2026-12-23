import { useEffect, useReducer, useRef, useState } from 'preact/hooks'
import { isController, layout, readReport, type Field, type HidCollection } from '../../telemetry/hid'

/** Lo que usamos de WebHID (TypeScript no lo trae). */
interface HidDevice {
  vendorId: number
  productId: number
  productName: string
  opened: boolean
  collections: HidCollection[]
  open(): Promise<void>
  close(): Promise<void>
  addEventListener(type: 'inputreport', cb: (e: { reportId: number; data: DataView }) => void): void
  removeEventListener(type: 'inputreport', cb: (e: { reportId: number; data: DataView }) => void): void
}
interface Hid {
  getDevices(): Promise<HidDevice[]>
  requestDevice(o: { filters: { usagePage: number; usage?: number }[] }): Promise<HidDevice[]>
  addEventListener(type: 'connect' | 'disconnect', cb: () => void): void
  removeEventListener(type: 'connect' | 'disconnect', cb: () => void): void
}
const hid = (): Hid | undefined => (navigator as { hid?: Hid }).hid

/** ¿Se puede leer el volante? Solo en la app de Windows. */
export const hidAvailable = () => !!hid()

export interface Pad {
  key: string
  name: string
  brand?: string
  fields: Field[]
  /** último valor de cada campo (ver `readReport`); sin entrada = el aparato aún no lo ha mandado */
  values: Map<Field, number>
  tested: Set<string>
  last?: string
  /** pedales que no son de MOZA, reconocidos por su identificador */
  pedalSet?: PedalSet
}

// Windows presenta los T-LCM de casa como «T-Rudder» (044F:B679).
// Sus ejes X e Y descansan en el máximo y bajan al pisar (medido): `reversed` los pone al derecho.
export type PedalRole = 'gas' | 'brake' | 'clutch' | 'hand'
interface PedalSet { name: string; reversed: string[]; roles: Record<string, PedalRole> }
const PEDAL_SETS: Record<string, PedalSet> = {
  '1103:46713': { name: 'Thrustmaster T-LCM', reversed: ['X', 'Y'], roles: { X: 'gas', Y: 'brake' } },
  // los mismos por USB se presentan como «T-Pedals» (044F:B678); medido pisando los tres
  '1103:46712': { name: 'Thrustmaster T-LCM', reversed: ['Z', 'Rz', 'Deslizador'], roles: { Rz: 'gas', Z: 'brake', Deslizador: 'clutch' } },
}

// El fabricante va en el identificador USB; muchos aparatos no lo ponen en el nombre
const BRANDS: Record<number, string> = {
  0x346e: 'MOZA', 0x044f: 'Thrustmaster', 0x046d: 'Logitech', 0x0eb7: 'Fanatec', 0x2433: 'Asetek', 0x3416: 'Cammus', 0x36e6: 'PXN', 0x11ff: 'PXN', 0x10f5: 'Turtle Beach', 0x045b: 'FFBeast',
}
const fullName = (brand: string | undefined, name: string) => (!brand || name.toLowerCase().includes(brand.toLowerCase()) ? name || 'Mando sin nombre' : `${brand} ${name}`.trim())

/** Los volantes, pedales y botoneras conectados, leídos en directo. `searching` hasta que se ha mirado una vez. */
export function usePads() {
  const [pads, setPads] = useState<Pad[]>()
  const [, refresh] = useReducer<number, void>((n) => n + 1, 0)
  const find = useRef<() => void>(undefined)

  useEffect(() => {
    const api = hid()
    if (!api) return
    let dead = false
    let off: (() => void)[] = []
    // los volantes mandan cientos de informes por segundo: se apuntan todos y se pinta una vez por fotograma
    let raf = 0
    const redraw = () => (raf ||= requestAnimationFrame(() => { raf = 0; refresh() }))
    const detach = () => { off.forEach((f) => f()); off = [] }
    const scan = async () => {
      const devices = (await api.getDevices()).filter((d) => isController(d.collections))
      const next: Pad[] = []
      const listeners: (() => void)[] = []
      for (const [i, d] of devices.entries()) {
        const fields = layout(d.collections)
        if (!fields.length) continue
        const pedalSet = PEDAL_SETS[`${d.vendorId}:${d.productId}`]
        const pad: Pad = { key: `${d.vendorId}:${d.productId}:${i}`, name: pedalSet?.name ?? fullName(BRANDS[d.vendorId], d.productName), brand: BRANDS[d.vendorId], fields, values: new Map(), tested: new Set(), pedalSet }
        const read = (e: { reportId: number; data: DataView }) => {
          for (const [f, v] of readReport(fields, e.reportId, e.data)) {
            if (f.kind === 'button' && v && !pad.values.get(f)) { pad.last = f.id; pad.tested.add(f.id) }
            pad.values.set(f, pedalSet?.reversed.includes(f.id) ? 1 - v : v)
          }
          redraw()
        }
        try {
          if (!d.opened) await d.open()
        } catch {
          continue // otro programa lo tiene en exclusiva
        }
        d.addEventListener('inputreport', read)
        listeners.push(() => d.removeEventListener('inputreport', read))
        next.push(pad)
      }
      if (dead) return listeners.forEach((f) => f())
      detach()
      off = listeners
      setPads(next)
    }
    const rescan = () => void scan().catch(() => setPads([]))
    find.current = () => void api.requestDevice({ filters: [{ usagePage: 1, usage: 4 }, { usagePage: 1, usage: 5 }, { usagePage: 1, usage: 8 }, { usagePage: 2 }] }).then(rescan, () => undefined)
    rescan()
    api.addEventListener('connect', rescan)
    api.addEventListener('disconnect', rescan)
    return () => {
      dead = true
      detach()
      api.removeEventListener('connect', rescan)
      api.removeEventListener('disconnect', rescan)
      cancelAnimationFrame(raf)
    }
  }, [])

  return {
    pads,
    searching: !pads,
    /** pide permiso a Windows para los que falten */
    find: () => find.current?.(),
    /** empieza de cero la prueba de botones */
    reset: (pad: Pad) => { pad.tested.clear(); pad.last = undefined; refresh() },
  }
}
