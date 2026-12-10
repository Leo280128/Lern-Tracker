import type { CSSProperties } from 'react'
import { formatMinutes } from '../lib/format'
import { stagger } from '../lib/motion'
import { weekdayShort } from '../lib/date'
import type { ISODate } from '../data/types'

export interface StackSegment {
  id: string
  name: string
  minutes: number
  color: string
}

export interface StackDay {
  date: ISODate
  total: number
  goal: number
  /** Fächer dieses Tages, bereits in Anzeigereihenfolge. */
  segments: StackSegment[]
}

interface Props {
  days: StackDay[]
  selected: ISODate
  today: ISODate
  onSelect: (date: ISODate) => void
}

/** Lücke zwischen zwei Fachblöcken, in Pixeln. */
const GAP = 2
/** Mindesthöhe, damit auch zehn Minuten noch ein sichtbarer Block sind. */
const MIN_BLOCK = 7

/**
 * Die Woche als sieben Säulen: Höhe ist die Zeit, die Farbflächen sind die
 * Fächer. Anders als eine Tabelle zeigt sie den Verlauf, ohne dass man
 * Zahlen vergleichen muss — und die leeren Tage kosten keine Zeile.
 *
 * Jede Säule ist eine Schaltfläche: antippen wählt den Tag, eingetragen wird
 * darunter im Tagesblatt. Alle Säulen teilen eine Skala, sonst ließen sich
 * die Tage nicht mehr vergleichen.
 */
export function WeekStack({ days, selected, today, onSelect }: Props) {
  const scale = Math.max(1, ...days.map((day) => Math.max(day.total, day.goal)))

  return (
    <div className="skyline" role="group" aria-label="Woche nach Tagen">
      {days.map((day, index) => {
        // Blöcke von unten stapeln; `offset` ist die schon belegte Höhe.
        let offset = 0
        const blocks = day.segments
          .filter((segment) => segment.minutes > 0)
          .map((segment) => {
            const bottom = (offset / scale) * 100
            offset += segment.minutes
            return { segment, bottom, size: (segment.minutes / scale) * 100 }
          })

        const classes = ['skyline__day']
        if (day.date === selected) classes.push('skyline__day--on')
        if (day.date === today) classes.push('skyline__day--today')
        if (day.date > today) classes.push('skyline__day--ahead')

        return (
          <button
            key={day.date}
            type="button"
            className={classes.join(' ')}
            aria-pressed={day.date === selected}
            onClick={() => onSelect(day.date)}
            aria-label={`${weekdayShort(day.date)} ${Number(day.date.slice(8))}.: ${formatMinutes(day.total, 'nichts eingetragen')}`}
          >
            <span className="skyline__value num" aria-hidden="true">
              {day.total > 0 ? day.total : ''}
            </span>

            <span className="skyline__track">
              {/* Das Tagesziel steht als Kerbe neben der Säule, nicht als
                  Linie darüber: quer über einer gefüllten Fläche verschwindet
                  jede Farbe, die auf dem leeren Teil noch sichtbar wäre. */}
              {day.goal > 0 && day.goal <= scale ? (
                <span
                  className="skyline__goal"
                  aria-hidden="true"
                  style={{ bottom: `${(day.goal / scale) * 100}%` }}
                />
              ) : null}
              {blocks.map(({ segment, bottom, size }) => (
                <span
                  key={segment.id}
                  className="skyline__block"
                  aria-hidden="true"
                  style={
                    {
                      bottom: `${bottom}%`,
                      height: `calc(${size}% - ${GAP}px)`,
                      minHeight: MIN_BLOCK,
                      background: segment.color,
                      animationDelay: stagger(index, days.length),
                    } as CSSProperties
                  }
                />
              ))}
            </span>

            <span className="skyline__name" aria-hidden="true">
              {weekdayShort(day.date)}
            </span>
            <span className="skyline__date num" aria-hidden="true">
              {day.date.slice(8)}
            </span>
          </button>
        )
      })}
    </div>
  )
}
