// La voz del ingeniero: neuronal en la app de Windows y, en el móvil, la misma traída del PC; sin ella, la del sistema.
import { pcVoice } from '../sync/pcVoice'
import { spoken } from './spoken'
import { createTurns, type Speaker } from './turns'

declare global {
  interface Window {
    petrolCoach?: {
      listen?(wav: Uint8Array): Promise<{ text?: string; error?: string }>
      say?(text: string, voice: number): Promise<Uint8Array | null>
      cancel?(): void
      screenId?(game: string): Promise<string | null>
    }
  }
}

/** Para qué se usa el sonido en el iPhone: «playback» se oye aunque esté en silencio, pero no deja abrir el micro. */
const audioSession = () => (navigator as { audioSession?: { type: string } }).audioSession
export function audioFor(type: 'playback' | 'play-and-record'): void {
  const session = audioSession()
  if (session) session.type = type
}

/** `id`: 0 a 9, voces neuronales; −1, la clásica. */
export type Voice = { id: number; volume: number }

export function createVoice(voice: () => Voice) {
  let audio: AudioContext | undefined
  let playing: AudioBufferSourceNode | undefined
  let uttering: SpeechSynthesisUtterance | undefined // sin guardarla, Safari la tira a medias y nunca avisa de que acabó
  let turn = 0 // cambia cada vez que se manda callar: lo que se estaba preparando ya no suena

  function stop(): void {
    turn++
    playing?.stop()
    playing = undefined
    window.petrolCoach?.cancel?.()
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel()
  }

  /** El iPhone solo deja sonar lo que empieza dentro de un toque, y la respuesta llega después: el permiso se toma en el toque. */
  function unlock(): void {
    if (window.petrolCoach?.say) return
    if (audioSession()?.type !== 'play-and-record') audioFor('playback') // con el micro abierto se cortaría
    if (typeof AudioContext !== 'undefined') {
      audio ??= new AudioContext()
      void audio.resume().catch(() => undefined)
      const silence = audio.createBufferSource()
      silence.buffer = audio.createBuffer(1, 1, 22_050)
      silence.connect(audio.destination)
      silence.start()
    }
    if (typeof speechSynthesis === 'undefined' || speechSynthesis.speaking) return
    const u = new SpeechSynthesisUtterance(' ')
    u.volume = 0
    speechSynthesis.speak(u)
  }

  function system(text: string, end: () => void): void {
    if (typeof speechSynthesis === 'undefined') return end()
    const u = (uttering = new SpeechSynthesisUtterance(spoken(text)))
    u.lang = 'es-ES'
    const voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith('es'))
    u.voice = voices.find((v) => /^es[-_]ES/i.test(v.lang)) ?? voices[0] ?? null
    u.rate = 1.15
    u.volume = voice().volume
    u.onend = u.onerror = () => {
      if (uttering === u) uttering = undefined
      end()
    }
    speechSynthesis.speak(u)
  }

  function play(text: string, end: () => void): void {
    const say = window.petrolCoach?.say ?? pcVoice()
    if (!say) return system(text, end)
    const mine = ++turn
    const ctx = (audio ??= new AudioContext())
    // frase a frase: la primera suena en cuanto está lista mientras se preparan las demás
    const parts = (spoken(text).match(/[^.!?]+[.!?]*/g) ?? [text]).map((p) => p.trim()).filter(Boolean)
    const ready = parts.map((p) =>
      say(p, voice().id)
        .then((wav) => (wav ? ctx.decodeAudioData(wav.slice().buffer) : null))
        .catch(() => null),
    )
    const next = async (i: number): Promise<void> => {
      const buffer = await ready[i]
      if (mine !== turn) return
      if (!buffer) return i ? end() : system(text, end)
      playing = ctx.createBufferSource()
      playing.buffer = buffer
      const gain = ctx.createGain()
      gain.gain.value = voice().volume
      playing.connect(gain).connect(ctx.destination)
      playing.onended = () => (i + 1 < ready.length ? void next(i + 1) : end())
      playing.start()
    }
    void next(0)
  }

  const turns = createTurns(play, stop)
  return {
    unlock,
    say: (text: string, who: Speaker, done?: () => void, cut?: () => void): void => turns.say(text, who, done, cut),
    /** Mientras hablas por la radio, y hasta que te conteste, nadie habla. */
    mic: (open: boolean): void => turns.mic(open),
    hush: (): void => turns.hush(),
  }
}
