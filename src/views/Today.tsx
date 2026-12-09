import { useEffect, useMemo, useState } from 'react'
import { useStore, type SessionInput } from '../data/store'
import { GoalRing } from '../charts/GoalRing'
import { StreakFlame } from '../charts/StreakFlame'
import { SegmentedBar } from '../charts/SegmentedBar'
import { TrendBars } from '../charts/TrendBars'
import { WeekBars } from '../charts/WeekBars'
import { Icon } from '../components/Icon'
import { SessionList } from '../components/SessionList'
import { SessionSheet } from '../components/SessionSheet'
import { Timer } from '../components/Timer'
import { addDays, endOfWeek, formatDateShort, parseKey, startOfWeek, todayKey } from '../lib/date'
import { formatMinutes } from '../lib/format'
import { arrangeSlots, inkOnFill, seriesColor } from '../lib/palette'
import { dailySeries, goalForDate, goalStreak, projection, sumMinutes, weekGoal } from '../lib/stats'
import type { Session } from '../data/types'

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
    // Das Wochenziel ist die Summe der sieben Tagesziele — nicht die Summe
    // der Fach-Wochenziele. Sonst stünden zwei Wochenziele nebeneinander,
    // die sich widersprechen können.
    const goals = store.settings.daily_goals
    const weekTarget = weekGoal(goals)

    const streak = goalStreak(store.sessions, (date) => goalForDate(goals, date), today)
    const forecast = projection(weekPoints, weekTarget, today)
    const trend = dailySeries(store.sessions, addDays(today, -13), today)

    return {
      todaySessions,
      todayMinutes,
      weekPoints,
      weekMinutes,
      weekTarget,
      weekGoals: weekPoints.map((p) => goalForDate(goals, p.date)),
      weekFrom,
      weekTo,
      streak,
      forecast,
      trend,
      trendGoals: trend.map((p) => goalForDate(goals, p.date)),
    }
  }, [store.sessions, store.settings.daily_goals, today])

  // Woraus die heutige Zeit besteht. Nach Palettenreihenfolge angeordnet,
  // damit nebeneinanderliegende Flächen unterscheidbar bleiben.
  const todaySegments = useMemo(() => {
    const byId = new Map<string, number>()
    for (const s of view.todaySessions) {
      byId.set(s.subject_id, (byId.get(s.subject_id) ?? 0) + s.minutes)
    }
    const used = store.subjects.filter((s) => (byId.get(s.id) ?? 0) > 0)
    return arrangeSlots(used, (s) => s.color_slot).map((s) => ({
      id: s.id,
      name: s.name,
      minutes: byId.get(s.id) ?? 0,
      color: seriesColor(s.color_slot),
      inkOnFill: inkOnFill(s.color_slot),
    }))
  }, [view.todaySessions, store.subjects])

  const goal = goalForDate(store.settings.daily_goals, today)
  const progress = goal > 0 ? view.todayMinutes / goal : 0
  const remaining = Math.max(0, goal - view.todayMinutes)
  const date = parseKey(today)
  const name = store.settings.display_name.trim()

  return (
    <>
      <div className="dash">
        {/* --- Begrüßung mit Verlauf der letzten zwei Wochen --- */}
        <div className="card card--hero">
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

          <div style={{ marginTop: 14 }}>
            <TrendBars points={view.trend} goals={view.trendGoals} today={today} />
          </div>
          <p className="stat__hint" style={{ marginTop: 2 }}>
            Letzte 14 Tage · {formatMinutes(sumMinutes(view.trend))} gesamt ·{' '}
            {formatMinutes(Math.round(sumMinutes(view.trend) / view.trend.length))} im Schnitt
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
              <StreakFlame days={view.streak.current} size={88} />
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

          {view.streak.makeUpMinutes != null ? (
            <p className="stat__hint">
              Gestern fehlen {formatMinutes(view.streak.makeUpMinutes)}. Schaffst du die heute
              zusätzlich zum Tagesziel, zählt gestern nachträglich mit.
            </p>
          ) : null}
        </div>

        {/* --- Tagesziel --- */}
        <div className="card card--fill">
          <div className="card__head">
            <span className="tile tile--violet" aria-hidden="true"><Icon name="target" size={17} /></span>
            <span className="card__title">Tagesziel</span>
            <span className="badge">{formatMinutes(goal)}</span>
          </div>
          <div className="hero">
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
            <GoalRing progress={progress} size={96} stroke={9} />
          </div>

          {/* Die Karte steht neben dem hohen Timer und wird auf dessen Höhe
              gezogen. Statt den Platz leer zu lassen, zeigt sie, woraus die
              heutige Zeit besteht. */}
          <div className="card__grow" style={{ justifyContent: 'flex-end' }}>
            {todaySegments.length > 0 ? (
              <div>
                <p className="stat__label" style={{ marginBottom: 9 }}>
                  Verteilung heute
                </p>
                <SegmentedBar segments={todaySegments} total={view.todayMinutes} />
              </div>
            ) : (
              <p className="empty" style={{ margin: 0 }}>
                Noch nichts eingetragen. Starte den Timer oder trage eine Zeit nach.
              </p>
            )}
          </div>
        </div>

        {/* --- Timer --- */}
        <Timer />

        {/* --- Woche --- */}
        <div className="card">
          <div className="card__head">
            <span className="tile tile--blue" aria-hidden="true"><Icon name="chart" size={17} /></span>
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
                {view.weekTarget > 0 ? `von ${formatMinutes(view.weekTarget)} Soll` : 'kein Wochenziel'}
              </p>
            </div>
            <span className="spacer" />
            {view.weekTarget > 0 ? (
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

          <WeekBars points={view.weekPoints} goals={view.weekGoals} today={today} />
        </div>

        {/* --- Einträge heute --- */}
        <div className="card">
          <div className="card__head">
            <span className="tile tile--green" aria-hidden="true"><Icon name="list" size={17} /></span>
            <span className="card__title">Einträge heute</span>
            <span className="spacer" />
            <span className="stat__hint">{view.todaySessions.length}</span>
            <button
              type="button"
              className="btn btn--sm btn--icon"
              onClick={() => setSheet({})}
              aria-label="Zeit eintragen"
            >
              <Icon name="plus" size={17} />
            </button>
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
