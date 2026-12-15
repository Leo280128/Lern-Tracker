import { useMemo, useState } from 'react'
import { useStore, type SessionInput } from '../data/store'
import { Icon } from '../components/Icon'
import { SessionList } from '../components/SessionList'
import { SessionSheet } from '../components/SessionSheet'
import {
  addDays,
  endOfWeek,
  formatDateLong,
  formatDateShort,
  formatRelativeDay,
  isoWeek,
  rangeKeys,
  weekdayShort,
  startOfWeek,
  todayKey,
} from '../lib/date'
import { formatMinutes } from '../lib/format'
import { seriesColor } from '../lib/palette'
import { goalForDate, sumMinutes } from '../lib/stats'
import type { ISODate, Session } from '../data/types'

/**
 * Welcher Tag beim Wochenwechsel sinnvoll offen ist: heute, sonst der
 * letzte Tag der Woche, auf dem etwas liegt, sonst der Wochenanfang.
 */
function pickDay(weekStart: ISODate, sessions: Session[], today: ISODate): ISODate {
  const weekEnd = endOfWeek(weekStart)
  if (today >= weekStart && today <= weekEnd) return today
  const used = sessions
    .filter((s) => s.date >= weekStart && s.date <= weekEnd)
    .map((s) => s.date)
    .sort()
  return used[used.length - 1] ?? weekStart
}

export function Log() {
  const store = useStore()
  const today = todayKey()
  const [weekStart, setWeekStart] = useState(() => startOfWeek(today))
  const [selected, setSelected] = useState(today)
  const [sheet, setSheet] = useState<{ session?: Session; initial?: Partial<SessionInput> } | null>(null)

  const goToWeek = (start: ISODate) => {
    setWeekStart(start)
    setSelected(pickDay(start, store.sessions, today))
  }

  const week = useMemo(() => {
    const weekEnd = endOfWeek(weekStart)
    const days = rangeKeys(weekStart, weekEnd)
    const sessions = store.sessions.filter((s) => s.date >= weekStart && s.date <= weekEnd)

    const perDay = new Map<string, number>()
    for (const session of sessions) {
      perDay.set(session.date, (perDay.get(session.date) ?? 0) + session.minutes)
    }

    return {
      days: days.map((date) => ({ date, total: perDay.get(date) ?? 0 })),
      weekEnd,
      sessions,
      total: sumMinutes(sessions),
    }
  }, [store.sessions, weekStart])

  const daySessions = useMemo(
    () => week.sessions.filter((s) => s.date === selected).sort((a, b) => b.minutes - a.minutes),
    [week.sessions, selected],
  )

  const dayMinutes = sumMinutes(daySessions)
  const dayGoal = goalForDate(store.settings.daily_goals, selected)
  const ahead = selected > today
  const { week: weekNumber } = isoWeek(weekStart)
  const atCurrentWeek = weekStart === startOfWeek(today)

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Eintragen</h1>
        </div>
        {/* Kein zweiter „+ Eintrag“: derselbe Knopf steht schon in der
            Suchzeile darüber, und zwei übereinander sind einer zu viel. */}
      </div>

      <div className="card">
        <div className="card__head">
          <div className="row" style={{ gap: 6 }}>
            <button
              type="button"
              className="btn btn--sm btn--icon"
              onClick={() => goToWeek(addDays(weekStart, -7))}
              aria-label="Woche zurück"
            >
              <Icon name="arrowLeft" size={17} />
            </button>
            <button
              type="button"
              className="btn btn--sm btn--icon"
              onClick={() => goToWeek(addDays(weekStart, 7))}
              aria-label="Woche vor"
              disabled={atCurrentWeek}
            >
              <Icon name="arrowRight" size={17} />
            </button>
            <strong style={{ marginLeft: 4, whiteSpace: 'nowrap' }}>KW {weekNumber}</strong>
            {/* Auf schmalen Geräten weggelassen: die Tagesdaten stehen ohnehin
                unter den Säulen, und dreizeilig umbrechen soll die Zeile nicht. */}
            <span className="stat__hint weeknav__range">
              {formatDateShort(weekStart)} – {formatDateShort(week.weekEnd)}
            </span>
          </div>
          <span className="spacer" />
          {atCurrentWeek ? (
            <span className="num badge">{formatMinutes(week.total)}</span>
          ) : (
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => goToWeek(startOfWeek(today))}
            >
              Diese Woche
            </button>
          )}
        </div>

        <div className="daystrip" role="group" aria-label="Woche nach Tagen">
          {week.days.map((day) => {
            const classes = ['daystrip__day']
            if (day.date === selected) classes.push('daystrip__day--on')
            if (day.date === today) classes.push('daystrip__day--today')
            if (day.date > today) classes.push('daystrip__day--ahead')
            return (
              <button
                key={day.date}
                type="button"
                className={classes.join(' ')}
                aria-pressed={day.date === selected}
                onClick={() => setSelected(day.date)}
                aria-label={`${weekdayShort(day.date)} ${Number(day.date.slice(8))}.: ${formatMinutes(day.total, 'nichts eingetragen')}`}
              >
                <span className="daystrip__name" aria-hidden="true">
                  {weekdayShort(day.date)}
                </span>
                <span className="daystrip__date num" aria-hidden="true">
                  {Number(day.date.slice(8))}
                </span>
                <span className="daystrip__value num" aria-hidden="true">
                  {day.total > 0 ? formatMinutes(day.total) : ''}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="card">
        <div className="card__head">
          <div>
            <span className="card__title">{formatRelativeDay(selected, today)}</span>
            <p className="stat__hint">{formatDateLong(selected)}</p>
          </div>
          <span className="spacer" />
          <span className="num badge">{formatMinutes(dayMinutes, '–')}</span>
        </div>

        {dayGoal > 0 && !ahead ? (
          <div className="daybar" aria-hidden="true">
            <span
              className={`daybar__fill ${dayMinutes >= dayGoal ? 'daybar__fill--done' : ''}`}
              style={{ width: `${Math.min(100, (dayMinutes / dayGoal) * 100)}%` }}
            />
          </div>
        ) : null}
        {dayGoal > 0 && !ahead ? (
          <p className="stat__hint" style={{ marginTop: 8 }}>
            {dayMinutes >= dayGoal
              ? `Tagesziel von ${formatMinutes(dayGoal)} erreicht.`
              : `Noch ${formatMinutes(dayGoal - dayMinutes)} bis zum Tagesziel von ${formatMinutes(dayGoal)}.`}
          </p>
        ) : null}

        <div style={{ marginTop: 14 }}>
          <SessionList
            sessions={daySessions}
            subjectById={store.subjectById}
            onEdit={(session) => setSheet({ session })}
            emptyText={
              ahead ? 'Dieser Tag liegt noch vor dir.' : 'An diesem Tag ist nichts eingetragen.'
            }
          />
        </div>

        {!ahead ? (
          <div className="field" style={{ marginTop: 16 }}>
            <span className="field__label">Zeit hinzufügen</span>
            <div className="row row--wrap">
              {store.subjects.map((subject) => (
                <button
                  key={subject.id}
                  type="button"
                  className="chip"
                  onClick={() => setSheet({ initial: { subject_id: subject.id, date: selected } })}
                >
                  <span
                    className="swatch"
                    aria-hidden="true"
                    style={{ background: seriesColor(subject.color_slot) }}
                  />
                  {subject.name}
                  <Icon name="plus" size={14} />
                </button>
              ))}
              {store.subjects.length === 0 ? (
                <span className="stat__hint">
                  Noch kein Fach — lege eins in den Einstellungen an.
                </span>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {sheet ? (
        <SessionSheet session={sheet.session} initial={sheet.initial} onClose={() => setSheet(null)} />
      ) : null}
    </>
  )
}
