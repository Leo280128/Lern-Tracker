import { useMemo, useState } from 'react'
import { useStore, type SessionInput } from '../data/store'
import { GoalRing } from '../charts/GoalRing'
import { SessionList } from '../components/SessionList'
import { SessionSheet } from '../components/SessionSheet'
import { StatTile } from '../components/StatTile'
import { Timer } from '../components/Timer'
import { endOfWeek, formatDateLong, startOfWeek, todayKey } from '../lib/date'
import { formatMinutes } from '../lib/format'
import { seriesColor } from '../lib/palette'
import { dailySeries, examProgress, goalStreak, projection, sumMinutes } from '../lib/stats'
import type { Session } from '../data/types'

const QUICK_ADDS = [15, 30, 45]

export function Today() {
  const store = useStore()
  const [sheet, setSheet] = useState<{ session?: Session; initial?: Partial<SessionInput> } | null>(null)
  const today = todayKey()

  const view = useMemo(() => {
    const weekFrom = startOfWeek(today)
    const weekTo = endOfWeek(today)

    const todaySessions = store.sessions.filter((s) => s.date === today)
    const todayMinutes = sumMinutes(todaySessions)

    const weekPoints = dailySeries(store.sessions, weekFrom, weekTo)
    const weekMinutes = sumMinutes(weekPoints)
    const weekGoal = store.subjects.reduce((sum, s) => sum + s.weekly_goal_minutes, 0)

    const streak = goalStreak(store.sessions, store.settings.daily_goal_minutes, today)
    const forecast = projection(weekPoints, weekGoal, today)

    const nextExam = store.exams
      .map((exam) => examProgress(exam, store.sessions, store.subjectById, today))
      .filter((p) => !p.isPast)
      .sort((a, b) => a.daysLeft - b.daysLeft)[0]

    return { todaySessions, todayMinutes, weekMinutes, weekGoal, weekFrom, weekTo, streak, forecast, nextExam }
  }, [store.sessions, store.subjects, store.exams, store.subjectById, store.settings.daily_goal_minutes, today])

  const goal = store.settings.daily_goal_minutes
  const progress = goal > 0 ? view.todayMinutes / goal : 0
  const remaining = Math.max(0, goal - view.todayMinutes)

  const quickAdd = (subjectId: string, minutes: number) => {
    void store.addSession({ subject_id: subjectId, date: today, minutes })
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Heute</h1>
          <p className="page-head__sub">{formatDateLong(today)}</p>
        </div>
        <button type="button" className="btn btn--primary" onClick={() => setSheet({})}>
          + Eintrag
        </button>
      </div>

      <div className="card">
        <div className="hero">
          <GoalRing
            progress={progress}
            label={`${Math.round(progress * 100)} Prozent des Tagesziels`}
          />
          <div>
            <div className="hero__value">{formatMinutes(view.todayMinutes)}</div>
            <p className="hero__label">
              {goal <= 0
                ? 'Kein Tagesziel gesetzt'
                : remaining > 0
                  ? `noch ${formatMinutes(remaining)} bis zum Tagesziel von ${formatMinutes(goal)}`
                  : `Tagesziel von ${formatMinutes(goal)} erreicht`}
            </p>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card__head">
          <span className="card__title">Schnell eintragen</span>
          <span className="stat__hint">Datum heute</span>
        </div>
        {store.subjects.length === 0 ? (
          <p className="empty">
            Noch keine Fächer. Lege sie in den Einstellungen an.
          </p>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {store.subjects.map((subject) => {
              const minutes = sumMinutes(
                view.todaySessions.filter((s) => s.subject_id === subject.id),
              )
              return (
                <li
                  key={subject.id}
                  className="row row--wrap"
                  style={{ padding: '8px 0', borderBottom: '1px solid var(--grid)', gap: 8 }}
                >
                  <span
                    className="swatch"
                    aria-hidden="true"
                    style={{ background: seriesColor(subject.color_slot), height: 20, width: 4, borderRadius: 2 }}
                  />
                  <span style={{ fontWeight: 650, minWidth: 92 }}>{subject.name}</span>
                  <span className="num stat__hint" style={{ minWidth: 64 }}>
                    {formatMinutes(minutes, '–')}
                  </span>
                  <span className="spacer" />
                  {QUICK_ADDS.map((quick) => (
                    <button
                      key={quick}
                      type="button"
                      className="btn btn--sm"
                      onClick={() => quickAdd(subject.id, quick)}
                      aria-label={`${quick} Minuten ${subject.name} eintragen`}
                    >
                      +{quick}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="btn btn--sm"
                    onClick={() => setSheet({ initial: { subject_id: subject.id, date: today } })}
                    aria-label={`Eintrag mit Details für ${subject.name}`}
                  >
                    …
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <Timer />

      <div className="card">
        <div className="card__head">
          <span className="card__title">Diese Woche</span>
          <span className="stat__hint">
            {formatDateLong(view.weekFrom).slice(4)} – {formatDateLong(view.weekTo).slice(4)}
          </span>
        </div>
        <div className="grid grid--3">
          <StatTile
            label="Gelernt"
            value={formatMinutes(view.weekMinutes)}
            hint={view.weekGoal > 0 ? `von ${formatMinutes(view.weekGoal)} Soll` : 'kein Wochenziel'}
          />
          <StatTile
            label="Serie"
            value={`${view.streak.current} ${view.streak.current === 1 ? 'Tag' : 'Tage'}`}
            hint={
              view.streak.todayReached
                ? `Rekord ${view.streak.longest} Tage`
                : 'heute noch offen — Ziel erreichen hält die Serie'
            }
          />
          <StatTile
            label="Noch zu tun"
            value={
              view.weekGoal > 0
                ? view.forecast.remainingMinutes > 0
                  ? formatMinutes(view.forecast.perRemainingDay)
                  : 'geschafft'
                : '–'
            }
            hint={
              view.weekGoal > 0 && view.forecast.remainingMinutes > 0
                ? `pro Tag an den restlichen ${view.forecast.daysRemaining} ${
                    view.forecast.daysRemaining === 1 ? 'Tag' : 'Tagen'
                  }`
                : 'Wochenziel erreicht'
            }
          />
        </div>
      </div>

      {view.nextExam ? (
        <div className="card">
          <div className="card__head">
            <span className="card__title">Nächste Prüfung</span>
            <span className="badge">
              {view.nextExam.daysLeft === 0
                ? 'heute'
                : `in ${view.nextExam.daysLeft} ${view.nextExam.daysLeft === 1 ? 'Tag' : 'Tagen'}`}
            </span>
          </div>
          <div className="row row--wrap" style={{ gap: 16 }}>
            <StatTile
              label={view.nextExam.subject?.name ?? 'Fach'}
              value={view.nextExam.exam.title}
              hint={formatDateLong(view.nextExam.exam.date)}
            />
            <span className="spacer" />
            <StatTile
              label="Investiert"
              value={formatMinutes(view.nextExam.investedMinutes)}
              hint={
                view.nextExam.perDayMinutes != null
                  ? `${formatMinutes(view.nextExam.perDayMinutes)} pro Tag nötig`
                  : 'kein Budget gesetzt'
              }
            />
          </div>
        </div>
      ) : null}

      <div className="card">
        <div className="card__head">
          <span className="card__title">Einträge heute</span>
          <span className="stat__hint">{view.todaySessions.length}</span>
        </div>
        <SessionList
          sessions={view.todaySessions}
          subjectById={store.subjectById}
          onEdit={(session) => setSheet({ session })}
          emptyText="Heute noch nichts eingetragen."
        />
      </div>

      {sheet ? (
        <SessionSheet session={sheet.session} initial={sheet.initial} onClose={() => setSheet(null)} />
      ) : null}
    </>
  )
}
