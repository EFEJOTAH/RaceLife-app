import { useEffect, useState } from 'preact/hooks'
import { gameTruck, hasGameArt } from '../../truck/gameArt'
import { truckQueries, usePhoto } from '../../truck/photos'

/** La imagen sacada del juego o, si no está, una foto libre de Commons. `missing`: aún no se han creado las del juego. */
export function useTruckImage(truck: string) {
  const [art, setArt] = useState<boolean>()
  useEffect(() => { void hasGameArt().then(setArt) }, [])
  const render = art ? gameTruck(truck) : undefined
  const photo = usePhoto(art === undefined || render ? [] : truckQueries(truck))
  return { render, photo, missing: art === false }
}
