import { useMemo, useState } from 'react'
import { useStore, type SessionInput } from '../data/store'
import { Heatmap } from '../charts/Heatmap'
import { SessionList } from '../components/SessionList'
import { SessionSheet } from '../components/SessionSheet'
import { StatTile } from '../components/StatTile'
import {
  addDays,
  endOfYear,
  formatDateLong,
  formatDateShort,
  monthShort,
  parseKey,
  startOfWeek,
  startOfYear,
  todayKey,
} from '../lib/date'
import { formatMinutes } from '../lib/format'
import { seriesColor } from '../lib/palette'
import {
  activeDays,
  dailySeries,
  goalForDate,
  goalStreak,
  sumMinutes,
  withRunning,
} from '../lib/stats'
import type { Session } from '../data/types'

/**
 * Kürzester Zeitraum, den die Leiste zeigt. Ohne Untergrenze schrumpft sie
 * am ersten Tag auf eine einzige Spalte zusammen.
 */
const MIN_WEEKS = 6

export function Calendar() {
  const store = useStore()
  const today = todayKey()
  const [year, setYear] = useState(() => Number(today.slice(0, 4)))
  const [subjectFilter, setSubjectFilter] = useState<string | 'all'>('all')
  const [selected, setSelected] = useState<string | null>(null)
  const [sheet, setSheet] = useState<{ session?: Session; initial?: Partial<SessionInput> } | null>(null)

  const years = useMemo(() => {
    const found = new Set(store.sessions.map((s) => Number(s.date.slice(0, 4))))
    found.add(Number(today.slice(0, 4)))
    return [...found].sort((a, b) => b - a)
  }, [store.sessions, today])

  const scoped = useMemo(
    () =>
      subjectFilter === 'all'
        ? store.sessions
        : store.sessions.filter((s) => s.subject_id === subjectFilter),
    [store.sessions, subjectFilter],
  )

  // Der laufende Timer zählt mit — beim Fachfilter nur, wenn er zu dem
  // gefilterten Fach gehört. Die Liste des gewählten Tages bleibt davon
  // unberührt: ein laufender Block ist kein Eintrag.
  const running = store.running
  const runningScoped =
    running && (subjectFilter === 'all' || running.subject_id === subjectFilter) ? running : null
  const counted = useMemo(() => withRunning(scoped, runningScoped), [scoped, runningScoped])
  const countedAll = useMemo(() => withRunning(store.sessions, running), [store.sessions, running])

  // Der erste Eintrag überhaupt — bewusst über alle Fächer, nicht über die
  // gefilterten. Sonst verschöbe ein Fachfilter die Zeitachse, und zwei
  // Fächer ließen sich nicht mehr vergleichen.
  const firstEntry = useMemo(
    () => (store.sessions.length ? store.sessions[store.sessions.length - 1]!.date : null),
    [store.sessions],
  )

  const data = useMemo(() => {
    const yearStart = startOfYear(`${year}-01-01`)
    const isCurrentYear = year === Number(today.slice(0, 4))
    const to = isCurrentYear ? today : endOfYear(yearStart)

    // Im laufenden Jahr beim ersten Eintrag beginnen statt am 1. Januar:
    // eine frisch eingerichtete App zeigte sonst zehn leere Monate. Reicht
    // die Geschichte weiter zurück als dieses Jahr, bleibt es beim 1. Januar.
    let from = yearStart
    if (isCurrentYear) {
      const begin = firstEntry && firstEntry >= yearStart ? firstEntry : today
      const earliest = startOfWeek(begin)
      const minimum = startOfWeek(addDays(today, -7 * (MIN_WEEKS - 1)))
      from = earliest < minimum ? earliest : minimum
      if (from < yearStart) from = yearStart
    }

    const trimmed = from > yearStart
    const points = dailySeries(counted, from, to)

    const months = Array.from({ length: 12 }, (_, index) => ({
      label: monthShort(index),
      minutes: sumMinutes(points.filter((p) => parseKey(p.date).getMonth() === index)),
    }))

    return {
      from,
      to,
      trimmed,
      points,
      total: sumMinutes(points),
      active: activeDays(points),
      best: months.reduce((a, b) => (b.minutes > a.minutes ? b : a), { label: '–', minutes: 0 }),
      streak: goalStreak(
        countedAll,
        (date) => goalForDate(store.settings.daily_goals, date),
        today,
        { from, to },
      ),
    }
  }, [counted, countedAll, year, today, firstEntry, store.settings.daily_goals])

  const daySessions = selected ? store.sessions.filter((s) => s.date === selected) : []

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Kalender</h1>
          <p className="page-head__sub">Jedes Kästchen ist ein Tag</p>
        </div>
      </div>

      <div className="card">
        <div className="row row--wrap" style={{ gap: 10 }}>
          <div className="segmented" role="group" aria-label="Jahr">
            {years.map((item) => (
              <button
                key={item}
                type="button"
                className="segmented__btn num"
                aria-pressed={year === item}
                onClick={() => setYear(item)}
              >
                {item}
              </button>
            ))}
          </div>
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
        <div className="card__head">
          <span className="card__title">
            {data.trimmed ? `seit ${formatDateShort(data.from)}` : year}
          </span>
          <span className="stat__hint">{formatMinutes(data.total)} gesamt</span>
        </div>
        <Heatmap points={data.points} onSelect={setSelected} />
      </div>

      <div className="card">
        <div className="grid grid--3">
          <StatTile
            label="Lerntage"
            value={`${data.active}`}
            hint={`von ${data.points.length} Tagen ${data.trimmed ? 'im Zeitraum' : 'im Jahr'}`}
          />
          <StatTile label="Stärkster Monat" value={data.best.label} hint={formatMinutes(data.best.minutes)} />
          <StatTile
            label="Tagesziel erreicht"
            value={`${data.streak.reachedInRange}×`}
            hint={
              data.streak.rescuedInRange > 0
                ? `${data.streak.rescuedInRange} davon ausgeglichen · Rekord ${data.streak.longest} Tage`
                : `Rekordserie ${data.streak.longest} Tage`
            }
          />
        </div>
      </div>

      {selected ? (
        <div className="card">
          <div className="card__head">
            <span className="card__title">{formatDateLong(selected)}</span>
            <div className="row" style={{ gap: 6 }}>
              <button
                type="button"
                className="btn btn--sm"
                onClick={() => setSheet({ initial: { date: selected } })}
              >
                + Eintrag
              </button>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setSelected(null)}>
                Schließen
              </button>
            </div>
          </div>
          <SessionList
            sessions={daySessions}
            subjectById={store.subjectById}
            onEdit={(session) => setSheet({ session })}
            emptyText="An diesem Tag ist nichts eingetragen."
          />
        </div>
      ) : (
        <p className="stat__hint" style={{ textAlign: 'center' }}>
          Tag antippen, um die Einträge zu sehen.
        </p>
      )}

      {sheet ? (
        <SessionSheet session={sheet.session} initial={sheet.initial} onClose={() => setSheet(null)} />
      ) : null}
    </>
  )
}
