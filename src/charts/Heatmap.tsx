import { useEffect, useMemo, useRef } from 'react'
import { formatDateLong } from '../lib/date'
import { addDays, diffDays, monthShort, parseKey, startOfWeek } from '../lib/date'
import { formatMinutes } from '../lib/format'
import { HEATMAP_STEPS, heatLevel, heatmapColor } from '../lib/palette'
import type { DayPoint } from '../lib/stats'
import { Tooltip, useTooltip } from './Tooltip'

interface Props {
  points: DayPoint[]
  onSelect?: (date: string) => void
  /** Bezugswert für die Farbstufen; Standard ist der stärkste Tag. */
  scaleMax?: number
}

const CELL = 11
const STEP = 14
const GUTTER = 24
const HEAD = 16
const WEEKDAY_LABELS = ['Mo', '', 'Mi', '', 'Fr', '', 'So']

export function Heatmap({ points, onSelect, scaleMax }: Props) {
  const { tip, show, hide } = useTooltip()
  const scroller = useRef<HTMLDivElement | null>(null)

  const model = useMemo(() => {
    if (points.length === 0) return null
    const first = points[0]!.date
    const last = points[points.length - 1]!.date
    const gridStart = startOfWeek(first)
    const weeks = Math.floor(diffDays(gridStart, last) / 7) + 1
    const byDate = new Map(points.map((p) => [p.date, p.minutes]))
    const max = scaleMax ?? Math.max(1, ...points.map((p) => p.minutes))

    const months: { label: string; column: number }[] = []
    for (let column = 0; column < weeks; column++) {
      const weekStart = addDays(gridStart, column * 7)
      const monthIndex = parseKey(weekStart).getMonth()
      const dayOfMonth = Number(weekStart.slice(8))
      // Monatsbeschriftung an der Spalte, in der der Monat beginnt.
      if (column === 0 || dayOfMonth <= 7) {
        const label = monthShort(monthIndex)
        if (months[months.length - 1]?.label !== label) months.push({ label, column })
      }
    }

    return { gridStart, weeks, byDate, max, first, last, months }
  }, [points, scaleMax])

  // Bei schmalem Fenster ans Ende scrollen: die jüngsten Wochen sind die,
  // die man sehen will.
  useEffect(() => {
    const node = scroller.current
    if (node) node.scrollLeft = node.scrollWidth
  }, [model?.weeks, model?.last])

  if (!model) return <p className="empty">Keine Daten im Zeitraum.</p>

  const width = GUTTER + model.weeks * STEP
  const height = HEAD + 7 * STEP

  return (
    <div>
      <Tooltip state={tip} />
      <div className="scroll-x" ref={scroller}>
        <svg
          className="heatmap"
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Kalender der Lernzeiten, Farbintensität nach Minuten pro Tag"
        >
          {model.months.map((month) => (
            <text key={`${month.label}-${month.column}`} x={GUTTER + month.column * STEP} y={9} style={{ fontSize: 9 }}>
              {month.label}
            </text>
          ))}

          {WEEKDAY_LABELS.map((label, row) =>
            label ? (
              <text key={row} x={0} y={HEAD + row * STEP + CELL - 1.5} style={{ fontSize: 9 }}>
                {label}
              </text>
            ) : null,
          )}

          {Array.from({ length: model.weeks }, (_, column) =>
            Array.from({ length: 7 }, (_, row) => {
              const date = addDays(model.gridStart, column * 7 + row)
              if (date < model.first || date > model.last) return null
              const minutes = model.byDate.get(date) ?? 0
              const level = heatLevel(minutes, model.max)
              const x = GUTTER + column * STEP
              const y = HEAD + row * STEP
              const reveal = () =>
                show({
                  x: x + CELL / 2,
                  y,
                  title: formatDateLong(date),
                  rows: [{ label: 'Gelernt', value: formatMinutes(minutes, 'nichts') }],
                })
              return (
                <rect
                  key={date}
                  className="heatmap__cell"
                  x={x}
                  y={y}
                  width={CELL}
                  height={CELL}
                  style={{ fill: heatmapColor(level), cursor: onSelect ? 'pointer' : 'default' }}
                  tabIndex={0}
                  role="button"
                  aria-label={`${formatDateLong(date)}: ${formatMinutes(minutes, 'nichts gelernt')}`}
                  onPointerEnter={reveal}
                  onPointerLeave={hide}
                  onFocus={reveal}
                  onBlur={hide}
                  onClick={() => onSelect?.(date)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      onSelect?.(date)
                    }
                  }}
                />
              )
            }),
          )}
        </svg>
      </div>

      <div className="legend">
        <span className="heat-scale">
          wenig
          {Array.from({ length: HEATMAP_STEPS + 1 }, (_, level) => (
            <span
              key={level}
              className="heat-scale__box"
              aria-hidden="true"
              style={{ background: heatmapColor(level) }}
            />
          ))}
          viel
        </span>
        <span>bis {formatMinutes(model.max)} pro Tag</span>
      </div>
    </div>
  )
}
