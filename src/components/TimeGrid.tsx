import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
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

interface Props {
  /** Ein Tag für die Tagesansicht, sieben für die Woche. */
  days: ISODate[]
  byDay: Map<ISODate, CalEvent[]>
  today: ISODate
  selected: ISODate
  onSelect: (key: ISODate) => void
  onOpen: (event: CalEvent) => void
}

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

export function TimeGrid({ days, byDay, today, selected, onSelect, onOpen }: Props) {
  const scroll = useRef<HTMLDivElement | null>(null)
  const now = useNow()
  const first = days[0] ?? today

  const plans = days.map((key) => ({ key, plan: layoutDay(byDay.get(key) ?? []) }))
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
                  onClick={() => onOpen(event)}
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
            <div key={key} className="tgrid__col">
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
                    onClick={() => onOpen(slot.event)}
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
