// Lo que pasa mientras juegas, fuera de la pantalla de Camiones: aviso sonoro, cartel sobre el juego, textos para directos,
// notificaciones y Discord.
import { driven, type Delivery, type Job, type TruckGame, type TruckSample } from './logbook'
import { dist, mass, money, num, speed, speedUnit, toUnit } from './units'
import { getPrefs, subscribeTruck, type Prefs, type TruckLive } from './store'

interface Place { company: string; city: string }
/** Un camionero contratado, como está en la partida guardada. */
export interface HiredDriver {
  id: string; garage: string; city: string; truck: string; plate: string; odometer: number
  job: { cargo: string; from: Place; to: Place; km: number } | null
  trips: number; km: number; profit: number
}
export type HiredDrivers = { savedAt: number; drivers: HiredDriver[] } | { error: string }

declare global {
  interface Window {
    petrolTruck?: {
      overlay(data: { pos: string; lines: string[] } | null): void
      stream(files: Record<string, string>): void
      openStreamFolder(): Promise<boolean>
      autostart(on?: boolean): Promise<boolean>
      drivers(game: TruckGame): Promise<HiredDrivers>
    }
  }
}

// ── Aviso de velocidad ──────────────────────────────────────────────────────

let audio: AudioContext | undefined
export function beep(sound: Prefs['beep']['sound']): void {
  audio ??= new AudioContext()
  const notes = sound === 'doble' ? [[880, 0], [880, 0.2]] : [[sound === 'campana' ? 660 : 880, 0]]
  for (const [freq, at] of notes) {
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    const start = audio.currentTime + at
    const length = sound === 'campana' ? 0.8 : 0.14
    osc.type = sound === 'campana' ? 'sine' : 'square'
    osc.frequency.value = freq
    gain.gain.setValueAtTime(0.18, start)
    gain.gain.exponentialRampToValueAtTime(0.001, start + length)
    osc.connect(gain).connect(audio.destination)
    osc.start(start)
    osc.stop(start + length)
  }
}

// ── Cartel sobre el juego y textos para directos ────────────────────────────

export function overlayLines(sample: TruckSample, job: Job | undefined, p: Prefs): string[] {
  const u = p.units
  const has = (f: Prefs['overlay']['fields'][number]) => p.overlay.fields.includes(f)
  const lines: string[] = []
  if (has('speed')) lines.push(`${speed(sample.kmh, u)}${sample.limit > 0 ? ` · límite ${num(toUnit(sample.limit, u))}` : ''}`)
  const current = sample.job ? job : undefined
  if (current) {
    if (has('route')) lines.push(`${current.info.from || '?'} → ${current.info.to || '?'}`)
    if (has('cargo')) lines.push(`${current.info.cargo} · ${mass(current.info.massKg, u)}`)
    if (has('distance')) lines.push(`${dist(current.km, u)} de ${dist(current.info.plannedKm, u)}`)
    if (has('damage')) lines.push(`Daño: carga ${num(current.cargoDamage * 100, 1)} % · camión ${num(current.truckDamage * 100, 1)} %`)
  } else lines.push('Sin encargo activo')
  return lines
}

/** Un archivo de texto por dato, para ponerlos en OBS. */
export function streamFiles(sample: TruckSample | undefined, job: Job | undefined, p: Prefs): Record<string, string> {
  const u = p.units
  const j = sample?.job ? job : undefined
  const files = {
    speed: sample ? `${num(toUnit(sample.kmh, u))} ${speedUnit(u)}` : '',
    limit: sample && sample.limit > 0 ? num(toUnit(sample.limit, u)) : '',
    game: sample?.game ?? '',
    truck: sample ? `${sample.brand} ${sample.model}`.trim() : '',
    from: j?.info.from ?? '',
    to: j?.info.to ?? '',
    cargo: j?.info.cargo ?? '',
    weight: j ? mass(j.info.massKg, u) : '',
    distance: j ? dist(j.km, u) : '',
    remaining: j ? dist(Math.max(0, j.info.plannedKm - j.km), u) : '',
    income: j ? money(j.info.income, j.game) : '',
    damage: j ? `${num(j.cargoDamage * 100, 1)} %` : '',
  }
  return { ...files, all: j ? `${files.from} → ${files.to} · ${files.cargo} · ${files.distance} · ${files.speed}` : files.speed }
}

// ── Discord ─────────────────────────────────────────────────────────────────

/** Solo enlaces de webhook de Discord: ahí es donde se manda texto fuera de la app. */
export const isWebhook = (url: string) => /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(url.trim())

export async function postDiscord(url: string, content: string): Promise<boolean> {
  if (!isWebhook(url)) return false
  try {
    const res = await fetch(url.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // sin menciones: una nota o un nombre con «@everyone» no debe avisar a nadie
      body: JSON.stringify({ content: content.slice(0, 1900), allowed_mentions: { parse: [] } }),
    })
    return res.ok
  } catch {
    return false
  }
}

export const deliveryMessage = (d: Delivery, p: Prefs) =>
  `🚚 ${d.status === 'entregado' ? 'Entrega' : 'Encargo cancelado'}: ${d.from} → ${d.to} · ${d.cargo} · ${dist(driven(d), p.units)}${d.status === 'entregado' ? ` · ${money(d.income, d.game)}` : ''}`

// ── En marcha ───────────────────────────────────────────────────────────────

const notify = (title: string, body: string) => {
  if (typeof Notification !== 'undefined' && Notification.permission !== 'denied') new Notification(title, { body })
}

let started = false
export function startTruckExtras(): void {
  if (started) return
  started = true
  let beepedAt = 0
  let shownAt = 0
  let delivered: string | undefined
  let overlayOn = false
  let streamed = ''
  let busy = false
  let pending: TruckLive | undefined

  const run = async (s: TruckLive) => {
    const prefs = await getPrefs()
    const now = Date.now()
    const { sample, job, last } = s
    if (last && last.id !== delivered) {
      delivered = last.id
      if (prefs.notify) notify(last.status === 'entregado' ? 'Entrega anotada' : 'Encargo cancelado', `${last.from} → ${last.to} · ${dist(driven(last), prefs.units)}`)
      void postDiscord(prefs.discord[last.game], deliveryMessage(last, prefs))
    }
    if (sample && prefs.beep.on && !sample.paused && sample.kmh > prefs.beep.kmh && now - beepedAt > 3000) {
      beepedAt = now
      beep(prefs.beep.sound)
    }
    if (now - shownAt < 450 && sample) return
    shownAt = now
    const bridge = window.petrolTruck
    if (!bridge) return
    if (sample && prefs.overlay.on) {
      bridge.overlay({ pos: prefs.overlay.pos, lines: overlayLines(sample, job, prefs) })
      overlayOn = true
    } else if (overlayOn) {
      bridge.overlay(null)
      overlayOn = false
    }
    if (prefs.stream) {
      const files = streamFiles(sample, job, prefs)
      const key = JSON.stringify(files)
      if (key !== streamed) bridge.stream(files)
      streamed = key
    }
  }

  // de uno en uno: si llegan muestras mientras se procesa, solo importa la última
  subscribeTruck(async (s) => {
    pending = s
    if (busy) return
    busy = true
    while (pending) {
      const next = pending
      pending = undefined
      await run(next).catch((e) => console.error('camión:', e))
    }
    busy = false
  })
}
