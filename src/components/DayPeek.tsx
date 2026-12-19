import { useMemo } from 'react'
import { useStore } from '../data/store'
import { StreakFlame } from '../charts/StreakFlame'
import { WeatherBadge } from './WeatherBadge'
import { eventsByDay, KIND_LABEL, timeLabel } from '../lib/agenda'
import { addDays, parseKey, todayKey } from '../lib/date'
import type { CalEvent } from '../data/types'

const WEEKDAYS = [
  'Sonntag',
  'Montag',
  'Dienstag',
  'Mittwoch',
  'Donnerstag',
  'Freitag',
  'Samstag',
]

const MONTHS = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
]

interface Props {
  /** Aktuelle Uhrzeit — kommt von außen, damit nur eine Uhr tickt. */
  now: Date
  /** Länge der laufenden Serie. */
  streak: number
}

/**
 * Was heute und morgen ansteht — die Karte oben rechts auf der Startseite.
 *
 * Links der heutige Tag mit allem, was noch kommt, rechts der morgige.
 * Die Termine stammen aus dem Kalender dieser App; ein späterer Abgleich
 * mit einem fremden Kalender füllt dieselbe Liste.
 */
export function DayPeek({ now, streak }: Props) {
  const store = useStore()
  const today = todayKey()
  const tomorrow = addDays(today, 1)

  const byDay = useMemo(() => eventsByDay(store.events), [store.events])
  const date = parseKey(today)

  const todayEvents = byDay.get(today) ?? []
  const tomorrowEvents = byDay.get(tomorrow) ?? []

  // Was heute schon vorbei ist, muss nicht mehr vorn stehen — aber ganz
  // verschwinden soll es auch nicht, sonst wirkt ein voller Tag abends leer.
  const clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  const past = (event: CalEvent) => (event.end_time ?? event.start_time ?? '23:59') < clock

  const dueSoon = store.tasks.filter(
    (task) => task.status !== 'done' && task.due !== null && task.due <= tomorrow,
  ).length

  return (
    <div className="card card--fill peek">
      <div className="peek__cols">
        <div className="peek__col">
          {/* Das Wetter steht rechts neben dem Datum, wo die Spalte leer war. */}
          <div className="peek__head">
            <div className="peek__date">
              <p className="peek__label peek__label--now">{WEEKDAYS[date.getDay()]}</p>
              <p className="peek__day num">{date.getDate()}</p>
              <p className="peek__month">{MONTHS[date.getMonth()]}</p>
            </div>
            <WeatherBadge />
          </div>
          <EventList events={todayEvents} past={past} empty="Heute nichts im Kalender." />
        </div>

        <div className="peek__col peek__col--next">
          <p className="peek__label">Morgen</p>
          <EventList events={tomorrowEvents} empty="Morgen nichts im Kalender." />
        </div>
      </div>

      <div className="peek__foot">
        <span className="peek__streak">
          <StreakFlame days={streak} size={34} />
          {streak === 1 ? '1 Tag in Folge' : `${streak} Tage in Folge`}
        </span>
        <span className="spacer" />
        {dueSoon > 0 ? (
          <a className="peek__due" href="#/aufgaben">
            {dueSoon === 1 ? '1 Aufgabe fällig' : `${dueSoon} Aufgaben fällig`}
          </a>
        ) : (
          <span className="stat__hint">Nichts fällig</span>
        )}
      </div>
    </div>
  )
}

interface ListProps {
  events: CalEvent[]
  past?: (event: CalEvent) => boolean
  empty: string
}

function EventList({ events, past, empty }: ListProps) {
  if (events.length === 0) return <p className="peek__empty">{empty}</p>
  return (
    <div className="peek__list">
      {events.slice(0, 4).map((event) => (
        <a
          key={event.id}
          className={`peekev peekev--${event.kind}${past?.(event) ? ' peekev--past' : ''}`}
          href="#/kalender"
          title={KIND_LABEL[event.kind]}
        >
          <span className="peekev__bar" aria-hidden="true" />
          <span className="peekev__body">
            <span className="peekev__title">{event.title}</span>
            <span className="peekev__time num">{timeLabel(event)}</span>
          </span>
        </a>
      ))}
      {events.length > 4 ? (
        <span className="peek__empty">+{events.length - 4} weitere</span>
      ) : null}
    </div>
  )
}
