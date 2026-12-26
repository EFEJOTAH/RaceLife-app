// Quién habla cuando quieren hablar varios a la vez. Nadie corta una frase a medias, salvo la radio (le has preguntado tú).
export type Speaker = 'engineer' | 'coach' | 'radio' | 'alert'
const WAIT_MS = 8000 // un tiempo de vuelta cantado más tarde que esto ya no viene a cuento
const STUCK_MS = 30_000 // si el audio nunca avisa de que acabó, no se queda todo mudo

export function createTurns(play: (text: string, end: () => void) => void, stop: () => void, now = () => Date.now()) {
  let current: { text: string; who: Speaker; since: number } | undefined
  let waiting: { text: string; until: number } | undefined
  let micOpen = false

  function start(text: string, who: Speaker, done?: () => void): void {
    if (current) stop()
    const mine = (current = { text, who, since: now() })
    play(text, () => {
      if (current !== mine) return
      current = undefined
      done?.()
      next()
    })
  }
  function next(): void {
    const w = waiting
    if (!w || micOpen || current) return
    waiting = undefined
    if (now() < w.until) start(w.text, 'engineer')
  }
  function later(text: string): void {
    waiting = { text, until: now() + WAIT_MS }
  }

  return {
    /** `done` avisa cuando ha terminado de decirlo; si le cortan, no. */
    say(text: string, who: Speaker, done?: () => void): void {
      const busy = current !== undefined && now() - current.since < STUCK_MS && !(who === 'alert' && current.who !== 'radio')
      if (micOpen || (busy && who !== 'radio')) {
        if (who === 'alert') return // un aviso tarde ya no sirve
        // un consejo de curva atrasado se tira; lo del ingeniero puede esperar
        if (who === 'engineer') later(text)
        return
      }
      if (current?.who === 'engineer' && who === 'radio') later(current.text)
      start(text, who, done)
    },
    /** Mientras hablas por la radio, y hasta que te conteste, nadie habla. */
    mic(open: boolean): void {
      micOpen = open
      if (!open) return next()
      if (!current) return
      if (current.who === 'engineer') later(current.text)
      current = undefined
      stop()
    },
    hush(): void {
      waiting = undefined
      if (!current) return
      current = undefined
      stop()
    },
  }
}
