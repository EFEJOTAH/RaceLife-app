import type { Vehicle } from './types'

type Named = Pick<Vehicle, 'make' | 'model'>

/** «Marca Modelo», que es como se nombra un vehículo en toda la app. */
export const vehicleName = (v: Named | undefined): string => (v ? `${v.make} ${v.model}` : 'Vehículo desconocido')

/** Nombre de un vehículo por su id, para listas largas: no busca en todo el garaje cada vez. */
export function vehicleNamer(vehicles: readonly (Named & { id: string })[]): (id: string) => string {
  const byId = new Map(vehicles.map((v) => [v.id, v]))
  return (id) => vehicleName(byId.get(id))
}
