export type GameId = 'ac' | 'ace' | 'acr' | 'beamng' | 'ets2' | 'rbr'

/** Qué admite el juego: mods completos, solo coches, o solo pinturas. */
export type ModSupport = 'full' | 'cars-only' | 'liveries-only'

export interface Game {
  id: GameId
  name: string
  support: ModSupport
  supportNote: string
  /** Cómo se instala, en 3 a 6 frases. */
  steps: string[]
  notices: string[]
}
