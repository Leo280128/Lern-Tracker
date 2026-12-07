import { formatMinutes, formatPercent } from '../lib/format'
import { seriesColor } from '../lib/palette'
import type { SubjectStat } from '../lib/stats'

interface Props {
  stats: SubjectStat[]
  /** Soll-Marke je Fach einblenden. */
  showGoal?: boolean
  onSelect?: (subjectId: string) => void
}

/**
 * Rangliste der Fächer. Sie ist zugleich die Tabellenansicht zum
 * Verteilungs-Balken: jeder Wert steht als Zahl da, nicht nur als Farbe.
 */
export function SubjectRanking({ stats, showGoal = true, onSelect }: Props) {
  const max = Math.max(1, ...stats.map((s) => Math.max(s.minutes, showGoal ? s.goalMinutes : 0)))

  if (stats.length === 0) {
    return <p className="empty">Keine Fächer angelegt.</p>
  }

  return (
    <table className="table">
      <thead>
        <tr>
          <th scope="col">Fach</th>
          <th scope="col">Verlauf</th>
          <th scope="col">Zeit</th>
        </tr>
      </thead>
      <tbody>
        {stats.map((stat) => {
          const color = seriesColor(stat.subject.color_slot)
          const reached = stat.goalMinutes > 0 && stat.minutes >= stat.goalMinutes
          return (
            <tr key={stat.subject.id}>
              <th scope="row" style={{ fontWeight: 600, textTransform: 'none', letterSpacing: 0, fontSize: '0.88rem', color: 'var(--ink)', borderBottom: 0, padding: '9px 8px 9px 0' }}>
                <span className="row" style={{ gap: 7 }}>
                  <span className="swatch" aria-hidden="true" style={{ background: color }} />
                  {onSelect ? (
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      style={{ padding: 0, minHeight: 0, fontWeight: 600 }}
                      onClick={() => onSelect(stat.subject.id)}
                    >
                      {stat.subject.name}
                    </button>
                  ) : (
                    stat.subject.name
                  )}
                </span>
                {stat.minutes === 0 && stat.daysSince != null && stat.daysSince > 6 ? (
                  <span className="stat__hint" style={{ display: 'block' }}>
                    seit {stat.daysSince} Tagen nicht gelernt
                  </span>
                ) : null}
              </th>
              <td style={{ width: '45%' }}>
                <div className="meter">
                  <div
                    className="meter__fill"
                    style={{ width: `${(stat.minutes / max) * 100}%`, background: color }}
                  />
                  {showGoal && stat.goalMinutes > 0 ? (
                    <div
                      className="meter__goal"
                      title={`Soll ${formatMinutes(stat.goalMinutes)}`}
                      style={{ left: `calc(${Math.min(100, (stat.goalMinutes / max) * 100)}% - 1px)` }}
                    />
                  ) : null}
                </div>
                {showGoal && stat.goalMinutes > 0 ? (
                  <span className="stat__hint">
                    Soll {formatMinutes(stat.goalMinutes)} · {reached ? 'erreicht' : `noch ${formatMinutes(stat.goalMinutes - stat.minutes)}`}
                  </span>
                ) : (
                  <span className="stat__hint">{formatPercent(stat.share)} der Gesamtzeit</span>
                )}
              </td>
              <td className="num" style={{ fontWeight: 650, whiteSpace: 'nowrap' }}>
                {formatMinutes(stat.minutes, '–')}
                <span className="stat__hint" style={{ display: 'block', fontWeight: 400 }}>
                  {stat.sessions > 0
                    ? `${stat.sessions} ${stat.sessions === 1 ? 'Eintrag' : 'Einträge'}`
                    : ''}
                  {stat.focusAverage != null ? ` · Fokus ⌀ ${stat.focusAverage.toFixed(1)}` : ''}
                </span>
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
