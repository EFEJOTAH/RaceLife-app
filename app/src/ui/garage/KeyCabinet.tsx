import { useEffect, useMemo, useRef } from 'preact/hooks'
import { getPhoto } from '../../db/repo'
import type { Vehicle } from '../../domain/types'
import { vehicleName } from '../../domain/vehicleName'
import { logoFile } from './BrandLogo'
import type { Cabinet } from './cabinet3d'
import { familyOf, hash, shelves, slug, tagColors, wheelOf } from './keyFamily'
import type { KeySpec } from './keyMeshes'

/** Ganchos por balda: 3 en el móvil, 5 en el PC y 10 en las baldas a todo el ancho. De los libres, el CSS enseña los que completan la fila en cada caso. */
const PER_SHELF = 5
const PER_WIDE = 10
const missing = (cars: number, per: number) => (per - (cars % per)) % per
const LEATHERS = 6

/** Con qué se monta el llavero de ese coche. `own` es la URL de la foto que le ha puesto el usuario. */
const specOf = (car: Vehicle, color?: string, own?: string): KeySpec => {
  const logo = logoFile(car.make)
  return {
    family: familyOf(car),
    own,
    leather: hash(slug(car.make)) % LEATHERS,
    logo: logo && `${import.meta.env.BASE_URL}logos/${logo}`,
    initials: car.make.toLocaleUpperCase('es').slice(0, 2),
    wheel: wheelOf(car),
    color,
    label: /#\d+/.exec(car.model)?.[0] ?? car.model,
    side: hash(car.id) % 2 ? -1 : 1,
  }
}

/** Pone el armario en 3D detrás de los botones. Sin WebGL se queda la madera de fondo con los nombres, que siguen abriendo cada ficha. */
function useCabinet(vehicles: Vehicle[], colors: Map<string, string>, picked?: string) {
  const ref = useRef<HTMLDivElement>(null)
  const cabinet = useRef<Cabinet | undefined>(undefined)
  const now = useRef(picked)
  now.current = picked
  useEffect(() => {
    const urls: string[] = []
    let gone = false
    const start = async () => {
      const specs = await Promise.all(vehicles.map(async (car): Promise<[string, KeySpec]> => {
        const photo = car.keyPhotoId ? await getPhoto(car.keyPhotoId) : undefined
        const own = photo && URL.createObjectURL(new Blob([photo.bytes], { type: photo.mime }))
        if (own) urls.push(own)
        return [car.id, specOf(car, colors.get(car.id), own)]
      }))
      const { mountCabinet } = await import('./cabinet3d')
      // montar la madera ocupa unos fotogramas: que no sean los de la transición de pantalla
      await document.activeViewTransition?.finished.catch(() => undefined)
      if (gone || !ref.current) return
      const made = await mountCabinet(ref.current, new Map(specs), now.current)
      if (gone) return made.dispose()
      cabinet.current = made
      made.pick(now.current)
    }
    start().catch((e) => console.warn('Armario sin 3D:', e))
    return () => {
      gone = true
      cabinet.current?.dispose()
      cabinet.current = undefined
      urls.forEach((u) => URL.revokeObjectURL(u))
    }
    // solo se vuelve a montar si cambia lo que cuelga
  }, [vehicles.map((v) => `${v.id} ${familyOf(v)} ${v.make} ${v.keyPhotoId ?? ''} ${colors.get(v.id) ?? ''} ${v.category ?? ''} ${v.subcategory ?? ''} ${v.model}`).join()])
  useEffect(() => cabinet.current?.pick(picked), [picked])
  return ref
}

/** El armario de llaves del garaje: cada coche cuelga de su gancho; al coger una llave se abre su ficha. */
export function KeyCabinet({ vehicles, all = vehicles, picked, onPick }: { vehicles: Vehicle[]; all?: Vehicle[]; picked?: string; onPick: (v: Vehicle) => void }) {
  const colors = useMemo(() => tagColors(all), [all])
  const ref = useCabinet(vehicles, colors, picked)
  const rows = shelves(vehicles)
  // en pantallas grandes las baldas cortas van de dos en dos; si sobra una, ocupa la fila entera
  const short = rows.filter(([, cars]) => cars.length <= PER_SHELF)
  const alone = short.length % 2 ? short.at(-1) : undefined
  return (
    <div class="cabinet" ref={ref}>
      {rows.map((row) => { const [name, cars] = row; return (
        <section class={cars.length > PER_SHELF || row === alone ? 'shelf full' : 'shelf'} key={name} aria-label={name}>
          <h2 class="shelf-plaque"><span>{name}</span></h2>
          <ul>
            {cars.map((car) => (
              <li key={car.id}>
                <button data-id={car.id} class="hook" onClick={() => onPick(car)} aria-label={`Abrir ${vehicleName(car)}`}>
                  <span class="hang" />
                  <span class="hook-tag">
                    <span class="hook-make">{car.make}</span>
                    <span class="hook-model">{car.model}</span>
                  </span>
                </button>
              </li>
            ))}
            {/* ganchos libres: sitio para los próximos coches */}
            {Array.from({ length: missing(cars.length, PER_WIDE) }, (_, n) => (
              <li class={`hook-free${n < missing(cars.length, 3) ? ' in-3' : ''}${n < missing(cars.length, PER_SHELF) ? ' in-5' : ''}`} key={n} aria-hidden="true" />
            ))}
          </ul>
        </section>
      ) })}
    </div>
  )
}
