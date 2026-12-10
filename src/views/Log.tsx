import { useMemo, useState } from 'react'
import { useStore, type SessionInput } from '../data/store'
import { WeekStack, type StackDay } from '../charts/WeekStack'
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

    // Minuten je Tag und Fach einsammeln — ein Durchlauf für die ganze Woche.
    const perDay = new Map<string, Map<string, number>>()
    const perSubject = new Map<string, number>()
    for (const session of sessions) {
      const bySubject = perDay.get(session.date) ?? new Map<string, number>()
      bySubject.set(session.subject_id, (bySubject.get(session.subject_id) ?? 0) + session.minutes)
      perDay.set(session.date, bySubject)
      perSubject.set(session.subject_id, (perSubject.get(session.subject_id) ?? 0) + session.minutes)
    }

    // Das stärkste Fach der Woche liegt unten, in jeder Säule gleich. Eine
    // feste Reihenfolge über alle Tage hinweg macht aus den Farbflächen
    // durchgehende Bänder, denen das Auge über die Woche folgen kann.
    const stacked = store.allSubjects
      .filter((s) => (perSubject.get(s.id) ?? 0) > 0)
      .sort((a, b) => (perSubject.get(b.id) ?? 0) - (perSubject.get(a.id) ?? 0))

    const columns: StackDay[] = days.map((date) => {
      const bySubject = perDay.get(date) ?? new Map<string, number>()
      return {
        date,
        total: sumMinutes([...bySubject.values()].map((minutes) => ({ minutes }))),
        goal: goalForDate(store.settings.daily_goals, date),
        segments: stacked
          .filter((subject) => (bySubject.get(subject.id) ?? 0) > 0)
          .map((subject) => ({
            id: subject.id,
            name: subject.name,
            minutes: bySubject.get(subject.id) ?? 0,
            color: seriesColor(subject.color_slot),
          })),
      }
    })

    return {
      days,
      weekEnd,
      sessions,
      columns,
      total: sumMinutes(sessions),
      legend: stacked.map((subject) => ({
        id: subject.id,
        name: subject.name,
        color: seriesColor(subject.color_slot),
        minutes: perSubject.get(subject.id) ?? 0,
      })),
    }
  }, [store.sessions, store.allSubjects, store.settings.daily_goals, weekStart])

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
          <p className="page-head__sub">Zeiten nachtragen und korrigieren</p>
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

        <WeekStack days={week.columns} selected={selected} today={today} onSelect={setSelected} />

        {week.legend.length > 0 ? (
          <div className="legend legend--totals">
            {week.legend.map((item) => (
              <span className="legend__item" key={item.id}>
                <span className="swatch" aria-hidden="true" style={{ background: item.color }} />
                {item.name}
                <span className="num legend__value">{formatMinutes(item.minutes)}</span>
              </span>
            ))}
            <span className="spacer" />
            <span className="stat__hint">
              Zahlen über den Säulen sind Minuten, die Kerben das Tagesziel.
            </span>
          </div>
        ) : (
          <p className="stat__hint" style={{ marginTop: 12 }}>
            In dieser Woche ist nichts eingetragen. Tippe einen Tag an und trage nach.
          </p>
        )}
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
