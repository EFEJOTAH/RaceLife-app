// Cámara a bordo: con el interruptor encendido graba la ventana del juego mientras conduces y guarda un vídeo por vuelta, solo en este PC.
import { readText, writeText } from '../lib/store'
export type LapVideo = { ms: number; at: number; /** ms de vídeo antes de que empiece la vuelta */ offsetMs: number; blob: Blob }

const KEY = 'racelife.onboard'
const KEEP = 8
const IDLE_MS = 15_000

export const onboardOn = (): boolean => readText(KEY) === '1'
export function setOnboard(on: boolean): void {
  writeText(KEY, on ? '1' : '0')
  if (!on) stopAll()
}
export const onboardAvailable = (): boolean => typeof window !== 'undefined' && !!window.petrolCoach?.screenId

let stream: MediaStream | undefined
let take: { rec: MediaRecorder; since: number } | undefined
let opening = false
let idle: ReturnType<typeof setTimeout> | undefined

function record(): void {
  if (!stream) return
  const rec = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8', videoBitsPerSecond: 2_500_000 })
  take = { rec, since: performance.now() }
  rec.start()
}

function stopAll(): void {
  clearTimeout(idle)
  if (take?.rec.state === 'recording') take.rec.stop()
  take = undefined
  stream?.getTracks().forEach((t) => t.stop())
  stream = undefined
}

/** Lo llama la telemetría con cada muestra: abre la grabación al empezar a rodar y la cierra cuando dejan de llegar datos. */
export function onboardSample(kmh: number, game?: string): void {
  if (!onboardAvailable() || !onboardOn()) return
  if (stream) {
    clearTimeout(idle)
    idle = setTimeout(stopAll, IDLE_MS)
    return
  }
  if (opening || kmh < 20 || !game) return
  opening = true
  void window.petrolCoach!.screenId!(game)
    .then((id) => {
      if (!id) throw new Error('sin ventana del juego')
      const video = { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: id, maxWidth: 1280, maxHeight: 720, maxFrameRate: 30 } }
      return navigator.mediaDevices.getUserMedia({ audio: false, video } as unknown as MediaStreamConstraints)
    })
    .then((s) => {
      opening = false
      if (!onboardOn()) return s.getTracks().forEach((t) => t.stop())
      stream = s
      record()
      idle = setTimeout(stopAll, IDLE_MS)
    })
    .catch(() => {
      // no se pudo capturar: se reintenta dentro de un rato, no en cada muestra
      setTimeout(() => (opening = false), 30_000)
    })
}

/** Lo llama la telemetría al cruzar meta: cierra el vídeo de la vuelta que acaba y empieza el de la siguiente. */
export function onboardLap(ms: number | undefined): void {
  const done = take
  if (!done || done.rec.state !== 'recording') return
  const length = performance.now() - done.since
  const chunks: Blob[] = []
  done.rec.ondataavailable = (e) => chunks.push(e.data)
  done.rec.onstop = () => {
    // si el vídeo es más corto que la vuelta, se empezó a grabar a mitad: no vale
    if (!ms || length < ms - 1500) return
    void save({ ms, at: Date.now(), offsetMs: Math.max(0, length - ms), blob: new Blob(chunks, { type: 'video/webm' }) }).catch(() => undefined)
  }
  done.rec.stop()
  record()
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('racelife-onboard', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('laps', { keyPath: 'at' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function save(v: LapVideo): Promise<void> {
  const db = await open()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('laps', 'readwrite')
    const laps = tx.objectStore('laps')
    laps.put(v)
    laps.getAllKeys().onsuccess = (e) => {
      const keys = (e.target as IDBRequest<IDBValidKey[]>).result
      for (const k of keys.slice(0, Math.max(0, keys.length - KEEP))) laps.delete(k)
    }
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  }).finally(() => db.close())
}

/** El vídeo de una vuelta guardada: el que dura lo mismo y se grabó cuando se guardó ella. */
export async function findLapVideo(ms: number, at: number): Promise<LapVideo | undefined> {
  if (typeof indexedDB === 'undefined') return undefined
  const db = await open()
  return new Promise<LapVideo | undefined>((resolve, reject) => {
    const req = db.transaction('laps').objectStore('laps').getAll()
    req.onsuccess = () => resolve((req.result as LapVideo[]).find((v) => Math.abs(v.ms - ms) < 5 && Math.abs(v.at - at) < 180_000))
    req.onerror = () => reject(req.error)
  }).finally(() => db.close())
}

/** Borra todos los vídeos guardados. */
export const clearLapVideos = (): Promise<void> =>
  new Promise((resolve) => {
    const req = indexedDB.deleteDatabase('racelife-onboard')
    req.onsuccess = req.onerror = req.onblocked = () => resolve()
  })
