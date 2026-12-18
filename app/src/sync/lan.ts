import { exportBackup, importBackup } from '../backup/backup'

type Lan = {
  info(): Promise<{ url?: string; setupUrl?: string; secure: boolean; code: string }>
  onSync(cb: (m: { id: number; bytes: Uint8Array }) => void): () => void
  reply(id: number, bytes?: Uint8Array): void
}
declare global {
  interface Window {
    petrolLan?: Lan
  }
}

/** App de Windows: cuando el iPhone sincroniza, combina su copia con los datos de aquí y le devuelve la copia del PC. */
export function startLanHost(): (() => void) | undefined {
  const lan = window.petrolLan
  return lan?.onSync(async ({ id, bytes }) => {
    try {
      await importBackup(new Blob([bytes as BlobPart]), 'merge')
      lan.reply(id, new Uint8Array(await (await exportBackup()).arrayBuffer()))
    } catch {
      lan.reply(id)
    }
  })
}

/** iPhone (la app abierta desde el PC): manda su copia al PC, recibe la del PC y la combina aquí. Las dos partes quedan igual. */
export async function syncWithPc(code: string): Promise<{ vehicles: number; activities: number; circuits: number }> {
  const res = await fetch('/sync', { method: 'POST', headers: { 'x-petrol-code': code.trim() }, body: await exportBackup() })
  if (res.status === 401) throw new Error('El código no coincide con el del PC.')
  if (!res.ok) throw new Error('El PC no pudo combinar los datos. Comprueba que la app de Windows está abierta.')
  return importBackup(await res.blob(), 'merge')
}
