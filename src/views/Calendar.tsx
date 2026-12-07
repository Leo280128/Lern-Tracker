import { useMemo, useState } from 'react'
import { useStore, type SessionInput } from '../data/store'
import { Heatmap } from '../charts/Heatmap'
import { SessionList } from '../components/SessionList'
import { SessionSheet } from '../components/SessionSheet'
import { StatTile } from '../components/StatTile'
import {
  endOfYear,
  formatDateLong,
  monthShort,
  parseKey,
  startOfYear,
  todayKey,
} from '../lib/date'
import { formatMinutes } from '../lib/format'
import { seriesColor } from '../lib/palette'
import { activeDays, dailySeries, goalStreak, sumMinutes } from '../lib/stats'
import type { Session } from '../data/types'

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

  const data = useMemo(() => {
    const from = startOfYear(`${year}-01-01`)
    const to = year === Number(today.slice(0, 4)) ? today : endOfYear(from)
    const points = dailySeries(scoped, from, to)

    const months = Array.from({ length: 12 }, (_, index) => ({
      label: monthShort(index),
      minutes: sumMinutes(points.filter((p) => parseKey(p.date).getMonth() === index)),
    }))

    return {
      from,
      to,
      points,
      total: sumMinutes(points),
      active: activeDays(points),
      best: months.reduce((a, b) => (b.minutes > a.minutes ? b : a), { label: '–', minutes: 0 }),
      streak: goalStreak(store.sessions, store.settings.daily_goal_minutes, today, { from, to }),
    }
  }, [scoped, year, today, store.sessions, store.settings.daily_goal_minutes])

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
          <span className="card__title">{year}</span>
          <span className="stat__hint">{formatMinutes(data.total)} gesamt</span>
        </div>
        <Heatmap points={data.points} onSelect={setSelected} />
      </div>

      <div className="card">
        <div className="grid grid--3">
          <StatTile
            label="Lerntage"
            value={`${data.active}`}
            hint={`von ${data.points.length} Tagen im Jahr`}
          />
          <StatTile label="Stärkster Monat" value={data.best.label} hint={formatMinutes(data.best.minutes)} />
          <StatTile
            label="Tagesziel erreicht"
            value={`${data.streak.reachedInRange}×`}
            hint={`Rekordserie ${data.streak.longest} Tage`}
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
