import { ACR_STAGE_IMAGES } from './stageImages'

const FOLD = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
// palabras que no identifican a un tramo concreto
const GENERIC = new Set(['circuito', 'circuit', 'tramo', 'stage', 'rally', 'rallye', 'etapa', 'gran', 'premio', 'pista', 'track', 'full', 'forward', 'reverse', 'small', 'alsacia'])
// el juego nombra la región en tu idioma y sus archivos en inglés
const ENGLISH: Record<string, string> = { gales: 'wales' }

export interface GameImage {
  /** Archivo dentro de public/stages/acr. */
  file: string
  title: string
}

/**
 * Imágenes oficiales de un circuito o tramo de Assetto Corsa Rally, sacadas de los archivos del propio juego (ver scripts/extract-game-stages.py).
 * Se empareja por nombre: vale una palabra que identifique el tramo (la localidad o el tramo, «obersteigen», «livigno»), no «circuito» ni «rally».
 * Solo para circuitos de ese juego (o sin juego indicado). Las que mejor encajan primero.
 */
export function gameStageImages(c: { name: string; sim?: string }): GameImage[] {
  if (c.sim && (!/rally/i.test(c.sim) || /richard burns/i.test(c.sim))) return [] // son de Assetto Corsa Rally: no valen para otros juegos
  const words = [...new Set(FOLD(c.name).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !GENERIC.has(w)).map((w) => ENGLISH[w] ?? w))]
  if (words.length === 0) return []
  return ACR_STAGE_IMAGES.map((img, i) => {
    const haystack = FOLD(`${img.location} ${img.name}`).replace(/[^a-z0-9]/g, '')
    const matched = words.filter((w) => haystack.includes(w))
    // vale si coinciden todas las palabras, dos de ellas («wales» y «afon») o al menos una larga (siete letras o más: «obersteigen», «livigno»)
    const ok = matched.length > 0 && (matched.length === words.length || matched.length >= 2 || matched.some((w) => w.length >= 7))
    return { img, i, score: ok ? matched.length * 100 - img.name.length : 0 }
  })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((x) => ({ file: x.img.file, title: `${x.img.location} · ${x.img.name.replace(/_/g, ' ')}` }))
}
