// La voz del ingeniero: neuronal en la app de Windows; sin ella, la del sistema.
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

/** `id`: 0 a 9, voces neuronales; −1, la clásica. */
export type Voice = { id: number; volume: number }

export function createVoice(voice: () => Voice) {
  let audio: AudioContext | undefined
  let playing: AudioBufferSourceNode | undefined
  let turn = 0 // cambia cada vez que se manda callar: lo que se estaba preparando ya no suena

  function stop(): void {
    turn++
    playing?.stop()
    playing = undefined
    window.petrolCoach?.cancel?.()
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel()
  }

  function system(text: string, end: () => void): void {
    if (typeof speechSynthesis === 'undefined') return end()
    const u = new SpeechSynthesisUtterance(spoken(text))
    u.lang = 'es-ES'
    u.voice = speechSynthesis.getVoices().find((v) => v.lang.startsWith('es')) ?? null
    u.rate = 1.15
    u.volume = voice().volume
    u.onend = u.onerror = end
    speechSynthesis.speak(u)
  }

  function play(text: string, end: () => void): void {
    const say = window.petrolCoach?.say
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
    say: (text: string, who: Speaker, done?: () => void): void => turns.say(text, who, done),
    /** Mientras hablas por la radio, y hasta que te conteste, nadie habla. */
    mic: (open: boolean): void => turns.mic(open),
    hush: (): void => turns.hush(),
  }
}
