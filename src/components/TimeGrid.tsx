import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react'
import { KIND_LABEL, layoutDay, timeLabel } from '../lib/agenda'
import { formatDateLong, parseKey } from '../lib/date'
import type { CalEvent, ISODate } from '../data/types'

/*
 * Das Zeitraster für Tag und Woche.
 *
 * Eine Spalte je Tag, darin die Termine an ihrer Uhrzeit. Ganztägiges
 * steht in einer eigenen Zeile darüber: Es hat keine Stelle in der
 * Leiste, an die es gehörte, und ein Band über die vollen 24 Stunden
 * würde alles andere zudecken.
 *
 * Gerechnet wird in Prozent des Tages, nicht in Pixeln — so trägt die
 * Höhe einer Stunde allein das CSS, und das Raster passt sich dem
 * Fenster an, ohne dass hier etwas nachgerechnet werden müsste.
 */

const DAY = 24 * 60

/** Die Stundenbeschriftungen; die Null bleibt leer, sie läge halb über dem Rand. */
const HOURS = Array.from({ length: 24 }, (_, i) => i)

/** Wie lange gedrückt werden muss, bis ein Termin entsteht. */
const PRESS_MS = 420
/** Wie weit der Finger dabei wandern darf, in Pixeln. */
const PRESS_SLACK = 8
/** Auf diese Schrittweite rastet der Beginn ein. */
const SNAP = 15

export interface Draft {
  date: ISODate
  from: number
  to: number
}

interface Props {
  /** Ein Tag für die Tagesansicht, sieben für die Woche. */
  days: ISODate[]
  byDay: Map<ISODate, CalEvent[]>
  today: ISODate
  selected: ISODate
  /** Der Termin, der gerade angelegt wird — als Vorschau im Raster. */
  draft: Draft | null
  onSelect: (key: ISODate) => void
  onOpen: (event: CalEvent, anchor: DOMRect) => void
  /** Langer Druck auf eine freie Stelle. */
  onCreate: (draft: Draft, anchor: DOMRect) => void
}

/** 'HH:MM' aus Minuten ab Mitternacht. */
function hhmm(minutes: number): string {
  const m = Math.max(0, Math.min(24 * 60 - 1, Math.round(minutes)))
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

export { hhmm }

/** Tickt minütlich, damit die Linie der laufenden Stunde nicht einfriert. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(id)
  }, [])
  return now
}

const percent = (minutes: number) => `${(minutes / DAY) * 100}%`

export function TimeGrid({ days, byDay, today, selected, draft, onSelect, onOpen, onCreate }: Props) {
  const scroll = useRef<HTMLDivElement | null>(null)
  const now = useNow()
  const first = days[0] ?? today

  const plans = days.map((key) => ({ key, plan: layoutDay(byDay.get(key) ?? []) }))

  /* Der lange Druck auf eine freie Stelle legt dort einen Termin an.
     Abgebrochen wird er, sobald der Finger wandert, loslässt oder das
     Raster unter ihm wegrollt — sonst entstünde beim Scrollen jedes Mal
     ein Termin. */
  const press = useRef<{ timer: number; x: number; y: number } | null>(null)

  const cancelPress = () => {
    if (!press.current) return
    window.clearTimeout(press.current.timer)
    press.current = null
  }

  useEffect(() => cancelPress, [])

  const startPress = (key: ISODate) => (event: ReactPointerEvent<HTMLDivElement>) => {
    // Nur auf der freien Fläche; auf einem Termin liegt ein Knopf.
    if (event.target !== event.currentTarget) return
    cancelPress()
    const column = event.currentTarget
    const { clientX, clientY } = event
    const timer = window.setTimeout(() => {
      press.current = null
      const box = column.getBoundingClientRect()
      if (box.height === 0) return
      const raw = ((clientY - box.top) / box.height) * DAY
      const from = Math.max(0, Math.min(DAY - SNAP, Math.round(raw / SNAP) * SNAP))
      onCreate(
        { date: key, from, to: Math.min(DAY, from + 60) },
        new DOMRect(clientX - 1, clientY - 1, 2, 2),
      )
    }, PRESS_MS)
    press.current = { timer, x: clientX, y: clientY }
  }

  const movePress = (event: ReactPointerEvent<HTMLDivElement>) => {
    const held = press.current
    if (!held) return
    if (
      Math.abs(event.clientX - held.x) > PRESS_SLACK ||
      Math.abs(event.clientY - held.y) > PRESS_SLACK
    ) {
      cancelPress()
    }
  }
  const hasAllDay = plans.some((entry) => entry.plan.allDay.length > 0)

  // Beim Öffnen und bei jedem Sprung dorthin rollen, wo der Tag
  // anfängt: zum ersten Termin, sonst zu sieben Uhr. Die Nacht steht
  // trotzdem im Raster, man muss nur nicht daran vorbei.
  const earliest = Math.min(
    ...plans.flatMap((entry) => entry.plan.slots.map((slot) => slot.from)),
    7 * 60,
  )
  useEffect(() => {
    const box = scroll.current
    if (!box) return
    const body = box.firstElementChild
    if (!(body instanceof HTMLElement)) return
    box.scrollTop = Math.max(0, (earliest / DAY) * body.offsetHeight - 24)
  }, [first, earliest])

  return (
    <div
      className={days.length === 1 ? 'tgrid tgrid--single' : 'tgrid'}
      style={{ '--days': days.length } as CSSProperties}
    >
      <div className="tgrid__head">
        <span className="tgrid__corner" aria-hidden="true" />
        {days.map((key) => {
          const date = parseKey(key)
          return (
            <button
              key={key}
              type="button"
              className={[
                'tgrid__dayhead',
                key === selected ? 'tgrid__dayhead--on' : '',
                key === today ? 'tgrid__dayhead--today' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              aria-pressed={key === selected}
              aria-label={formatDateLong(key)}
              onClick={() => onSelect(key)}
            >
              <span className="tgrid__dayname">
                {date.toLocaleDateString('de-DE', { weekday: 'short' })}
              </span>
              <span className="tgrid__daynum num">{Number(key.slice(8))}</span>
            </button>
          )
        })}
      </div>

      {hasAllDay ? (
        <div className="tgrid__allday">
          <span className="tgrid__railLabel">Ganztägig</span>
          {plans.map(({ key, plan }) => (
            <div key={key} className="tgrid__alldayCell">
              {plan.allDay.map((event) => (
                <button
                  key={event.id}
                  type="button"
                  className={`calchip calchip--${event.kind}`}
                  onClick={(e) => onOpen(event, e.currentTarget.getBoundingClientRect())}
                >
                  {event.title}
                </button>
              ))}
            </div>
          ))}
        </div>
      ) : null}

      <div className="tgrid__scroll" ref={scroll}>
        <div className="tgrid__body">
          <div className="tgrid__rail" aria-hidden="true">
            {HOURS.map((hour) => (
              <span key={hour} className="tgrid__hour">
                {hour === 0 ? '' : `${String(hour).padStart(2, '0')}:00`}
              </span>
            ))}
          </div>

          {plans.map(({ key, plan }) => (
            <div
              key={key}
              className="tgrid__col"
              onPointerDown={startPress(key)}
              onPointerMove={movePress}
              onPointerUp={cancelPress}
              onPointerCancel={cancelPress}
              onContextMenu={(e) => e.preventDefault()}
            >
              {plan.slots.map((slot) => {
                const width = 100 / slot.columns
                return (
                  <button
                    key={slot.event.id}
                    type="button"
                    className={`tevent tevent--${slot.event.kind}`}
                    style={{
                      top: percent(slot.from),
                      height: percent(slot.to - slot.from),
                      // Ein Pixel Luft auf jeder Seite, damit zwei
                      // Nachbarn nicht zu einem Block verschmelzen.
                      left: `calc(${slot.column * width}% + 1px)`,
                      width: `calc(${width}% - 2px)`,
                    }}
                    onClick={(e) => onOpen(slot.event, e.currentTarget.getBoundingClientRect())}
                    title={`${slot.event.title} · ${timeLabel(slot.event)}`}
                  >
                    <span className="tevent__title">{slot.event.title}</span>
                    {/* Unter einer Dreiviertelstunde bleibt nur Platz
                        für den Titel; die Zeit steht dann im Tooltip
                        und im Eintragsblatt. */}
                    {slot.to - slot.from >= 45 ? (
                      <span className="tevent__time num">{timeLabel(slot.event)}</span>
                    ) : null}
                    <span className="visually-hidden">{KIND_LABEL[slot.event.kind]}</span>
                  </button>
                )
              })}

              {draft && draft.date === key ? (
                <span
                  className="tevent tevent--draft"
                  aria-hidden="true"
                  style={{
                    top: percent(draft.from),
                    height: percent(draft.to - draft.from),
                    left: '1px',
                    width: 'calc(100% - 2px)',
                  }}
                >
                  <span className="tevent__title">Neuer Termin</span>
                  <span className="tevent__time num">
                    {hhmm(draft.from)} – {hhmm(draft.to)}
                  </span>
                </span>
              ) : null}

              {key === today ? (
                <span
                  className="tgrid__now"
                  aria-hidden="true"
                  style={{ top: percent(now.getHours() * 60 + now.getMinutes()) }}
                >
                  <span className="tgrid__nowLabel num">{clock(now)}</span>
                </span>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function clock(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}
