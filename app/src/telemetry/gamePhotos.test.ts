import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../db/db'
import { getPhoto, listCircuits, listVehicles, saveCircuit, saveVehicle, setCircuitImage } from '../db/repo'
import { findGamePhoto, findTrackPhoto, fillGamePhotos, putGamePhoto, putTrackPhoto, type PhotoDeps } from './gamePhotos'
import { ensureVehicle } from './record'
import { RBR_SIM } from './rbr'

const bytes = (...n: number[]) => new Uint8Array(n).buffer
const deps: PhotoDeps = {
  cars: {
    list: async (game) => (game === 'rbr' ? [{ id: '107', name: 'Toyota GR Yaris Rally2' }] : []),
    photo: async () => ({ bytes: new Uint8Array([1, 2, 3]), mime: 'image/jpeg' }),
  },
  load: async (file) => ({ bytes: new TextEncoder().encode(file).buffer as ArrayBuffer, mime: 'image/png' }),
  cut: async () => ({ bytes: bytes(7, 7), mime: 'image/png' }),
}
const only = async () => (await listVehicles())[0]
const stored = async () => [...new Uint8Array((await getPhoto((await only()).photoId!))!.bytes)]
const yaris = () => ensureVehicle('Toyota GR Yaris Rally2', RBR_SIM)

beforeEach(async () => {
  await Promise.all([db.vehicles.clear(), db.photos.clear(), db.circuits.clear()])
})

describe('fotos de coche del juego', () => {
  it('pone la del juego, sin fondo, al coche que no tiene', async () => {
    await yaris()
    await fillGamePhotos(deps)
    expect(await stored()).toEqual([7, 7])
  })

  it('recorta la que se quedó entera', async () => {
    const v = await yaris()
    await putGamePhoto(v.id, false, { ...deps, cut: null })
    expect(await stored()).toEqual([1, 2, 3])
    await fillGamePhotos(deps)
    expect(await stored()).toEqual([7, 7])
  })

  it('no toca la que subiste tú, salvo que la pidas', async () => {
    const v = await yaris()
    await saveVehicle(v, { bytes: bytes(9), mime: 'image/jpeg' })
    await fillGamePhotos(deps)
    expect(await stored()).toEqual([9])
    expect(await putGamePhoto(v.id, true, deps)).toBe(true)
    expect(await stored()).toEqual([7, 7])
  })

  it('cambia la que se bajó sola de internet', async () => {
    const v = await yaris()
    await saveVehicle({ ...v, photoCredit: 'Wikimedia' }, { bytes: bytes(9), mime: 'image/png' })
    await fillGamePhotos(deps)
    expect(await stored()).toEqual([7, 7])
    expect((await only()).photoCredit).toBeUndefined()
  })

  it('un coche que el juego no conoce se queda como está', async () => {
    await ensureVehicle('Seat Panda', RBR_SIM)
    await fillGamePhotos(deps)
    expect((await only()).photoId).toBeUndefined()
  })

  it('pone la imagen del juego al circuito que no tiene, y no toca la tuya', async () => {
    const tracks: PhotoDeps = {
      ...deps,
      cars: {
        list: async (game) => (game === 'actracks' ? [{ id: 'ks_nurburgring/layout_gp_a', name: 'ks_nurburgring/layout_gp_a' }] : [{ id: '10', name: "Cote D'Arbroz" }]),
        photo: async () => ({ bytes: new Uint8Array([4, 5]), mime: 'image/jpeg' }),
      },
    }
    const ac = await saveCircuit({ name: 'Nurburgring (Layout Gp A)', kind: 'circuit', sim: 'Assetto Corsa' })
    const rbr = await saveCircuit({ name: "Cote D'arbroz", kind: 'stage', sim: RBR_SIM })
    const mine = await saveCircuit({ name: 'Monza GP', kind: 'circuit', sim: 'Assetto Corsa EVO' })
    await setCircuitImage(mine.id, { bytes: bytes(9), mime: 'image/jpeg' })
    await fillGamePhotos(tracks)
    const image = async (id: string) => [...new Uint8Array((await getPhoto((await listCircuits()).find((c) => c.id === id)!.imageId!))!.bytes)]
    expect(await image(ac.id)).toEqual([4, 5])
    expect(await image(rbr.id)).toEqual([4, 5])
    expect(await image(mine.id)).toEqual([9])
    expect(await putTrackPhoto(mine.id, true, tracks)).toBe(true)
    expect(new TextDecoder().decode((await getPhoto((await listCircuits()).find((c) => c.id === mine.id)!.imageId!))!.bytes)).toBe('stages/evo/monza-gp.jpg')
  })

  it('reconoce los trazados de EVO y los tramos de Rally', async () => {
    const file = async (name: string, sim = 'Assetto Corsa EVO') =>
      findTrackPhoto({ id: 'x', name, kind: 'circuit', sim, updatedAt: 0 }, deps).then((p) => p && new TextDecoder().decode(p.bytes))
    expect(await file('Nurburgring Touristenfahrten Time Attack')).toBe('stages/evo/nurburgring-touristenfahrten.jpg')
    expect(await file('Nurburgring')).toBe('stages/evo/nurburgring-gpstrecke.jpg')
    expect(await file('Imola GP Time Attack')).toBe('stages/evo/imola-gp.jpg')
    expect(await file('Watkins Glen GP')).toBe('stages/evo/watkinsgleninternational-gp.jpg')
    expect(await file('Alsacia Obersteigen', 'Assetto Corsa Rally')).toBe('stages/acr/saverne__t-obersteigen.jpg')
    expect(await file('Jarama')).toBeUndefined()
  })

  it('reconoce los coches de Rally y EVO por su nombre', async () => {
    const file = async (make: string, model: string, sim: string) =>
      findGamePhoto({ id: 'x', make, model, type: 'virtual', simulators: [sim], updatedAt: 0 } as never, deps)
        .then((p) => p && new TextDecoder().decode(p.bytes))
    expect(await file('Lancia', 'Delta S4 Evo2', 'Assetto Corsa Rally')).toBe('cars/acr/lanciadeltas4evo.png')
    expect(await file('Lancia', 'Stratoshf', 'Assetto Corsa Rally')).toBe('cars/acr/lanciastratos.png')
    expect(await file('Porsche', '992 GT3 RS', 'Assetto Corsa EVO')).toBe('cars/evo/ks_porsche_992_gt3_rs.jpg')
    expect(await file('Alfa', 'Romeo Giulia GTAm', 'Assetto Corsa EVO')).toBe('cars/evo/ks_alfa_romeo_giulia_gtam.jpg')
    expect(await file('Seat', 'Panda', 'Assetto Corsa EVO')).toBeUndefined()
  })
})
