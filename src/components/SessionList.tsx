import type { CSSProperties } from 'react'
import { formatMinutes } from '../lib/format'
import { stagger } from '../lib/motion'
import { clockSpan, formatRelativeDay } from '../lib/date'
import { seriesColor } from '../lib/palette'
import type { Session, Subject } from '../data/types'

interface Props {
  sessions: Session[]
  subjectById: Map<string, Subject>
  onEdit: (session: Session) => void
  /** Datum je Zeile zeigen — in Tagesansichten überflüssig. */
  showDate?: boolean
  emptyText?: string
}

export function SessionList({
  sessions,
  subjectById,
  onEdit,
  showDate = false,
  emptyText = 'Noch nichts eingetragen.',
}: Props) {
  if (sessions.length === 0) return <p className="empty">{emptyText}</p>

  return (
    <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {sessions.map((session, index) => {
        const subject = subjectById.get(session.subject_id)
        const span = clockSpan(session.started_at, session.ended_at)
        return (
          <li
            key={session.id}
            className="row-in"
            style={
              {
                borderBottom: '1px solid var(--grid)',
                animationDelay: stagger(index, sessions.length, 260),
              } as CSSProperties
            }
          >
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => onEdit(session)}
              style={{
                width: '100%',
                justifyContent: 'flex-start',
                borderRadius: 0,
                padding: '10px 4px',
                textAlign: 'left',
                fontWeight: 400,
                color: 'var(--ink)',
              }}
            >
              <span
                className="swatch"
                aria-hidden="true"
                style={{
                  background: subject ? seriesColor(subject.color_slot) : 'var(--ink-muted)',
                  height: 26,
                  width: 4,
                  borderRadius: 2,
                }}
              />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ fontWeight: 650 }}>{subject?.name ?? 'Gelöschtes Fach'}</span>
                {session.topic ? (
                  <span style={{ color: 'var(--ink-2)' }}> · {session.topic}</span>
                ) : null}
                <span className="stat__hint" style={{ display: 'block' }}>
                  {showDate ? `${formatRelativeDay(session.date)} · ` : ''}
                  {span ? `${span} · ` : ''}
                  {session.focus != null ? `Fokus ${session.focus}/5` : 'ohne Bewertung'}
                  {session.source === 'timer' ? ' · Timer' : ''}
                  {session.note ? ` · ${session.note}` : ''}
                </span>
              </span>
              <span className="num" style={{ fontWeight: 650, whiteSpace: 'nowrap' }}>
                {formatMinutes(session.minutes)}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
