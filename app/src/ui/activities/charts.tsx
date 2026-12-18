import { BarController, BarElement, CategoryScale, Chart, LinearScale, Tooltip } from 'chart.js'
import { useEffect, useRef } from 'preact/hooks'
import { fmtLapTime } from '../../domain/lapTime'

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip)

export type Metric = 'km' | 'hours' | 'count'
export const METRIC_LABEL: Record<Metric, string> = { km: 'Kilómetros', hours: 'Horas', count: 'Actividades' }

interface Point { key: string; km: number; hours: number; count: number }

export function LineBars({ data, metric }: { data: Point[]; metric: Metric }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const muted = '#8e94a0'
    const chart = new Chart(canvas.current!, {
      type: 'bar',
      data: {
        labels: data.map((d) => d.key),
        datasets: [{ label: METRIC_LABEL[metric], data: data.map((d) => d[metric]), backgroundColor: getComputedStyle(canvas.current!).getPropertyValue('--f1').trim() || '#e10600', borderRadius: 4, maxBarThickness: 56 }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: matchMedia('(prefers-reduced-motion: reduce)').matches ? false : undefined,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: muted }, grid: { display: false } },
          y: { beginAtZero: true, ticks: { color: muted }, grid: { color: 'rgba(255,255,255,0.08)' } },
        },
      },
    })
    return () => chart.destroy()
  }, [data, metric])
  return (
    <div class="chart">
      <canvas ref={canvas} role="img" aria-label={`Gráfica de ${METRIC_LABEL[metric].toLowerCase()} por periodo`} />
    </div>
  )
}

/** Barras de tiempos de vuelta en milisegundos; el eje y el aviso al pasar el dedo muestran m:ss.mmm. */
export function TimeBars({ data }: { data: Array<{ label: string; ms: number }> }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const muted = '#8e94a0'
    const chart = new Chart(canvas.current!, {
      type: 'bar',
      data: {
        labels: data.map((d) => d.label),
        datasets: [{ label: 'Mejor vuelta', data: data.map((d) => d.ms), backgroundColor: getComputedStyle(canvas.current!).getPropertyValue('--f1').trim() || '#e10600', borderRadius: 4, maxBarThickness: 56 }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: matchMedia('(prefers-reduced-motion: reduce)').matches ? false : undefined,
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (ctx) => fmtLapTime(ctx.parsed.y ?? 0) } },
        },
        scales: {
          x: { ticks: { color: muted }, grid: { display: false } },
          // sin empezar en 0: lo que interesa es ver cuánto cambia el tiempo entre actividades
          y: {
            beginAtZero: false,
            ticks: { color: muted, callback: (v) => fmtLapTime(Number(v)) },
            grid: { color: 'rgba(255,255,255,0.08)' },
          },
        },
      },
    })
    return () => chart.destroy()
  }, [data])
  return (
    <div class="chart">
      <canvas ref={canvas} role="img" aria-label="Gráfica de la mejor vuelta de cada actividad" />
    </div>
  )
}
