import { useMemo, useState } from 'react'
import { useStore, type SessionInput } from '../data/store'
import { SessionList } from '../components/SessionList'
import { SessionSheet } from '../components/SessionSheet'
import {
  addDays,
  endOfWeek,
  formatDateShort,
  isoWeek,
  rangeKeys,
  startOfWeek,
  todayKey,
  weekdayShort,
} from '../lib/date'
import { formatMinutes } from '../lib/format'
import { seriesColor } from '../lib/palette'
import { sumMinutes } from '../lib/stats'
import type { Session } from '../data/types'
import { Icon } from '../components/Icon'

export function Log() {
  const store = useStore()
  const today = todayKey()
  const [weekStart, setWeekStart] = useState(() => startOfWeek(today))
  const [sheet, setSheet] = useState<{ session?: Session; initial?: Partial<SessionInput> } | null>(null)

  const days = useMemo(() => rangeKeys(weekStart, endOfWeek(weekStart)), [weekStart])

  const grid = useMemo(() => {
    const weekSessions = store.sessions.filter(
      (s) => s.date >= weekStart && s.date <= endOfWeek(weekStart),
    )
    const cells = new Map<string, Session[]>()
    for (const session of weekSessions) {
      const key = `${session.subject_id}|${session.date}`
      const list = cells.get(key)
      if (list) list.push(session)
      else cells.set(key, [session])
    }
    return { weekSessions, cells }
  }, [store.sessions, weekStart])

  // Archivierte Fächer werden gezeigt, wenn in dieser Woche noch Zeit darauf liegt.
  const rows = useMemo(() => {
    const active = new Set(store.subjects.map((s) => s.id))
    const extra = store.allSubjects.filter(
      (s) => !active.has(s.id) && grid.weekSessions.some((x) => x.subject_id === s.id),
    )
    return [...store.subjects, ...extra]
  }, [store.subjects, store.allSubjects, grid.weekSessions])

  const openCell = (subjectId: string, date: string) => {
    const existing = grid.cells.get(`${subjectId}|${date}`) ?? []
    if (existing.length === 1 && existing[0]) setSheet({ session: existing[0] })
    else setSheet({ initial: { subject_id: subjectId, date } })
  }

  const { week } = isoWeek(weekStart)
  const weekTotal = sumMinutes(grid.weekSessions)

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Eintragen</h1>
          <p className="page-head__sub">Zeiten nachtragen und korrigieren</p>
        </div>
        <button type="button" className="btn btn--primary" onClick={() => setSheet({})}>
          + Eintrag
        </button>
      </div>

      <div className="card">
        <div className="card__head">
          <div className="row" style={{ gap: 6 }}>
            <button
              type="button"
              className="btn btn--sm"
              onClick={() => setWeekStart(addDays(weekStart, -7))}
              aria-label="Woche zurück"
            >
              ←
            </button>
            <button
              type="button"
              className="btn btn--sm"
              onClick={() => setWeekStart(addDays(weekStart, 7))}
              aria-label="Woche vor"
              disabled={weekStart >= startOfWeek(today)}
            >
              →
            </button>
            <strong style={{ marginLeft: 4 }}>KW {week}</strong>
            <span className="stat__hint">
              {formatDateShort(weekStart)} – {formatDateShort(endOfWeek(weekStart))}
            </span>
          </div>
          {weekStart !== startOfWeek(today) ? (
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => setWeekStart(startOfWeek(today))}
            >
              Diese Woche
            </button>
          ) : (
            <span className="num badge">{formatMinutes(weekTotal)}</span>
          )}
        </div>

        <div className="scroll-x">
          <table className="weekgrid">
            <caption className="visually-hidden">
              Lernminuten je Fach und Tag in Kalenderwoche {week}
            </caption>
            <thead>
              <tr>
                <th scope="col" className="weekgrid__subject">
                  Fach
                </th>
                {days.map((day) => (
                  <th scope="col" key={day}>
                    {weekdayShort(day)}
                    <span className="weekgrid__dots num">{day.slice(8)}</span>
                  </th>
                ))}
                <th scope="col" style={{ textAlign: 'right' }}>
                  Summe
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((subject) => {
                const rowTotal = sumMinutes(
                  grid.weekSessions.filter((s) => s.subject_id === subject.id),
                )
                return (
                  <tr key={subject.id}>
                    <th scope="row" className="weekgrid__subject">
                      <span className="row" style={{ gap: 6 }}>
                        <span
                          className="swatch"
                          aria-hidden="true"
                          style={{ background: seriesColor(subject.color_slot) }}
                        />
                        {subject.name}
                      </span>
                    </th>
                    {days.map((day) => {
                      const sessions = grid.cells.get(`${subject.id}|${day}`) ?? []
                      const minutes = sumMinutes(sessions)
                      return (
                        <td key={day} style={{ textAlign: 'center' }}>
                          <button
                            type="button"
                            className={[
                              'weekgrid__cell',
                              minutes > 0 ? 'weekgrid__cell--filled' : '',
                              day === today ? 'weekgrid__cell--today' : '',
                            ]
                              .filter(Boolean)
                              .join(' ')}
                            onClick={() => openCell(subject.id, day)}
                            aria-label={`${subject.name}, ${weekdayShort(day)} ${formatDateShort(day)}: ${formatMinutes(minutes, 'nichts')}`}
                          >
                            {minutes > 0 ? minutes : '·'}
                            {sessions.length > 1 ? (
                              <span className="weekgrid__dots">{sessions.length} Einträge</span>
                            ) : null}
                          </button>
                        </td>
                      )
                    })}
                    <td className="weekgrid__total">{formatMinutes(rowTotal, '–')}</td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" className="weekgrid__subject">
                  Tag
                </th>
                {days.map((day) => (
                  <td key={day}>
                    {sumMinutes(grid.weekSessions.filter((s) => s.date === day)) || '·'}
                  </td>
                ))}
                <td className="weekgrid__total">{formatMinutes(weekTotal, '–')}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="stat__hint" style={{ marginTop: 10 }}>
          Zahlen in Minuten. Zelle antippen, um einzutragen oder zu ändern.
        </p>
      </div>

      <div className="card">
        <div className="card__head">
          <span className="tile tile--green" aria-hidden="true"><Icon name="list" size={17} /></span>
            <span className="card__title">Einträge dieser Woche</span>
          <span className="stat__hint">{grid.weekSessions.length}</span>
        </div>
        <SessionList
          sessions={grid.weekSessions}
          subjectById={store.subjectById}
          onEdit={(session) => setSheet({ session })}
          showDate
          emptyText="In dieser Woche ist nichts eingetragen."
        />
      </div>

      {sheet ? (
        <SessionSheet session={sheet.session} initial={sheet.initial} onClose={() => setSheet(null)} />
      ) : null}
    </>
  )
}
