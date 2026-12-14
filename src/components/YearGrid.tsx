import { monthGrid, sameMonth } from '../lib/agenda'
import { parseKey } from '../lib/date'
import type { CalEvent, ISODate } from '../data/types'

/*
 * Das Jahr auf einem Blatt: zwölf kleine Monate, nur Zahlen.
 *
 * Angefasst wird hier der Monat, nicht der Tag — in einem Raster dieser
 * Größe trifft kein Finger eine einzelne Zahl, und zu sagen hätte sie
 * auch nichts. Tage mit Terminen sind getönt, damit man sieht, wo im
 * Jahr etwas los ist.
 */

const WEEKDAYS = ['M', 'D', 'M', 'D', 'F', 'S', 'S']

interface Props {
  /** Die zwölf Monatsersten. */
  months: ISODate[]
  byDay: Map<ISODate, CalEvent[]>
  today: ISODate
  onOpenMonth: (first: ISODate) => void
}

export function YearGrid({ months, byDay, today, onOpenMonth }: Props) {
  return (
    <div className="year">
      {months.map((first) => (
        <div key={first} className="year__month">
          <button
            type="button"
            className="year__name"
            onClick={() => onOpenMonth(first)}
            aria-label={`${parseKey(first).toLocaleDateString('de-DE', { month: 'long' })} öffnen`}
          >
            {parseKey(first).toLocaleDateString('de-DE', { month: 'long' })}
          </button>

          <div className="year__week" aria-hidden="true">
            {WEEKDAYS.map((day, index) => (
              <span key={index}>{day}</span>
            ))}
          </div>

          <div className="year__days">
            {monthGrid(first).map((key) =>
              sameMonth(key, first) ? (
                <span
                  key={key}
                  className={[
                    'year__day',
                    key === today ? 'year__day--today' : '',
                    (byDay.get(key)?.length ?? 0) > 0 ? 'year__day--busy' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  {Number(key.slice(8))}
                </span>
              ) : (
                <span key={key} />
              ),
            )}
          </div>
        </div>
      ))}
    </div>
  )
}
