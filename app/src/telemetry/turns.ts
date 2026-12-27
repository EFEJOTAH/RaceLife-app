// Quién habla cuando quieren hablar varios a la vez. Nadie corta una frase a medias, salvo la radio (le has preguntado tú).
export type Speaker = 'engineer' | 'coach' | 'radio' | 'alert'
const WAIT_MS = 8000 // un tiempo de vuelta cantado más tarde que esto ya no viene a cuento
const STUCK_MS = 30_000 // si el audio nunca avisa de que acabó, no se queda todo mudo

export function createTurns(play: (text: string, end: () => void) => void, stop: () => void, now = () => Date.now()) {
  let current: { text: string; who: Speaker; since: number; cut?: () => void } | undefined
  let waiting: { text: string; until: number } | undefined
  let micOpen = false

  /** Se calla lo que suena, y se avisa a quien lo pidió. */
  function drop(): void {
    const was = current
    current = undefined
    if (was) stop()
    was?.cut?.()
  }
  function start(text: string, who: Speaker, done?: () => void, cut?: () => void): void {
    drop()
    const mine: typeof current = (current = { text, who, since: now(), cut })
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
    /** `done` avisa cuando ha terminado de decirlo; `cut`, si le cortan o no llega a decirlo. */
    say(text: string, who: Speaker, done?: () => void, cut?: () => void): void {
      const busy = current !== undefined && now() - current.since < STUCK_MS && !(who === 'alert' && current.who !== 'radio')
      if (micOpen || (busy && who !== 'radio')) {
        cut?.()
        if (who === 'alert') return // un aviso tarde ya no sirve
        // un consejo de curva atrasado se tira; lo del ingeniero puede esperar
        if (who === 'engineer') later(text)
        return
      }
      if (current?.who === 'engineer' && who === 'radio') later(current.text)
      start(text, who, done, cut)
    },
    /** Mientras hablas por la radio, y hasta que te conteste, nadie habla. */
    mic(open: boolean): void {
      micOpen = open
      if (!open) return next()
      if (!current) return
      if (current.who === 'engineer') later(current.text)
      drop()
    },
    hush(): void {
      waiting = undefined
      drop()
    },
  }
}
