import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { useStore, type SessionInput } from '../data/store'
import { GoalRing } from '../charts/GoalRing'
import { CountUp } from '../components/CountUp'
import { useCountUp } from '../lib/useCountUp'
import { StreakFlame } from '../charts/StreakFlame'
import { SegmentedBar } from '../charts/SegmentedBar'
import { TrendBars } from '../charts/TrendBars'
import { WeekBars } from '../charts/WeekBars'
import { Icon } from '../components/Icon'
import { SessionList } from '../components/SessionList'
import { SessionSheet } from '../components/SessionSheet'
import { Timer } from '../components/Timer'
import { addDays, endOfWeek, formatDateShort, parseKey, startOfWeek, todayKey } from '../lib/date'
import { formatDelta, formatMinutes, formatPercent } from '../lib/format'
import { arrangeSlots, inkOnFill, seriesColor } from '../lib/palette'
import {
  dailySeries,
  filterRange,
  goalForDate,
  goalStreak,
  projection,
  sumMinutes,
  weekGoal,
  withRunning,
} from '../lib/stats'
import type { Session } from '../data/types'

/** Acht Funken, gleichmäßig im Kreis, mit leicht versetztem Start. */
const SPARKS = Array.from({ length: 8 }, (_, index) => {
  const angle = (index / 8) * Math.PI * 2
  return {
    dx: `${Math.round(Math.cos(angle) * 62)}px`,
    dy: `${Math.round(Math.sin(angle) * 62)}px`,
    delay: `${index * 25}ms`,
  }
})

function Sparks() {
  return (
    <>
      {SPARKS.map((spark, index) => (
        <span
          key={index}
          className="goalburst__spark"
          aria-hidden="true"
          style={
            { '--dx': spark.dx, '--dy': spark.dy, animationDelay: spark.delay } as CSSProperties
          }
        />
      ))}
    </>
  )
}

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

    // Gezählt wird mit dem laufenden Timer, aufgelistet ohne ihn: ein Block,
    // der noch läuft, ist kein Eintrag, den man anfassen könnte.
    const counted = withRunning(store.sessions, store.running)

    const todaySessions = store.sessions.filter((s) => s.date === today)
    const todayCounted = filterRange(counted, today, today)
    const todayMinutes = sumMinutes(todayCounted)

    const weekPoints = dailySeries(counted, weekFrom, weekTo)
    const weekMinutes = sumMinutes(weekPoints)
    // Das Wochenziel ist die Summe der sieben Tagesziele — nicht die Summe
    // der Fach-Wochenziele. Sonst stünden zwei Wochenziele nebeneinander,
    // die sich widersprechen können.
    const goals = store.settings.daily_goals
    const weekTarget = weekGoal(goals)

    // Vorwoche zum Vergleich — dieselben sieben Wochentage davor.
    const prevMinutes = sumMinutes(
      dailySeries(counted, addDays(weekFrom, -7), addDays(weekTo, -7)),
    )

    const streak = goalStreak(counted, (date) => goalForDate(goals, date), today)
    const forecast = projection(weekPoints, weekTarget, today)
    const trend = dailySeries(counted, addDays(today, -13), today)

    return {
      counted,
      todaySessions,
      todayCounted,
      todayMinutes,
      runningMinutes: store.running?.minutes ?? 0,
      weekPoints,
      weekMinutes,
      prevMinutes,
      weekTarget,
      weekGoals: weekPoints.map((p) => goalForDate(goals, p.date)),
      weekFrom,
      weekTo,
      streak,
      forecast,
      trend,
      trendGoals: trend.map((p) => goalForDate(goals, p.date)),
    }
  }, [store.sessions, store.running, store.settings.daily_goals, today])

  // Woraus die heutige Zeit besteht. Nach Palettenreihenfolge angeordnet,
  // damit nebeneinanderliegende Flächen unterscheidbar bleiben.
  const todaySegments = useMemo(() => {
    const byId = new Map<string, number>()
    for (const s of view.todayCounted) {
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
  }, [view.todayCounted, store.subjects])

  // Woraus die Woche besteht — die vier stärksten Fächer stehen in der
  // Kennzahlenzeile unter dem Wochendiagramm.
  const weekSubjects = useMemo(() => {
    const keys = new Set(view.weekPoints.map((p) => p.date))
    const byId = new Map<string, number>()
    for (const s of view.counted) {
      if (!keys.has(s.date)) continue
      byId.set(s.subject_id, (byId.get(s.subject_id) ?? 0) + s.minutes)
    }
    return store.subjects
      .map((subject) => ({
        id: subject.id,
        name: subject.name,
        minutes: byId.get(subject.id) ?? 0,
        color: seriesColor(subject.color_slot),
      }))
      .filter((item) => item.minutes > 0)
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, 4)
  }, [view.weekPoints, view.counted, store.subjects])

  const goal = goalForDate(store.settings.daily_goals, today)
  const progress = goal > 0 ? view.todayMinutes / goal : 0
  const remaining = Math.max(0, goal - view.todayMinutes)
  // Die Zahl steht jetzt im Ring, also im SVG — dorthin passt kein
  // <CountUp>-Element. Der Haken dahinter geht aber überall.
  const countedMinutes = Math.round(useCountUp(view.todayMinutes))
  const reached = goal > 0 && view.todayMinutes >= goal

  // Gefeiert wird der Übergang, nicht der Zustand: wer die Seite öffnet und
  // sein Ziel längst erreicht hat, bekommt keinen Funkenregen ins Gesicht.
  const [cheer, setCheer] = useState(false)
  const wasReached = useRef<boolean | null>(null)
  useEffect(() => {
    const before = wasReached.current
    wasReached.current = reached
    if (before !== false || !reached) return
    setCheer(true)
    const timeout = window.setTimeout(() => setCheer(false), 1100)
    return () => window.clearTimeout(timeout)
  }, [reached])
  const date = parseKey(today)
  const name = store.settings.display_name.trim()

  return (
    <>
      <div className="page-head">
        <div>
          <h1>
            {greeting(now.getHours())}
            {name ? `, ${name}` : ''}
          </h1>
          <p className="page-head__sub">
            {view.todayMinutes > 0
              ? `${formatMinutes(view.todayMinutes)} heute — bleib dran.`
              : 'Noch nichts eingetragen heute.'}
          </p>
        </div>
      </div>

      <div className="dash">
        {/* --- Verlauf der letzten zwei Wochen --- */}
        <div className="card">
          <div className="card__head">
            <span className="card__title">Verlauf</span>
            <span className="spacer" />
            <span className="stat__hint">Letzte 14 Tage</span>
          </div>

          <div className="hero" style={{ marginBottom: 10 }}>
            <div>
              <div className="hero__value">
                <CountUp value={sumMinutes(view.trend)} format={formatMinutes} />
              </div>
              <p className="hero__label">
                {formatMinutes(Math.round(sumMinutes(view.trend) / view.trend.length))} im Schnitt
                pro Tag
              </p>
            </div>
          </div>

          <TrendBars points={view.trend} goals={view.trendGoals} today={today} />
        </div>

        {/* --- Datum und Serie --- */}
        <div className="card card--fill">
          <div className="row">
            <p className="stat__hint">{WEEKDAYS[date.getDay()]}</p>
            <span className="spacer" />
            <span className="badge num">
              {now.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}
            </span>
          </div>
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
            <span className="card__title">Tagesziel</span>
            {/* Das Ziel selbst steht im Ring („von 1 h 30 min“); hier
                oben hätte es doppelt gestanden. Also der Prozentwert,
                den der Ring sonst nirgends in Zahlen nennt. */}
            <span className="badge">{goal > 0 ? formatPercent(progress) : 'kein Ziel'}</span>
          </div>
          {/* Die Karte steht neben dem hohen Timer und wird auf dessen Höhe
              gezogen. Vorher standen die große Zahl links und ein kleiner
              Ring rechts oben, und dazwischen klaffte das, was die Höhe
              übrig ließ. Jetzt füllt ein großer Ring die Mitte und trägt
              die Zahl in sich: ein Blickpunkt statt zweier. */}
          <div className="goalhero">
            <span className={cheer ? 'goalburst goalburst--on' : 'goalburst'}>
              <GoalRing
                progress={progress}
                size={198}
                stroke={13}
                centerText={formatMinutes(countedMinutes)}
                centerSub={goal > 0 ? `von ${formatMinutes(goal)}` : undefined}
                centerSize={27}
                subSize={13}
                label={`${formatMinutes(view.todayMinutes)} von ${formatMinutes(goal)}`}
              />
              {cheer ? <Sparks /> : null}
            </span>
            <p className="goalhero__label">
              {goal <= 0
                ? 'Kein Tagesziel gesetzt'
                : remaining > 0
                  ? `noch ${formatMinutes(remaining)}`
                  : 'Ziel erreicht'}
            </p>
            {view.runningMinutes > 0 ? (
              <p className="stat__hint">
                davon {formatMinutes(view.runningMinutes)} aus dem laufenden Timer
              </p>
            ) : null}
          </div>

          <div>
            {todaySegments.length > 0 ? (
              <>
                <p className="stat__label" style={{ marginBottom: 9 }}>
                  Verteilung heute
                </p>
                <SegmentedBar segments={todaySegments} total={view.todayMinutes} />
              </>
            ) : (
              <p className="empty" style={{ margin: 0 }}>
                Noch nichts eingetragen. Starte den Timer oder trage eine Zeit nach.
              </p>
            )}
          </div>
        </div>

        {/* --- Timer --- */}
        <Timer />

        {/* --- Woche: die breite Kennzahlenkarte --- */}
        <div className="card dash__wide">
          <div className="card__head">
            <span className="card__title">Diese Woche</span>
            <span className="spacer" />
            <span className="stat__hint">
              {formatDateShort(view.weekFrom)} – {formatDateShort(view.weekTo)}
            </span>
          </div>

          <div className="row" style={{ alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
            <div className="hero__value">
              <CountUp value={view.weekMinutes} format={formatMinutes} />
            </div>
            {view.prevMinutes > 0 || view.weekMinutes > 0 ? (
              <>
                <span
                  className={`delta ${view.weekMinutes >= view.prevMinutes ? 'delta--up' : 'delta--down'}`}
                >
                  <span aria-hidden="true">
                    {view.weekMinutes >= view.prevMinutes ? '↑' : '↓'}
                  </span>
                  {formatDelta(view.weekMinutes - view.prevMinutes)}
                </span>
                <span className="stat__hint">gegenüber der Vorwoche</span>
              </>
            ) : null}
            <span className="spacer" />
            {view.weekTarget > 0 ? (
              <span className="stat__hint">
                {view.forecast.remainingMinutes > 0
                  ? `${formatMinutes(view.forecast.perRemainingDay)} pro Tag an ${view.forecast.daysRemaining} Resttagen`
                  : `Wochenziel von ${formatMinutes(view.weekTarget)} erreicht`}
              </span>
            ) : null}
          </div>

          <div style={{ marginTop: 16 }}>
            <WeekBars points={view.weekPoints} goals={view.weekGoals} today={today} />
          </div>

          {weekSubjects.length > 0 ? (
            <div className="metrics">
              {weekSubjects.map((item) => (
                <div key={item.id} className="metrics__item">
                  <p className="metrics__label">
                    <span
                      className="swatch"
                      aria-hidden="true"
                      style={{ background: item.color }}
                    />
                    {item.name}
                  </p>
                  <p className="metrics__value num">{formatMinutes(item.minutes)}</p>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        {/* --- Einträge heute --- */}
        <div className="card">
          <div className="card__head">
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
