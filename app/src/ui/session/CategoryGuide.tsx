import { categoryOfCar, type Aspect } from '../../ai/categories'
import { carOf } from '../../ai/garage'
import { SRC, type Source } from '../../ai/sources'
import { Hear } from './Hear'

const PARTS: [Aspect, string][] = [['drive', 'Cómo se conduce'], ['data', 'Qué mirar en tus datos'], ['train', 'Qué entrenar'], ['car', 'El coche'], ['rules', 'Las reglas']]

/** Lo que hay que saber de tu coche y de su categoría. */
export function CategoryGuide({ car }: { /** nombre y clase */ car: string }) {
  const c = categoryOfCar(car)
  const own = carOf(car)
  if (!c && !own) return null
  const parts: [string, string][] = [
    ...(own ? [['Tu coche', own.spec], ['Cómo se lleva', own.drive]] as [string, string][] : []),
    ...(c ? PARTS.map(([k, title]): [string, string] => [own && k === 'drive' ? `Cómo se conduce un ${c.name}` : own && k === 'car' ? 'La categoría' : title, c.text[k]]) : []),
  ]
  const from: Source[] = [...(own ? [own.src] : []), ...(c ? [SRC[c.src]] : []), ...(c?.rulesSrc ? [SRC[c.rulesSrc]] : [])]
  return (
    <details class="tw-cat">
      <summary>{own ? `Tu coche: ${own.name}` : `Tu categoría: ${c!.name}`}</summary>
      <Hear label={`guía de ${own?.name ?? c!.name}`} text={parts.map(([title, text]) => `${title}. ${text}`)} />
      <dl>{parts.map(([title, text]) => <div key={title}><dt>{title}</dt><dd>{text}</dd></div>)}</dl>
      <p class="muted">Datos del coche y reglas: {from.map((s, i) => <>{i > 0 && (i === from.length - 1 ? ' y ' : ', ')}<a key={s.url} href={s.url} target="_blank" rel="noopener">{s.name}</a></>)}.</p>
    </details>
  )
}
