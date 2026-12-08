import { useMemo, useState } from 'react'
import { useStore } from '../data/store'
import { DayTrend } from '../charts/DayTrend'
import { SegmentedBar } from '../charts/SegmentedBar'
import { StatTile } from '../components/StatTile'
import { SubjectRanking } from '../components/SubjectRanking'
import {
  addDays,
  addMonths,
  diffDays,
  endOfMonth,
  endOfWeek,
  endOfYear,
  formatDateLong,
  formatDateShort,
  isoWeek,
  startOfMonth,
  startOfWeek,
  startOfYear,
  todayKey,
} from '../lib/date'
import { formatDelta, formatMinutes, formatPercent } from '../lib/format'
import { arrangeSlots, inkOnFill, MAX_SERIES, OTHER_COLOR, seriesColor } from '../lib/palette'
import { Icon } from '../components/Icon'
import {
  activeDays,
  bucketSeries,
  dailySeries,
  goalForDate,
  goalStreak,
  hasUniformGoal,
  movingAverage,
  pickGranularity,
  projection,
  records,
  subjectBreakdown,
  sumMinutes,
} from '../lib/stats'

type Mode = 'week' | 'month' | 'year' | 'all'

const MODE_LABEL: Record<Mode, string> = {
  week: 'Woche',
  month: 'Monat',
  year: 'Jahr',
  all: 'Alles',
}

/** Flächen, auf denen helle Palettenfarben dunkle Schrift brauchen. */

interface Range {
  from: string
  to: string
  label: string
  /** Vergleichszeitraum gleicher Länge; null bei „Alles“. */
  previous: { from: string; to: string; label: string } | null
}

function buildRange(mode: Mode, offset: number, earliest: string, today: string): Range {
  if (mode === 'all') {
    return { from: earliest, to: today, label: 'Gesamter Zeitraum', previous: null }
  }
  if (mode === 'week') {
    const from = addDays(startOfWeek(today), offset * 7)
    const to = endOfWeek(from)
    const prevFrom = addDays(from, -7)
    return {
      from,
      to,
      label: `KW ${isoWeek(from).week} · ${formatDateShort(from)} – ${formatDateShort(to)}`,
      previous: { from: prevFrom, to: endOfWeek(prevFrom), label: 'Vorwoche' },
    }
  }
  if (mode === 'month') {
    const anchor = addMonths(startOfMonth(today), offset)
    const from = startOfMonth(anchor)
    const prevFrom = startOfMonth(addMonths(from, -1))
    return {
      from,
      to: endOfMonth(from),
      label: formatDateLong(from).slice(4).replace(/^\d+\. /, ''),
      previous: { from: prevFrom, to: endOfMonth(prevFrom), label: 'Vormonat' },
    }
  }
  const year = Number(today.slice(0, 4)) + offset
  const from = startOfYear(`${year}-01-01`)
  const prevFrom = startOfYear(`${year - 1}-01-01`)
  return {
    from,
    to: endOfYear(from),
    label: String(year),
    previous: { from: prevFrom, to: endOfYear(prevFrom), label: 'Vorjahr' },
  }
}

export function Stats() {
  const store = useStore()
  const today = todayKey()
  const [mode, setMode] = useState<Mode>('week')
  const [offset, setOffset] = useState(0)
  const [subjectFilter, setSubjectFilter] = useState<string | 'all'>('all')
  const [showTable, setShowTable] = useState(false)

  const earliest = useMemo(() => {
    const dates = store.sessions.map((s) => s.date)
    return dates.length > 0 ? dates.reduce((a, b) => (a < b ? a : b)) : today
  }, [store.sessions, today])

  const range = useMemo(() => buildRange(mode, offset, earliest, today), [mode, offset, earliest, today])

  const scoped = useMemo(
    () =>
      subjectFilter === 'all'
        ? store.sessions
        : store.sessions.filter((s) => s.subject_id === subjectFilter),
    [store.sessions, subjectFilter],
  )

  const data = useMemo(() => {
    // Ein laufender Zeitraum wird nur bis heute gezeichnet. Sonst hinge an
    // jedem Diagramm ein Schwanz aus Nulltagen, der die Kurve nach unten zieht
    // und wie ein Einbruch aussieht.
    const visibleTo = range.to > today ? today : range.to
    const points = dailySeries(scoped, range.from, visibleTo)
    const granularity = pickGranularity(range.from, visibleTo)
    const buckets = bucketSeries(points, granularity)
    const average = granularity === 'day' ? movingAverage(points, 7) : undefined

    const minutes = sumMinutes(points)
    const calendarDays = points.length
    const active = activeDays(points)

    const prev = range.previous
      ? sumMinutes(dailySeries(scoped, range.previous.from, range.previous.to))
      : null

    const subjects = subjectBreakdown(
      store.sessions,
      subjectFilter === 'all'
        ? store.allSubjects
        : store.allSubjects.filter((s) => s.id === subjectFilter),
      range.from,
      range.to,
      today,
    )

    const goals = store.settings.daily_goals
    const goalFor = (date: string) => goalForDate(goals, date)
    const streak = goalStreak(store.sessions, goalFor, today, { from: range.from, to: visibleTo })

    // Für die Prognose zählt der volle Zeitraum — sie soll ja sagen, was noch
    // bis zum Ende zu tun ist.
    const subjectGoal = subjects.reduce((sum, s) => sum + s.goalMinutes, 0)
    const forecast = projection(dailySeries(scoped, range.from, range.to), subjectGoal, today)

    return {
      points,
      buckets,
      average,
      granularity,
      minutes,
      calendarDays,
      active,
      prev,
      subjects,
      streak,
      forecast,
      records: records(scoped, goalFor, today),
    }
  }, [scoped, range, store.sessions, store.allSubjects, store.settings.daily_goals, subjectFilter, today])

  const segments = useMemo(() => {
    const withTime = data.subjects.filter((s) => s.minutes > 0)
    const head = withTime.slice(0, MAX_SERIES)
    const tail = withTime.slice(MAX_SERIES)
    // Nach Palettenreihenfolge anordnen: nebeneinanderliegende Flächen müssen
    // unterscheidbar bleiben, und die Größensortierung übernimmt die Rangliste
    // direkt darunter.
    const list = arrangeSlots(head, (stat) => stat.subject.color_slot).map((stat) => ({
      id: stat.subject.id,
      name: stat.subject.name,
      minutes: stat.minutes,
      color: seriesColor(stat.subject.color_slot),
      inkOnFill: inkOnFill(stat.subject.color_slot),
    }))
    if (tail.length > 0) {
      list.push({
        id: 'other',
        name: `Sonstige (${tail.length})`,
        minutes: sumMinutes(tail),
        color: OTHER_COLOR,
        inkOnFill: 'light' as const,
      })
    }
    return list
  }, [data.subjects])

  const deltaText =
    data.prev == null
      ? null
      : {
          text: `${formatDelta(data.minutes - data.prev)} gegenüber ${range.previous?.label ?? 'Vorperiode'}`,
          good: data.minutes >= data.prev,
        }

  const canGoForward = offset < 0

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Statistik</h1>
          <p className="page-head__sub">{range.label}</p>
        </div>
      </div>

      {/* Eine Filterzeile über allem, was sie einschränkt. */}
      <div className="card">
        <div className="row row--wrap" style={{ gap: 10 }}>
          <div className="segmented" role="group" aria-label="Zeitraum">
            {(Object.keys(MODE_LABEL) as Mode[]).map((item) => (
              <button
                key={item}
                type="button"
                className="segmented__btn"
                aria-pressed={mode === item}
                onClick={() => {
                  setMode(item)
                  setOffset(0)
                }}
              >
                {MODE_LABEL[item]}
              </button>
            ))}
          </div>
          {mode !== 'all' ? (
            <div className="row" style={{ gap: 6 }}>
              <button
                type="button"
                className="btn btn--sm"
                onClick={() => setOffset((o) => o - 1)}
                aria-label="Zeitraum zurück"
              >
                ←
              </button>
              <button
                type="button"
                className="btn btn--sm"
                onClick={() => setOffset((o) => o + 1)}
                disabled={!canGoForward}
                aria-label="Zeitraum vor"
              >
                →
              </button>
              {offset !== 0 ? (
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setOffset(0)}>
                  Aktuell
                </button>
              ) : null}
            </div>
          ) : null}
          <span className="spacer" />
          <div className="row row--wrap" style={{ gap: 6 }}>
            <button
              type="button"
              className="chip"
              aria-pressed={subjectFilter === 'all'}
              onClick={() => setSubjectFilter('all')}
              style={{
                borderColor: subjectFilter === 'all' ? 'var(--accent)' : undefined,
                background: subjectFilter === 'all' ? 'var(--accent-wash)' : undefined,
              }}
            >
              Alle Fächer
            </button>
            {store.subjects.map((subject) => (
              <button
                key={subject.id}
                type="button"
                className="chip"
                aria-pressed={subjectFilter === subject.id}
                onClick={() => setSubjectFilter(subject.id)}
                style={{
                  borderColor: subjectFilter === subject.id ? 'var(--accent)' : undefined,
                  background: subjectFilter === subject.id ? 'var(--accent-wash)' : undefined,
                }}
              >
                <span
                  className="swatch"
                  aria-hidden="true"
                  style={{ background: seriesColor(subject.color_slot) }}
                />
                {subject.name}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="grid grid--3">
          <StatTile label="Gesamt" value={formatMinutes(data.minutes)} delta={deltaText} />
          <StatTile
            label="Schnitt pro Lerntag"
            value={formatMinutes(data.active > 0 ? Math.round(data.minutes / data.active) : 0, '–')}
            hint={`${data.active} von ${data.calendarDays} Tagen gelernt`}
          />
          <StatTile
            label="Tagesziel erreicht"
            value={`${data.streak.reachedInRange}×`}
            hint={
              data.streak.rescuedInRange > 0
                ? `davon ${data.streak.rescuedInRange} ausgeglichen`
                : data.calendarDays > 0
                  ? `${formatPercent(data.streak.reachedInRange / data.calendarDays)} der Tage`
                  : undefined
            }
          />
        </div>
      </div>

      <div className="card">
        <div className="card__head">
          <span className="card__title">
            Verlauf {data.granularity === 'day' ? 'pro Tag' : data.granularity === 'week' ? 'pro Woche' : 'pro Monat'}
          </span>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            aria-pressed={showTable}
            onClick={() => setShowTable((on) => !on)}
          >
            {showTable ? 'Diagramm' : 'Tabelle'}
          </button>
        </div>

        {showTable ? (
          <div className="scroll-x">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Zeitraum</th>
                  <th scope="col">Lernzeit</th>
                </tr>
              </thead>
              <tbody>
                {data.buckets.map((bucket, index) => (
                  <tr key={bucket.key}>
                    <th scope="row" style={{ borderBottom: '1px solid var(--grid)', textTransform: 'none', letterSpacing: 0, fontSize: '0.86rem', color: 'var(--ink)' }}>
                      {data.granularity === 'day' ? formatDateLong(bucket.key) : bucket.label}
                    </th>
                    <td className="num">
                      {formatMinutes(bucket.minutes, '–')}
                      {data.average?.[index] != null ? (
                        <span className="stat__hint" style={{ display: 'block' }}>
                          ⌀ {formatMinutes(Math.round(data.average[index] as number))}
                        </span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <DayTrend
            buckets={data.buckets}
            average={data.average}
            // Eine waagerechte Ziellinie stimmt nur, wenn alle Wochentage
            // dasselbe Ziel haben. Sonst zeigte sie für fünf von sieben
            // Tagen den falschen Wert — dann lieber keine.
            goal={
              data.granularity === 'day' && hasUniformGoal(store.settings.daily_goals)
                ? store.settings.daily_goals[0]!
                : null
            }
            titleFor={(bucket) =>
              data.granularity === 'day' ? formatDateLong(bucket.key) : bucket.label
            }
          />
        )}
      </div>

      <div className="card">
        <div className="card__head">
          <span className="tile tile--violet" aria-hidden="true"><Icon name="palette" size={17} /></span>
            <span className="card__title">Verteilung auf die Fächer</span>
          <span className="stat__hint">{formatMinutes(data.minutes)} gesamt</span>
        </div>
        <SegmentedBar segments={segments} total={data.minutes} />
        <div style={{ marginTop: 16 }}>
          <SubjectRanking stats={data.subjects} />
        </div>
      </div>

      <div className="card">
        <div className="card__head">
          <span className="tile tile--blue" aria-hidden="true"><Icon name="target" size={17} /></span>
            <span className="card__title">Prognose und Soll-Ist</span>
          <span className="badge">
            {data.forecast.goalMinutes <= 0
              ? 'kein Ziel'
              : data.forecast.onTrack
                ? 'im Plan'
                : 'hinter Plan'}
          </span>
        </div>
        {data.forecast.goalMinutes <= 0 ? (
          <p className="empty">Setze Wochenziele pro Fach, um eine Prognose zu bekommen.</p>
        ) : (
          <div className="grid grid--3">
            <StatTile
              label="Soll im Zeitraum"
              value={formatMinutes(data.forecast.goalMinutes)}
              hint={`${formatPercent(data.minutes / data.forecast.goalMinutes)} erreicht`}
            />
            <StatTile
              label="Noch offen"
              value={formatMinutes(data.forecast.remainingMinutes, 'geschafft')}
              hint={
                data.forecast.daysRemaining > 0 && data.forecast.remainingMinutes > 0
                  ? `${formatMinutes(data.forecast.perRemainingDay)} an jedem der ${data.forecast.daysRemaining} restlichen Tage`
                  : 'Zeitraum abgeschlossen'
              }
            />
            <StatTile
              label="Hochrechnung"
              value={formatMinutes(data.forecast.projected)}
              hint={`beim bisherigen Schnitt von ${formatMinutes(
                data.forecast.daysElapsed > 0 ? Math.round(data.minutes / data.forecast.daysElapsed) : 0,
              )} pro Tag`}
            />
          </div>
        )}
      </div>

      <div className="card">
        <div className="card__head">
          <span className="tile tile--orange" aria-hidden="true"><Icon name="flag" size={17} /></span>
            <span className="card__title">Rekorde</span>
          <span className="stat__hint">über alle Daten</span>
        </div>
        <div className="grid grid--3">
          <StatTile
            label="Bester Tag"
            value={formatMinutes(data.records.bestDay?.minutes ?? 0, '–')}
            hint={data.records.bestDay ? formatDateLong(data.records.bestDay.date) : 'noch keine Daten'}
          />
          <StatTile
            label="Beste Woche"
            value={formatMinutes(data.records.bestWeek?.minutes ?? 0, '–')}
            hint={
              data.records.bestWeek
                ? `ab ${formatDateShort(data.records.bestWeek.key)}`
                : 'noch keine Daten'
            }
          />
          <StatTile
            label="Längste Serie"
            value={`${data.records.bestStreak} ${data.records.bestStreak === 1 ? 'Tag' : 'Tage'}`}
            hint={`längste Session ${formatMinutes(data.records.longestSession, '–')}`}
          />
        </div>
      </div>

      <div className="card">
        <div className="card__head">
          <span className="tile tile--green" aria-hidden="true"><Icon name="chart" size={17} /></span>
            <span className="card__title">Kumuliert</span>
        </div>
        <div className="grid grid--3">
          <StatTile
            label={`Seit ${formatDateShort(earliest)}`}
            value={formatMinutes(sumMinutes(store.sessions))}
            hint={`${store.sessions.length} Einträge · ${Math.max(1, diffDays(earliest, today) + 1)} Tage`}
          />
          <StatTile
            label="Dieses Jahr"
            value={formatMinutes(
              sumMinutes(dailySeries(store.sessions, startOfYear(today), endOfYear(today))),
            )}
          />
          <StatTile
            label="Schnitt pro Woche"
            value={formatMinutes(
              Math.round(
                (sumMinutes(store.sessions) / Math.max(1, diffDays(earliest, today) + 1)) * 7,
              ),
            )}
            hint="über den gesamten Zeitraum"
          />
        </div>
      </div>
    </>
  )
}
