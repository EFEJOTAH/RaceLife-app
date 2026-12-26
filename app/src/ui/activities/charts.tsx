import { BarController, BarElement, CategoryScale, Chart, LinearScale, Tooltip } from 'chart.js'
import { useEffect, useRef } from 'preact/hooks'
import { fmtLapTime } from '../../domain/lapTime'

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip)

interface Bar { label: string; value: number }
interface Look {
  /** nombre de la serie, en el aviso al pasar el ratón */
  name: string
  /** lo que oye un lector de pantalla */
  alt: string
  format: (value: number) => string
  /** sin empezar en 0: cuando lo que interesa es ver cuánto cambia, no cuánto es */
  zoomed?: boolean
}

/** Gráfica de barras con el color principal de la app. */
function Bars({ bars, name, alt, format, zoomed }: { bars: Bar[] } & Look) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const css = getComputedStyle(canvas.current!)
    const ticks = { color: css.getPropertyValue('--muted').trim() || '#8e94a0' }
    const chart = new Chart(canvas.current!, {
      type: 'bar',
      data: {
        labels: bars.map((b) => b.label),
        datasets: [{ label: name, data: bars.map((b) => b.value), backgroundColor: css.getPropertyValue('--lime').trim() || '#c6f22e', borderRadius: 4, maxBarThickness: 56 }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: matchMedia('(prefers-reduced-motion: reduce)').matches ? false : { duration: 420 },
        plugins: { legend: { display: false }, tooltip: { displayColors: false, callbacks: { label: (ctx) => format(ctx.parsed.y ?? 0) } } },
        scales: {
          x: { ticks, grid: { display: false } },
          y: { beginAtZero: !zoomed, ticks: { ...ticks, callback: (v) => format(Number(v)) }, grid: { color: 'rgba(255,255,255,0.08)' } },
        },
      },
    })
    return () => chart.destroy()
  }, [bars, name, zoomed])
  return <div class="chart"><canvas ref={canvas} role="img" aria-label={alt} /></div>
}

/** Mejor vuelta de cada actividad: el eje y el aviso, en minutos y segundos. */
export function TimeBars({ data }: { data: { label: string; ms: number }[] }) {
  return <Bars bars={data.map((d) => ({ label: d.label, value: d.ms }))} name="Mejor vuelta" alt="Gráfica de la mejor vuelta de cada actividad" format={fmtLapTime} zoomed />
}
