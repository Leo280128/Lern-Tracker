import { useMemo } from 'react'
import { useStore } from '../data/store'
import { StreakFlame } from '../charts/StreakFlame'
import { dueByTomorrow, dueLabel } from '../lib/tasks'
import { parseKey, todayKey } from '../lib/date'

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
  /** Länge der laufenden Serie. */
  streak: number
}

/** So viele Aufgaben passen in die Karte, ohne dass sie wächst. */
const LIMIT = 3

/**
 * Der heutige Tag und was bis morgen fällig ist — die Karte oben rechts auf
 * der Startseite. Die Aufgaben kommen aus dem Brett unter „To do“.
 */
export function DayPeek({ streak }: Props) {
  const store = useStore()
  const today = todayKey()
  const date = parseKey(today)
  const due = useMemo(() => dueByTomorrow(store.tasks, today), [store.tasks, today])

  return (
    <div className="card card--fill peek">
      <div className="peek__cols">
        <div className="peek__col">
          <p className="peek__label peek__label--now">{WEEKDAYS[date.getDay()]}</p>
          <p className="peek__day num">{date.getDate()}</p>
          <p className="peek__month">{MONTHS[date.getMonth()]}</p>
        </div>

        <div className="peek__col peek__col--next">
          <p className="peek__label">Bis morgen fällig</p>
          {due.length === 0 ? <p className="peek__empty">Nichts fällig.</p> : null}
          <div className="peek__list">
            {due.slice(0, LIMIT).map((task) => {
              const label = dueLabel(task.due, today)
              return (
                <a key={task.id} className={`peektask peektask--${label?.tone ?? 'calm'}`} href="#/aufgaben">
                  <span className="peektask__title">{task.title}</span>
                  <span className="peektask__when">{label?.text}</span>
                </a>
              )
            })}
          </div>
        </div>
      </div>

      <div className="peek__foot">
        <span className="peek__streak">
          <StreakFlame days={streak} size={34} />
          {streak === 1 ? '1 Tag in Folge' : `${streak} Tage in Folge`}
        </span>
        <span className="spacer" />
        {due.length > LIMIT ? (
          <a className="peek__more" href="#/aufgaben">
            +{due.length - LIMIT} weitere
          </a>
        ) : null}
      </div>
    </div>
  )
}
