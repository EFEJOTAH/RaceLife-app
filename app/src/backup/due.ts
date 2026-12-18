const DAY = 86_400_000
const MAX_AGE_DAYS = 30

/** ¿Toca avisar de que hay que hacer una copia? Solo si hay datos y no hay copia o es de hace más de 30 días. */
export function backupDue(lastBackupAt: number | undefined, hasData: boolean, now = Date.now()): boolean {
  if (!hasData) return false
  return lastBackupAt === undefined || now - lastBackupAt > MAX_AGE_DAYS * DAY
}
