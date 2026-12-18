import { Peripherals } from './Peripherals'

/** Periféricos: el comprobador de volante y pedales. Es de Virtual (ver `sectionInMode`). */
export function Session() {
  return (
    <section class="ses">
      <header class="bar">
        <h1>Periféricos</h1>
      </header>
      <Peripherals />
    </section>
  )
}
