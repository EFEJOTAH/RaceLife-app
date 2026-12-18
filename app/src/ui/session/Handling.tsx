import { useMemo } from 'preact/hooks'
import { detectCorners } from '../../analysis/corners'
import { balance, gripBySpeed } from '../../analysis/handling'
import type { LapProfile } from '../../analysis/profile'

/** El comportamiento del coche en la vuelta, para decidir qué tocar en el reglaje. */
export function Handling({ lap }: { lap: LapProfile }) {
  const bal = useMemo(() => balance(lap), [lap])
  const grip = useMemo(() => gripBySpeed(lap), [lap])
  const corners = useMemo(() => detectCorners(lap), [lap])
  const n = lap.speed.length
  const W = 1000, H = 220, mid = H / 2
  const area = (sign: 1 | -1) => bal && `M0 ${mid} ${bal.map((v, i) => `L${(i / (n - 1)) * W} ${mid - (Math.max(0, v * sign) / 100) * (mid - 18) * sign}`).join(' ')} L${W} ${mid} Z`
  const kmh = grip.map((b) => b.kmh)
  const lo = Math.min(...kmh), hi = Math.max(...kmh), top = Math.max(1, ...grip.map((b) => b.g)) * 1.1
  return (
    <details class="panel hd-setup">
      <summary>Setup: subviraje, sobreviraje y agarre</summary>
      <div class="hd-grid">
        <figure>
          <figcaption>Subviraje y sobreviraje a lo largo de la vuelta</figcaption>
          {bal ? (
            <>
              <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Arriba, dónde subvira el coche; abajo, dónde sobrevira">
                {corners.map((c) => <rect key={c.n} x={(c.apex / (n - 1)) * W - 1} y="0" width="2" height={H} fill="rgba(255,255,255,.1)" />)}
                <line x1="0" x2={W} y1={mid} y2={mid} stroke="rgba(255,255,255,.25)" />
                <path d={area(1)!} fill="#4cc9ff" />
                <path d={area(-1)!} fill="#ff453a" />
              </svg>
              <p class="muted"><span class="us">Azul: subvira</span> (le pides más volante del normal). <span class="os">Rojo: sobrevira</span> (gira con menos). Las rayas son los vértices. Se calcula comparando tu volante con la curva que hace el coche: es orientativo.</p>
            </>
          ) : <p class="muted">Esta vuelta no trae datos de volante suficientes para calcularlo.</p>}
        </figure>
        <figure>
          <figcaption>Agarre que usas según la velocidad</figcaption>
          {grip.length > 1 ? (
            <>
              <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Fuerza G máxima usada en cada franja de velocidad">
                <polyline fill="none" stroke="var(--lime, #c6f22e)" stroke-width="3" stroke-linejoin="round" points={grip.map((b) => `${40 + ((b.kmh - lo) / (hi - lo)) * (W - 80)},${H - 30 - (b.g / top) * (H - 55)}`).join(' ')} />
                {grip.map((b) => {
                  const x = 40 + ((b.kmh - lo) / (hi - lo)) * (W - 80), y = H - 30 - (b.g / top) * (H - 55)
                  return <g key={b.kmh}><circle cx={x} cy={y} r="5" fill="var(--lime, #c6f22e)" /><text x={x} y={y - 10} text-anchor="middle" font-size="17" fill="#f4f5f7">{b.g.toFixed(1)}</text><text x={x} y={H - 6} text-anchor="middle" font-size="16" fill="#8e94a0">{Math.round(b.kmh)}</text></g>
                })}
              </svg>
              <p class="muted">En g, por km/h. Si cae mucho a una velocidad, ahí te sobra coche o te falta confianza.</p>
            </>
          ) : <p class="muted">No hay suficientes velocidades distintas en esta vuelta.</p>}
        </figure>
      </div>
    </details>
  )
}
