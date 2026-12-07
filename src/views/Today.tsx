import { useEffect, useMemo, useState } from 'react'
import { useStore, type SessionInput } from '../data/store'
import { GoalRing } from '../charts/GoalRing'
import { Sparkline } from '../charts/Sparkline'
import { WeekBars } from '../charts/WeekBars'
import { Icon } from '../components/Icon'
import { SessionList } from '../components/SessionList'
import { SessionSheet } from '../components/SessionSheet'
import { Timer } from '../components/Timer'
import { addDays, endOfWeek, formatDateShort, parseKey, startOfWeek, todayKey } from '../lib/date'
import { formatMinutes } from '../lib/format'
import { seriesColor } from '../lib/palette'
import { dailySeries, examProgress, goalStreak, projection, sumMinutes } from '../lib/stats'
import type { Session } from '../data/types'

const QUICK_ADDS = [15, 30, 45]

function greeting(hour: number): string {
  if (hour < 5) return 'Gute Nacht'
  if (hour < 11) return 'Guten Morgen'
  if (hour < 18) return 'Guten Tag'
  return 'Guten Abend'
}

const MONTHS = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
]
const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag']

/** Tickt minütlich, damit Uhrzeit und Begrüßung nicht einfrieren. */
function useClock(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(id)
  }, [])
  return now
}

export function Today() {
  const store = useStore()
  const now = useClock()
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
    const trend = dailySeries(store.sessions, addDays(today, -13), today)

    const nextExam = store.exams
      .map((exam) => examProgress(exam, store.sessions, store.subjectById, today))
      .filter((p) => !p.isPast)
      .sort((a, b) => a.daysLeft - b.daysLeft)[0]

    return {
      todaySessions,
      todayMinutes,
      weekPoints,
      weekMinutes,
      weekGoal,
      weekFrom,
      weekTo,
      streak,
      forecast,
      trend,
      nextExam,
    }
  }, [store.sessions, store.subjects, store.exams, store.subjectById, store.settings.daily_goal_minutes, today])

  const goal = store.settings.daily_goal_minutes
  const progress = goal > 0 ? view.todayMinutes / goal : 0
  const remaining = Math.max(0, goal - view.todayMinutes)
  const date = parseKey(today)
  const name = store.settings.display_name.trim()

  const quickAdd = (subjectId: string, minutes: number) => {
    void store.addSession({ subject_id: subjectId, date: today, minutes })
  }

  return (
    <>
      <div className="dash">
        {/* --- Begrüßung mit Verlauf der letzten zwei Wochen --- */}
        <div className="card">
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <div style={{ minWidth: 0 }}>
              <p className="greeting__hello">{greeting(now.getHours())},</p>
              <h1 className="greeting__name">{name || 'Zeit zu lernen'}</h1>
              <p className="stat__hint">
                {view.todayMinutes > 0
                  ? `${formatMinutes(view.todayMinutes)} heute — bleib dran.`
                  : 'Noch nichts eingetragen heute.'}
              </p>
            </div>
            <span className="spacer" />
            <span className="badge num">
              {now.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}
            </span>
          </div>

          <div style={{ marginTop: 16, marginInline: -4 }}>
            <Sparkline points={view.trend} />
          </div>
          <p className="stat__hint" style={{ marginTop: 6 }}>
            Letzte 14 Tage · {formatMinutes(sumMinutes(view.trend))} gesamt
          </p>
        </div>

        {/* --- Datum und Serie --- */}
        <div className="card card--fill">
          <p className="stat__hint">{WEEKDAYS[date.getDay()]}</p>
          <h2 style={{ fontSize: '1.5rem', marginTop: 2 }}>
            {date.getDate()}. {MONTHS[date.getMonth()]}
          </h2>

          <div className="card__grow">
            <div className="row" style={{ gap: 18 }}>
              {/* Der Ring misst den Abstand zum eigenen Rekord, nicht ein
                  abstraktes Ziel — deshalb steht die Serie selbst in der Mitte. */}
              <GoalRing
                progress={
                  view.streak.longest > 0 ? view.streak.current / view.streak.longest : 0
                }
                size={92}
                stroke={10}
                centerText={String(view.streak.current)}
                centerSub="Serie"
                label={`${view.streak.current} Tage Serie, Rekord ${view.streak.longest}`}
              />
              <div style={{ minWidth: 0 }}>
                <p className="stat__label">
                  {view.streak.current === 1 ? 'Tag in Folge' : 'Tage in Folge'}
                </p>
                <p className="stat__hint" style={{ marginTop: 2 }}>
                  Rekord {view.streak.longest} {view.streak.longest === 1 ? 'Tag' : 'Tage'}
                </p>
              </div>
            </div>
          </div>

          <p className="stat__hint">
            {view.streak.todayReached
              ? 'Heute erledigt — die Serie läuft weiter.'
              : `Noch ${formatMinutes(remaining)} für den heutigen Tag.`}
          </p>
        </div>

        {/* --- Tagesziel --- */}
        <div className="card card--fill">
          <div className="card__head">
            <span className="card__title">Tagesziel</span>
            <span className="badge">{formatMinutes(goal)}</span>
          </div>
          <div className="hero card__grow">
            <div style={{ minWidth: 0 }}>
              <div className="hero__value">{formatMinutes(view.todayMinutes)}</div>
              <p className="hero__label">
                {goal <= 0
                  ? 'Kein Tagesziel gesetzt'
                  : remaining > 0
                    ? `noch ${formatMinutes(remaining)}`
                    : 'Ziel erreicht'}
              </p>
            </div>
            <span className="spacer" />
            <GoalRing progress={progress} size={100} stroke={11} />
          </div>
        </div>

        {/* --- Timer --- */}
        <Timer />

        {/* --- Schnelleingabe --- */}
        <div className="card">
          <div className="card__head">
            <span className="card__title">Schnell eintragen</span>
            <button
              type="button"
              className="btn btn--sm btn--icon"
              onClick={() => setSheet({})}
              aria-label="Eintrag mit allen Feldern"
            >
              <Icon name="plus" size={17} />
            </button>
          </div>

          {store.subjects.length === 0 ? (
            <p className="empty">Noch keine Fächer. Lege sie unter „Mehr“ an.</p>
          ) : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {store.subjects.map((subject) => {
                const minutes = sumMinutes(
                  view.todaySessions.filter((s) => s.subject_id === subject.id),
                )
                return (
                  <li key={subject.id} className="subject-row">
                    <span
                      className="subject-bar"
                      aria-hidden="true"
                      style={{ background: seriesColor(subject.color_slot) }}
                    />
                    <span style={{ fontWeight: 650, minWidth: 76 }}>{subject.name}</span>
                    <span className="num stat__hint" style={{ minWidth: 56 }}>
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
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        {/* --- Woche --- */}
        <div className="card">
          <div className="card__head">
            <span className="card__title">Diese Woche</span>
            <span className="stat__hint">
              {formatDateShort(view.weekFrom)} – {formatDateShort(view.weekTo)}
            </span>
          </div>

          <div className="hero" style={{ marginBottom: 6 }}>
            <div>
              <div className="stat__value" style={{ fontSize: '1.8rem', whiteSpace: 'nowrap' }}>
                {formatMinutes(view.weekMinutes)}
              </div>
              <p className="stat__hint">
                {view.weekGoal > 0 ? `von ${formatMinutes(view.weekGoal)} Soll` : 'kein Wochenziel'}
              </p>
            </div>
            <span className="spacer" />
            {view.weekGoal > 0 ? (
              <div style={{ textAlign: 'right' }}>
                <div className="stat__value" style={{ fontSize: '1.15rem' }}>
                  {view.forecast.remainingMinutes > 0
                    ? formatMinutes(view.forecast.perRemainingDay)
                    : 'geschafft'}
                </div>
                <p className="stat__hint">
                  {view.forecast.remainingMinutes > 0
                    ? `pro Tag an ${view.forecast.daysRemaining} Resttagen`
                    : 'Wochenziel erreicht'}
                </p>
              </div>
            ) : null}
          </div>

          <WeekBars points={view.weekPoints} goal={goal} today={today} />
        </div>

        {/* --- Nächste Prüfung --- */}
        {view.nextExam ? (
          <div className="card">
            <div className="card__head">
              <span className="card__title">Nächste Prüfung</span>
              <span className="badge num">
                {view.nextExam.daysLeft === 0
                  ? 'heute'
                  : `in ${view.nextExam.daysLeft} ${view.nextExam.daysLeft === 1 ? 'Tag' : 'Tagen'}`}
              </span>
            </div>
            <div className="row" style={{ gap: 14 }}>
              <span
                className="subject-bar"
                aria-hidden="true"
                style={{
                  height: 44,
                  background: view.nextExam.subject
                    ? seriesColor(view.nextExam.subject.color_slot)
                    : 'var(--ink-muted)',
                }}
              />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 650 }}>{view.nextExam.exam.title}</div>
                <p className="stat__hint">
                  {view.nextExam.subject?.name ?? 'Fach'} ·{' '}
                  {formatMinutes(view.nextExam.investedMinutes)} investiert
                  {view.nextExam.perDayMinutes != null
                    ? ` · ${formatMinutes(view.nextExam.perDayMinutes)} pro Tag nötig`
                    : ''}
                </p>
              </div>
            </div>
          </div>
        ) : null}

        {/* --- Einträge heute --- */}
        {/* Ohne Prüfungskarte daneben darf die Liste die volle Breite haben. */}
        <div className={view.nextExam ? 'card' : 'dash__wide card'}>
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
      </div>

      {sheet ? (
        <SessionSheet session={sheet.session} initial={sheet.initial} onClose={() => setSheet(null)} />
      ) : null}
    </>
  )
}
