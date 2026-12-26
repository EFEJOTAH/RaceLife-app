// Estadísticas › Piloto: tu nivel y tu licencia, las especialidades (cada una con su propio nivel) y de dónde sale la experiencia.
import { career, LICENCES, skills } from '../../domain/career'
import type { Result } from '../../domain/results'
import type { Activity, Circuit } from '../../domain/types'
import { LevelSeal } from '../home/Lettering'

const num = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: n < 100 ? 1 : 0, useGrouping: true })
/** Lo que falta se redondea hacia arriba: «faltan 0» no diría nada. */
const missing = (n: number, whole: boolean) => num(whole ? Math.ceil(n) : Math.max(0.1, Math.ceil(n * 10) / 10))

const ICON: Record<string, string> = {
  circuito: 'M6 18c-3 0-3-5 0-5h7c3 0 3-7-1-7H9M14 6h2c5 0 5 12 0 12h-5', rally: 'M3 20l6-9 4 5 3-4 5 8zM16 5v5M16 5h4l-1 1.5 1 1.5h-4',
  resistencia: 'M7 3h10M7 21h10M8 3c0 5 8 6 8 9s-8 4-8 9M16 3c0 5-8 6-8 9s8 4 8 9', regularidad: 'M4 9h16M4 15h16M8 6v3M14 6v3M11 12v3M17 12v3',
  ritmo: 'M12 6a8 8 0 1 0 8 8M12 14l5-6M9.5 2.5h5', carreras: 'M5 21V4M5 4h14v9H5M9.7 4v9M14.3 4v9M5 8.5h14',
  explorador: 'M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5', garaje: 'M4 16v-4l2-5h12l2 5v4zM4 12h16M7 16v2M17 16v2',
}

export function Pilot({ activities, circuits, results }: { activities: Activity[]; circuits: Circuit[]; results: Result[] }) {
  const c = career(activities, results), { licence } = c
  const list = skills(activities, circuits, results).sort((a, b) => b.level - a.level || b.progress - a.progress)
  const most = Math.max(1, ...c.parts.map((p) => p.xp))
  return (
    <>
      <section class="panel lv-top" aria-label="Tu nivel">
        <LevelSeal level={c.level} />
        <div class="lv-now">
          <h2>Licencia de {licence.name.replace(/^Piloto de /, 'piloto de ').replace(/^(?!piloto de )./, (l) => l.toLowerCase())}</h2>
          <p>{num(c.xp)} XP. Te faltan <b>{num(c.toNext)}</b> para el nivel {c.level + 1}.</p>
          <i class="lv-bar"><u style={{ transform: `scaleX(${c.progress})` }} /></i>
        </div>
        <ol class="lv-ladder" aria-label="Licencias" ref={(el) => { const on = el?.querySelector<HTMLElement>('.on'); if (el && on) el.scrollLeft = on.offsetLeft - el.clientWidth / 2 + on.offsetWidth / 2 }}>
          {LICENCES.map(([from, name], i) => (
            <li key={name} class={i < licence.index ? 'done' : i === licence.index ? 'on' : ''} aria-current={i === licence.index ? 'step' : undefined}>
              <b>{name}</b>
              <small>{i === licence.index + 1 ? `A ${missing(licence.left, true)} km` : `${num(from)} km`}</small>
            </li>
          ))}
        </ol>
      </section>

      <section aria-label="Especialidades">
        <h2 class="lv-title">Tus especialidades</h2>
        <ul class="lv-skills">
          {list.map((s) => {
            const whole = s.unit[0] !== 'km' && s.unit[0] !== 'h', left = missing(s.left, whole)
            return (
              <li key={s.key} class={s.medal?.toLowerCase() ?? 'off'}>
                <span class="lv-medal" aria-hidden="true"><b>{s.level || '–'}</b></span>
                <div>
                  <h3><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={ICON[s.key]} /></svg>{s.label}{s.medal && <em>{s.medal}</em>}</h3>
                  <p>{s.how}</p>
                  <i class="lv-bar"><u style={{ transform: `scaleX(${s.progress})` }} /></i>
                  <small>{s.level ? <><b>{num(s.value)} {s.unit[s.value === 1 ? 0 : 1]}</b><span>{`${left} más para el nivel ${s.level + 1}`}</span></> : <span>Sin estrenar</span>}</small>
                </div>
              </li>
            )
          })}
        </ul>
      </section>

      {c.parts.length > 0 && (
        <section class="panel" aria-label="De dónde sale tu experiencia">
          <h2>De dónde sale tu experiencia</h2>
          <ul class="lv-xp">
            {[...c.parts].sort((a, b) => b.xp - a.xp).map((p) => (
              <li key={p.label}>
                <span>{p.label}<small>{num(p.count)} a {num(p.each)} XP</small></span>
                <i class="lv-bar"><u style={{ transform: `scaleX(${p.xp / most})` }} /></i>
                <b>{num(p.xp)}</b>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
