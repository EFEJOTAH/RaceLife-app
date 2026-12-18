// Lo que pasa mientras juegas, fuera de la pantalla de Camiones: aviso sonoro, cartel sobre el juego, textos para directos,
// notificaciones, Discord y recordatorio de convoyes.
import { driven, type Delivery, type Job, type TruckSample } from './logbook'
import { dist, mass, money, num, speed, speedUnit, toUnit } from './units'
import { getPrefs, getSettings, subscribeTruck, type Convoy, type Order, type Prefs, type TruckLive } from './store'

declare global {
  interface Window {
    petrolTruck?: {
      overlay(data: { pos: string; lines: string[] } | null): void
      stream(files: Record<string, string>): void
      openStreamFolder(): Promise<boolean>
      autostart(on?: boolean): Promise<boolean>
      launch(app: 'truckersmp' | 'haulmp'): Promise<boolean>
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

export function overlayLines(sample: TruckSample, job: Job | undefined, order: Order | undefined, p: Prefs): string[] {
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
  if (has('order') && order) lines.push(`Encargo: ${order.from || 'donde sea'} → ${order.to}${order.cargo ? ` · ${order.cargo}` : ''}`)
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
export const convoyMessage = (c: Convoy) =>
  `🚛 Convoy «${c.name}» · ${new Date(c.at).toLocaleString('es-ES')} · ${c.game} · ${c.server}${c.from || c.to ? ` · ${c.from || '?'} → ${c.to || '?'}` : ''}${c.about ? `\n${c.about}` : ''}`
export const orderMessage = (o: Order) =>
  `📦 Encargo disponible: ${o.from || 'donde sea'} → ${o.to}${o.cargo ? ` · ${o.cargo}` : ''}${o.expires ? ` · hasta el ${o.expires}` : ''}${o.note ? `\n${o.note}` : ''}`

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
      const order = (await getSettings()).orders.find((o) => o.active)
      bridge.overlay({ pos: prefs.overlay.pos, lines: overlayLines(sample, job, order, prefs) })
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

  // aviso una hora antes de cada convoy, con la app abierta
  const warned = new Set<string>()
  const remind = async () => {
    for (const c of (await getSettings()).convoys ?? []) {
      const left = new Date(c.at).getTime() - Date.now()
      if (left > 0 && left <= 3_600_000 && !warned.has(c.id)) {
        warned.add(c.id)
        notify('Convoy en menos de una hora', `${c.name} · ${c.at.slice(11)} · ${c.server}`)
      }
    }
  }
  void remind()
  setInterval(() => void remind(), 60_000)
}
