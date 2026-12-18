const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/**
 * ¿El nombre contiene lo que se ha escrito? No distingue mayúsculas ni tildes, y el orden de las palabras da igual:
 * «rally 2 fabia» encuentra «Skoda Fabia RS Rally2». Con la búsqueda vacía coincide todo.
 */
export function matchesName(name: string, query: string): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean)
  const text = fold(name).replace(/[^a-z0-9]+/g, ' ')
  const compact = text.replace(/ /g, '')
  return words.every((w) => text.includes(w) || compact.includes(w.replace(/[^a-z0-9]+/g, '')))
}
