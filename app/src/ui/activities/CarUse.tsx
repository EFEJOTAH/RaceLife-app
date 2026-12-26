// Con qué ruedas: tus coches por lo que los usas. Pulsar uno deja toda la página en ese coche.
import { useState } from 'preact/hooks'
import type { Vehicle } from '../../domain/types'
import { vehicleName } from '../../domain/vehicleName'
import { BrandLogo } from '../garage/BrandLogo'
import { usePhotoUrl } from '../shared/PhotoThumb'

export interface Use { car: Vehicle; value: number; text: string; rest: string }

function Shot({ car }: { car: Vehicle }) {
  const photo = usePhotoUrl(car.photoId)
  return <span class={photo && !photo.cut ? 'shot full' : 'shot'}>{photo ? <img src={photo.url} alt="" /> : <BrandLogo make={car.make} />}</span>
}

export function CarUse({ cars, picked, onPick }: { cars: Use[]; picked?: string; onPick: (id?: string) => void }) {
  const [all, setAll] = useState(false), max = cars[0].value || 1, total = cars.reduce((s, c) => s + c.value, 0) || 1
  return (
    <>
      <ol class="rank cars">
        {cars.slice(0, all ? undefined : 6).map(({ car, value, text, rest }, i) => (
          <li key={car.id} class={i || !car.photoId ? '' : 'first'}>
            <button type="button" aria-pressed={car.id === picked} onClick={() => onPick(car.id === picked ? undefined : car.id)}>
              <Shot car={car} />
              <span>{vehicleName(car)}<small>{rest}</small></span>
              <em>{text}<small>{Math.round((value / total) * 100)} %</small></em>
              <i style={{ '--v': value / max }} />
            </button>
          </li>
        ))}
      </ol>
      {cars.length > 6 && !all && <button type="button" class="more" onClick={() => setAll(true)}>Ver los {cars.length}</button>}
    </>
  )
}
