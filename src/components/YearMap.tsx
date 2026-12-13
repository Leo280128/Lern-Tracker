import { useMemo, useState } from 'react'
import { useStore, type SessionInput } from '../data/store'
import { Heatmap } from '../charts/Heatmap'
import { SessionList } from './SessionList'
import { SessionSheet } from './SessionSheet'
import { StatTile } from './StatTile'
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
import { activeDays, dailySeries, goalForDate, goalStreak, sumMinutes } from '../lib/stats'
import type { SessionLike } from '../lib/stats'
import type { Session } from '../data/types'

/**
 * Kürzester Zeitraum, den die Fläche zeigt. Ohne Untergrenze schrumpft sie
 * am ersten Tag auf eine einzige Spalte zusammen.
 */
const MIN_WEEKS = 6

interface Props {
  /** Die gefilterten Einträge, laufender Timer schon eingerechnet. */
  counted: SessionLike[]
  /** Alle Einträge — die Serie fragt nach dem Tagesziel, nicht nach dem Fach. */
  countedAll: SessionLike[]
}

/**
 * Das Jahr als Fläche: ein Kästchen je Tag.
 *
 * Stand früher auf einer eigenen Seite. Die gehört jetzt dem Terminkalender,
 * und die Auswertung steht da, wo die anderen Auswertungen stehen.
 */
export function YearMap({ counted, countedAll }: Props) {
  const store = useStore()
  const today = todayKey()
  const [year, setYear] = useState(() => Number(today.slice(0, 4)))
  const [selected, setSelected] = useState<string | null>(null)
  const [sheet, setSheet] = useState<{ session?: Session; initial?: Partial<SessionInput> } | null>(
    null,
  )

  const years = useMemo(() => {
    const found = new Set(store.sessions.map((s) => Number(s.date.slice(0, 4))))
    found.add(Number(today.slice(0, 4)))
    return [...found].sort((a, b) => b - a)
  }, [store.sessions, today])

  const firstEntry = useMemo(
    () => (store.sessions.length ? store.sessions[store.sessions.length - 1]!.date : null),
    [store.sessions],
  )

  const data = useMemo(() => {
    const yearStart = startOfYear(`${year}-01-01`)
    const isCurrentYear = year === Number(today.slice(0, 4))
    const to = isCurrentYear ? today : endOfYear(yearStart)

    // Im laufenden Jahr beim ersten Eintrag beginnen statt am 1. Januar:
    // eine frisch eingerichtete App zeigte sonst zehn leere Monate.
    let from = yearStart
    if (isCurrentYear) {
      const begin = firstEntry && firstEntry >= yearStart ? firstEntry : today
      const earliest = startOfWeek(begin)
      const minimum = startOfWeek(addDays(today, -7 * (MIN_WEEKS - 1)))
      from = earliest < minimum ? earliest : minimum
      if (from < yearStart) from = yearStart
    }

    const points = dailySeries(counted, from, to)
    const months = Array.from({ length: 12 }, (_, index) => ({
      label: monthShort(index),
      minutes: sumMinutes(points.filter((p) => parseKey(p.date).getMonth() === index)),
    }))

    return {
      from,
      to,
      trimmed: from > yearStart,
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
      <div className="card">
        <div className="card__head">
          <div>
            <span className="card__title">Das Jahr als Fläche</span>
            <p className="stat__hint">
              {data.trimmed ? `seit ${formatDateShort(data.from)}` : year} ·{' '}
              {formatMinutes(data.total)} gesamt
            </p>
          </div>
          <span className="spacer" />
          {years.length > 1 ? (
            <div className="segmented" role="group" aria-label="Jahr">
              {years.map((item) => (
                <button
                  key={item}
                  type="button"
                  className="segmented__btn num"
                  aria-pressed={year === item}
                  onClick={() => {
                    setYear(item)
                    setSelected(null)
                  }}
                >
                  {item}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <Heatmap points={data.points} onSelect={setSelected} />

        <div className="grid grid--3 grid--split" style={{ marginTop: 18 }}>
          <StatTile
            label="Lerntage"
            value={`${data.active}`}
            hint={`von ${data.points.length} Tagen ${data.trimmed ? 'im Zeitraum' : 'im Jahr'}`}
          />
          <StatTile
            label="Stärkster Monat"
            value={data.best.label}
            hint={formatMinutes(data.best.minutes)}
          />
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

        {selected ? (
          <div className="yearmap__day">
            <div className="card__head">
              <span className="card__title">{formatDateLong(selected)}</span>
              <span className="spacer" />
              <button
                type="button"
                className="btn btn--sm"
                onClick={() => setSheet({ initial: { date: selected } })}
              >
                + Eintrag
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setSelected(null)}
              >
                Schließen
              </button>
            </div>
            <SessionList
              sessions={daySessions}
              subjectById={store.subjectById}
              onEdit={(session) => setSheet({ session })}
              emptyText="An diesem Tag ist nichts eingetragen."
            />
          </div>
        ) : (
          <p className="stat__hint" style={{ marginTop: 12 }}>
            Tag antippen, um die Einträge zu sehen.
          </p>
        )}
      </div>

      {sheet ? (
        <SessionSheet session={sheet.session} initial={sheet.initial} onClose={() => setSheet(null)} />
      ) : null}
    </>
  )
}
