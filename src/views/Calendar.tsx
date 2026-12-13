import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import { useStore } from '../data/store'
import { Icon } from '../components/Icon'
import { EventSheet } from '../components/EventSheet'
import {
  dayHint,
  eventsByDay,
  KIND_LABEL,
  monthGrid,
  sameMonth,
  timeLabel,
  upcoming,
} from '../lib/agenda'
import { addDays, addMonths, formatDateLong, parseKey, startOfMonth, todayKey } from '../lib/date'
import { formatMinutes } from '../lib/format'
import { seriesColor } from '../lib/palette'
import { sumMinutes } from '../lib/stats'
import type { CalEvent, ISODate } from '../data/types'

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']

const LEGEND = ['exam', 'deadline', 'lesson', 'other'] as const

function monthName(key: ISODate): string {
  return parseKey(key).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })
}

export function Calendar() {
  const store = useStore()
  const today = todayKey()
  const [month, setMonth] = useState(() => startOfMonth(today))
  const [selected, setSelected] = useState<ISODate>(today)
  const [sheet, setSheet] = useState<{ event?: CalEvent; date?: ISODate } | null>(null)
  // Nach einem Tastendruck wandert der Fokus auf den neuen Tag — aber erst,
  // wenn React das Raster des neuen Monats gezeichnet hat.
  const [chase, setChase] = useState(false)
  const grid = useRef<HTMLDivElement | null>(null)

  const byDay = useMemo(() => eventsByDay(store.events), [store.events])
  const days = useMemo(() => monthGrid(month), [month])
  const next = useMemo(() => upcoming(store.events, today, 5), [store.events, today])

  /** Minuten je Tag — der Kalender zeigt nebenbei, wo gelernt wurde. */
  const minutesByDay = useMemo(() => {
    const map = new Map<ISODate, number>()
    for (const session of store.sessions) {
      map.set(session.date, (map.get(session.date) ?? 0) + session.minutes)
    }
    return map
  }, [store.sessions])

  const goTo = (key: ISODate) => {
    setSelected(key)
    if (!sameMonth(key, month)) setMonth(startOfMonth(key))
  }

  useEffect(() => {
    if (!chase) return
    const id = window.requestAnimationFrame(() => {
      grid.current?.querySelector<HTMLButtonElement>(`[data-day="${selected}"]`)?.focus()
      setChase(false)
    })
    return () => window.cancelAnimationFrame(id)
  }, [chase, selected])

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const steps: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
    }
    const step = steps[event.key]
    if (step === undefined) return
    event.preventDefault()
    goTo(addDays(selected, step))
    setChase(true)
  }

  const dayEvents = byDay.get(selected) ?? []
  const dayMinutes = sumMinutes(store.sessions.filter((s) => s.date === selected))
  const inThisMonth = sameMonth(today, month)

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Kalender</h1>
          <p className="page-head__sub">Prüfungen, Abgaben und Termine</p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button
            type="button"
            className="btn"
            onClick={() => goTo(today)}
            disabled={selected === today && inThisMonth}
          >
            Heute
          </button>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => setSheet({ date: selected })}
          >
            <Icon name="plus" size={17} />
            Termin
          </button>
        </div>
      </div>

      <div className="cal">
        <div className="card cal__month">
          <div className="card__head">
            <div className="row" style={{ gap: 6 }}>
              <button
                type="button"
                className="btn btn--sm btn--icon"
                aria-label="Monat zurück"
                onClick={() => setMonth(addMonths(month, -1))}
              >
                <Icon name="arrowLeft" size={17} />
              </button>
              <button
                type="button"
                className="btn btn--sm btn--icon"
                aria-label="Monat vor"
                onClick={() => setMonth(addMonths(month, 1))}
              >
                <Icon name="arrowRight" size={17} />
              </button>
              <strong style={{ marginLeft: 4 }} aria-live="polite">
                {monthName(month)}
              </strong>
            </div>
            <span className="spacer" />
            {!inThisMonth ? (
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setMonth(startOfMonth(today))}
              >
                Zu diesem Monat
              </button>
            ) : null}
          </div>

          <div className="calgrid__week" aria-hidden="true">
            {WEEKDAYS.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>

          <div className="calgrid" ref={grid} onKeyDown={onKeyDown}>
            {days.map((key) => {
              const events = byDay.get(key) ?? []
              const outside = !sameMonth(key, month)
              const isToday = key === today
              const on = key === selected
              const minutes = minutesByDay.get(key) ?? 0
              return (
                <button
                  key={key}
                  type="button"
                  data-day={key}
                  tabIndex={on ? 0 : -1}
                  aria-pressed={on}
                  aria-label={`${formatDateLong(key)}${isToday ? ', heute' : ''}, ${
                    events.length === 0
                      ? 'keine Termine'
                      : `${events.length} ${events.length === 1 ? 'Termin' : 'Termine'}`
                  }`}
                  onClick={() => setSelected(key)}
                  onDoubleClick={() => setSheet({ date: key })}
                  className={[
                    'calday',
                    outside ? 'calday--outside' : '',
                    on ? 'calday--on' : '',
                    isToday ? 'calday--today' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <span className="calday__num num">{Number(key.slice(8))}</span>
                  {minutes > 0 ? (
                    <span
                      className="calday__learned"
                      aria-hidden="true"
                      title={formatMinutes(minutes)}
                    />
                  ) : null}
                  <span className="calday__events" aria-hidden="true">
                    {events.slice(0, 2).map((event) => (
                      <span key={event.id} className={`calchip calchip--${event.kind}`}>
                        {event.title}
                      </span>
                    ))}
                    {events.length > 2 ? (
                      <span className="calday__more">+{events.length - 2} weitere</span>
                    ) : null}
                  </span>
                  <span className="calday__dots" aria-hidden="true">
                    {events.slice(0, 4).map((event) => (
                      <span key={event.id} className={`caldot caldot--${event.kind}`} />
                    ))}
                  </span>
                </button>
              )
            })}
          </div>

          <div className="legend" style={{ marginTop: 14 }}>
            {LEGEND.map((kind) => (
              <span className="legend__item" key={kind}>
                <span className={`caldot caldot--${kind}`} aria-hidden="true" />
                {KIND_LABEL[kind]}
              </span>
            ))}
            <span className="spacer" />
            <span className="stat__hint calgrid__hint">
              Doppelklick auf einen Tag legt einen Termin an.
            </span>
          </div>
        </div>

        {/* Tag und Vorschau teilen sich eine Spalte, damit das hohe
            Monatsblatt daneben keine Lücke zwischen sie zieht. */}
        <div className="cal__side">
          <div className="card cal__day">
            <div className="card__head">
              <div>
                <span className="card__title">{dayHint(selected, today)}</span>
                <p className="stat__hint">{formatDateLong(selected)}</p>
              </div>
              <span className="spacer" />
              {dayMinutes > 0 ? (
                <span className="num badge">{formatMinutes(dayMinutes)}</span>
              ) : null}
            </div>

            {dayEvents.length > 0 ? (
              <ul className="agenda">
                {dayEvents.map((event) => {
                  const subject = event.subject_id
                    ? store.subjectById.get(event.subject_id)
                    : undefined
                  return (
                    <li key={event.id}>
                      <button
                        type="button"
                        className={`agenda__row agenda__row--${event.kind}`}
                        onClick={() => setSheet({ event })}
                      >
                        <span className="agenda__time num">{timeLabel(event)}</span>
                        <span className="agenda__body">
                          <span className="agenda__title">{event.title}</span>
                          <span className="agenda__meta">
                            {KIND_LABEL[event.kind]}
                            {subject ? (
                              <>
                                {' · '}
                                <span
                                  className="swatch"
                                  aria-hidden="true"
                                  style={{ background: seriesColor(subject.color_slot) }}
                                />
                                {subject.name}
                              </>
                            ) : null}
                            {event.location ? ` · ${event.location}` : ''}
                          </span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="empty">
                Nichts an diesem Tag.{' '}
                <button
                  type="button"
                  className="linkish"
                  onClick={() => setSheet({ date: selected })}
                >
                  Termin eintragen
                </button>
              </p>
            )}
          </div>

          <div className="card cal__next">
            <div className="card__head">
              <span className="card__title">Als Nächstes</span>
            </div>
            {next.length > 0 ? (
              <ul className="nextlist">
                {next.map((event) => (
                  <li key={event.id}>
                    <button type="button" className="nextlist__row" onClick={() => goTo(event.date)}>
                      <span className="nextlist__date">
                        <strong className="num">{Number(event.date.slice(8))}</strong>
                        <small>
                          {parseKey(event.date).toLocaleDateString('de-DE', { month: 'short' })}
                        </small>
                      </span>
                      <span className="nextlist__body">
                        <span className="nextlist__title">{event.title}</span>
                        <span className="stat__hint">
                          {dayHint(event.date, today)} · {timeLabel(event)}
                        </span>
                      </span>
                      <span className={`caldot caldot--${event.kind}`} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty">Keine Termine in der Zukunft.</p>
            )}
          </div>
        </div>
      </div>

      {sheet ? (
        <EventSheet event={sheet.event} initialDate={sheet.date} onClose={() => setSheet(null)} />
      ) : null}
    </>
  )
}
