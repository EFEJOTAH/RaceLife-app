export type GameId = 'ac' | 'ace' | 'acr' | 'ams2' | 'beamng' | 'ets2' | 'iracing' | 'lmu' | 'rbr' | 'rf2'

export interface Game {
  id: GameId
  name: string
  supportNote: string
  /** Cómo se instala, en 3 a 6 frases. */
  steps: string[]
  notices: string[]
}
