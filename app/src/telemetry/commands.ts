// Órdenes que se entienden por la radio sin preguntarle nada a la IA.
export type Command = { kind: 'only'; n: number } | { kind: 'note'; n: number; text: string } | { kind: 'guided' } | { kind: 'all' }

const WORDS = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciseis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte']
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const number = (s: string) => (/^\d+$/.test(s) ? Number(s) : s === 'una' ? 1 : WORDS.indexOf(s))

export function parseCommand(heard: string): Command | undefined {
  const said = heard.trim().replace(/[.!¡¿?]+$/, '')
  const t = plain(said)
  const note = /curva (\w+),? mi referencia es /.exec(t)
  if (note) {
    const n = number(note[1])
    // el texto se corta del original para conservar tildes
    const text = said.normalize('NFC').slice(note.index + note[0].length).trim().slice(0, 80)
    if (n > 0 && text) return { kind: 'note', n, text }
  }
  const only = /(?:entrename|entrena|solo) (?:en )?la curva (\w+)/.exec(t)
  if (only && number(only[1]) > 0) return { kind: 'only', n: number(only[1]) }
  if (/^(?:ponme |dame |activa )?(?:la |una )?vuelta guiada$/.test(t)) return { kind: 'guided' }
  if (/^(?:vuelve a )?todas las curvas$/.test(t)) return { kind: 'all' }
  return undefined
}
