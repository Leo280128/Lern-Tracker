import type { CSSProperties } from 'react'
import { stagger } from '../lib/motion'
import { useEffect, useMemo } from 'react'
import { formatDateLong } from '../lib/date'
import { addDays, diffDays, monthShort, parseKey, startOfWeek } from '../lib/date'
import { formatMinutes } from '../lib/format'
import { HEATMAP_STEPS, heatLevel, heatmapColor } from '../lib/palette'
import type { DayPoint } from '../lib/stats'
import { Tooltip, useTooltip } from './Tooltip'
import { useSize } from './useSize'

interface Props {
  points: DayPoint[]
  onSelect?: (date: string) => void
  /** Bezugswert für die Farbstufen; Standard ist der stärkste Tag. */
  scaleMax?: number
}

/**
 * Kästchengröße. Bei einem langen Zeitraum die kompakte Stufe, bei einem
 * kurzen wachsen die Kästchen bis STEP_MAX mit — sonst steht in einer neu
 * eingerichteten App ein fingerbreiter Streifen in einer breiten Karte.
 */
const STEP_MIN = 14
const STEP_MAX = 26
const CELL_GAP = 3
const GUTTER = 24
const WEEKDAY_LABELS = ['Mo', '', 'Mi', '', 'Fr', '', 'So']

export function Heatmap({ points, onSelect, scaleMax }: Props) {
  const { tip, show, hide } = useTooltip()
  const { ref: scroller, width: available } = useSize<HTMLDivElement>(320)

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

  const fitted = Math.floor((available - GUTTER) / model.weeks)
  const step = Math.max(STEP_MIN, Math.min(STEP_MAX, fitted))
  const cell = step - CELL_GAP

  // Beschriftung und die Ränder, die sie trägt, wachsen mit den Kästchen:
  // 9-px-Text neben 23-px-Feldern liest sich nicht mehr.
  const font = Math.max(9, Math.min(12, Math.round(step * 0.45)))
  const gutter = GUTTER + (font - 9) * 1.5
  const head = font + 8

  const width = gutter + model.weeks * step
  const height = head + 7 * step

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
            <text
              key={`${month.label}-${month.column}`}
              x={gutter + month.column * step}
              y={font}
              style={{ fontSize: font }}
            >
              {month.label}
            </text>
          ))}

          {WEEKDAY_LABELS.map((label, row) =>
            label ? (
              <text key={row} x={0} y={head + row * step + cell - 1.5} style={{ fontSize: font }}>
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
              const x = gutter + column * step
              const y = head + row * step
              const reveal = () =>
                show({
                  x: x + cell / 2,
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
                  width={cell}
                  height={cell}
                  style={
                    {
                      fill: heatmapColor(level),
                      cursor: onSelect ? 'pointer' : 'default',
                      animationDelay: stagger(column, model.weeks),
                    } as CSSProperties
                  }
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
