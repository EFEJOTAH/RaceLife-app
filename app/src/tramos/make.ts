// De un recorrido a la pista instalada en Assetto Corsa y, si se puede, también en AC Rally.
import type { LatLon } from '../lib/geo'
import { buildAcrStage } from './acr'
import { buildStage, type StageFile } from './build'
import { aerial, loadHeights } from './data'
import type { Note } from './geo'
import { loadScenery } from './scenery'
import { stageImages, stageTextures } from './textures'

export interface TrackInfo {
  id: string
  name: string
  date: string
  width: number
  unpaved: boolean
  lengthM: number
  climbM: number
  points: LatLon[]
  notes: Note[]
}

declare global {
  interface Window {
    petrolTracks?: {
      install: (id: string, files: StageFile[]) => Promise<string>
      list: () => Promise<TrackInfo[]>
      open: (id: string) => Promise<boolean>
      remove: (id: string) => Promise<boolean>
    }
    petrolAcr?: {
      check: () => Promise<string>
      list: () => Promise<{ id: string; name: string; km: number }[]>
      install: (id: string, name: string, stageJson: string, collision: Uint8Array, objects?: Uint8Array) => Promise<string>
      remove: (id: string) => Promise<void>
      onStep: (fn: (step: string) => void) => () => void
    }
  }
}

const trackId = (name: string) => `rl_${name.normalize('NFD').replace(/[^\x20-\x7e]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'tramo'}`
export const km = (m: number) => `${(m / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} km`
/** Electron añade «Error invoking remote method…» delante del mensaje: fuera. */
export const reason = (e: unknown) => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : 'Algo ha fallado.')

export interface MakeInput {
  name: string
  points: LatLon[]
  width: number
  unpaved: boolean
  /** Suelo con foto aérea. */
  photo: boolean
  /** Casas, vallas y árboles de verdad. */
  real: boolean
  rally: boolean
}

type Step = (text: string) => void

/** Lo que hay junto a la carretera, y qué no se ha podido saber. */
async function surroundings(points: LatLon[], trees: ReturnType<typeof aerial>['trees'], step: Step) {
  const { scenery, warnings } = await loadScenery(points, step)
  try {
    // de uno en uno: son miles y no caben como argumentos de push
    for (const tree of await trees(points, (n, total) => step(`Buscando árboles en la foto aérea: ${n} de ${total}…`))) scenery.trees.push(tree)
  } catch {
    warnings.push('sin los árboles de la foto aérea')
  }
  return { scenery, warnings }
}

/** Monta la pista contando cada paso. Devuelve cómo ha acabado y las notas del copiloto. */
export async function makeTrack({ name, points, width, unpaved, photo, real, rally }: MakeInput, step: Step): Promise<{ status: string; notes: Note[] }> {
  const id = trackId(name)
  step('Descargando el relieve…')
  const heightAt = await loadHeights(points)
  const air = aerial()
  const around = real ? await surroundings(points, air.trees, step) : undefined
  const scenery = around?.scenery

  step('Montando la pista…')
  const stage = await buildStage({
    id, name, points, width, unpaved, heightAt, scenery,
    photo: photo ? air.photo : undefined,
    textures: await stageTextures(unpaved, !!scenery),
    progress: (n, total) => step(`Montando el terreno: ${n} de ${total}…`),
  })
  const { notes, lengthM, climbM } = stage
  const info: Omit<TrackInfo, 'id'> = { name, date: new Date().toISOString(), width, unpaved, lengthM, climbM, points, notes }
  const files = [...stage.files, ...(await stageImages(stage)), { path: 'racelife.json', data: new TextEncoder().encode(JSON.stringify(info)) }]
  const size = `${(files.reduce((n, f) => n + f.data.length, 0) / 1e6).toFixed(0)} MB`
  const missing = around?.warnings.length ? ` Ojo: ${around.warnings.join('; ')}.` : ''
  const extra = scenery ? ` Junto a la carretera hay datos de ${scenery.buildings.length} edificios y ${scenery.barriers.length} vallas, muros o setos.${missing}` : ''
  if (!window.petrolTracks) return { notes, status: `Pista montada (${size}, ${km(lengthM)}). Para instalarla usa la app de Windows.${extra}` }

  step('Copiando a Assetto Corsa…')
  await window.petrolTracks.install(id, files)
  const done = `Lista: «${name}» ya está en Assetto Corsa (${km(lengthM)}, ${size}).${extra}`
  if (!rally || !window.petrolAcr) return { notes, status: done }

  const stop = window.petrolAcr.onStep((text) => step(`${done} AC Rally: ${text}`))
  try {
    step(`${done} AC Rally: preparando el tramo…`)
    const acr = await buildAcrStage({ id, name, points, width, unpaved, heightAt, scenery })
    await window.petrolAcr.install(acr.id, name, acr.stageJson, acr.collision, acr.objects)
    return { notes, status: `${done} También en AC Rally (${km(acr.lengthM)}), en la ubicación «RaceLife».` }
  } catch (e) {
    return { notes, status: `${done} En AC Rally no: ${reason(e)}` }
  } finally {
    stop()
  }
}
