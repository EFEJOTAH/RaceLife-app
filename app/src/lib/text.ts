/** Minúsculas y sin tildes: «Camión» y «camion» son lo mismo. */
export const plain = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Solo letras y números, para comparar nombres escritos de varias formas: «LMP-2» y «lmp2». */
export const nameKey = (s = ''): string => plain(s).replace(/[^a-z0-9]+/g, '')
