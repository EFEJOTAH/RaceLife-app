const R = 42
const C = 2 * Math.PI * R

/** Anillo de progreso (como los del panel de Gran Turismo): arco de `pct` % con el valor en el centro. */
export function Ring({ pct, label, sub, tone = 'f1' }: { pct: number; label: string; sub?: string; tone?: 'f1' | 'rally' | 'ok' }) {
  const p = Math.max(0, Math.min(100, pct))
  return (
    <figure class={`ring ${tone}`} role="img" aria-label={`${label}: ${p} %`}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle class="ring-track" cx="50" cy="50" r={R} />
        <circle class="ring-arc" cx="50" cy="50" r={R} stroke-dasharray={`${(C * p) / 100} ${C}`} style={{ ["--arc" as string]: `${(C * p) / 100}` }} transform="rotate(-90 50 50)" />
      </svg>
      <figcaption>
        <strong>{label}</strong>
        {sub && <span>{sub}</span>}
      </figcaption>
    </figure>
  )
}
