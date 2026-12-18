/** El texto como lo diría una persona: la voz lee mal «km/h», «0,23 s» o «29.7». */
export function spoken(text: string): string {
  return text
    .replace(/\b0[,.]0?(\d{1,2}) ?s\b/g, (all, _d) => {
      const c = Math.round(Number(all.replace(/ ?s$/, '').replace(',', '.')) * 100)
      return c === 1 ? 'una centésima' : `${c} centésimas`
    })
    .replace(/(\d+)[,.](\d+) ?s\b/g, '$1 con $2 segundos')
    .replace(/\bkm\/h\b/g, 'kilómetros por hora')
    .replace(/\b(ABS|TC|ERS|DRS|FFB|ECU|LMP|GT|GTE|DTM|WRC)\b/g, (s) => LETTERS[s])
    .replace(/(\d) ?m\b/g, '$1 metros')
    .replace(/ ?°C?/g, ' grados')
    .replace(/\bpsi\b/gi, 'libras')
    .replace(/(\d) ?%/g, '$1 por ciento')
    .replace(/(\d+)[,.](\d+)/g, '$1 con $2')
}

// las siglas se leen letra a letra: «ABS» no es una palabra
const LETTERS: Record<string, string> = { ABS: 'a be ese', TC: 'te ce', ERS: 'e erre ese', DRS: 'de erre ese', FFB: 'efe efe be', ECU: 'e ce u', LMP: 'ele eme pe', GT: 'ge te', GTE: 'ge te e', DTM: 'de te eme', WRC: 'uve doble erre ce' }
