/** El texto como lo diría una persona: la voz lee mal «km/h», «0,23 s» o «29.7». */
export function spoken(text: string): string {
  return text
    .replace(/(\d)\.(\d{3})(?![\d.,]| ?s\b)/g, '$1$2') // «1.030 kilos» son mil treinta, no «uno con treinta»
    // un tiempo de vuelta se dice de corrido: «uno treinta y seis con cinco», no cifra a cifra
    .replace(/\b(\d):([0-5]\d)[.,](\d)\d*\b/g, (_a, m: string, s: string, d: string) => `${m === '1' ? 'un minuto' : `${m} minutos`} ${Number(s)} con ${d}`)
    .replace(/\bS([123])\b/g, 'sector $1')
    .replace(/\bP(\d{1,2})\b/g, 'posición $1')
    .replace(/(\d) ?L\b/g, '$1 litros')
    .replace(/\b0[,.]0?(\d{1,2}) ?s\b/g, (all, _d) => {
      const c = Math.round(Number(all.replace(/ ?s$/, '').replace(',', '.')) * 100)
      return c === 1 ? 'una centésima' : `${c} centésimas`
    })
    .replace(/(\d+)[,.](\d+) ?s\b/g, '$1 con $2 segundos')
    .replace(/\bkm\/h\b/g, 'kilómetros por hora')
    .replace(/\b(ABS|TC|ERS|DRS|FFB|ECU|LMP|GT|GTE|DTM|WRC|TCR|BTCC|MGU|LMH|RX|KZ)\b/g, (s) => LETTERS[s])
    .replace(/\b(LMGT|LMP|GT)(\d)\b/g, (_a, s: string, n: string) => `${s === 'LMGT' ? 'ele eme ge te' : LETTERS[s]} ${n}`)
    .replace(/(\d) ?m\b/g, '$1 metros')
    .replace(/ ?°C?/g, ' grados')
    .replace(/\bpsi\b/gi, 'libras')
    .replace(/(\d) ?%/g, '$1 por ciento')
    .replace(/(\d+)[,.](\d+)/g, '$1 con $2')
}

// las siglas se leen letra a letra: «ABS» no es una palabra
const LETTERS: Record<string, string> = { ABS: 'a be ese', TC: 'te ce', ERS: 'e erre ese', DRS: 'de erre ese', FFB: 'efe efe be', ECU: 'e ce u', LMP: 'ele eme pe', GT: 'ge te', GTE: 'ge te e', DTM: 'de te eme', WRC: 'uve doble erre ce', TCR: 'te ce erre', BTCC: 'be te ce ce', MGU: 'eme ge u', LMH: 'ele eme hache', RX: 'erre equis', KZ: 'ka zeta' }
