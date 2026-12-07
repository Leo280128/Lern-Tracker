import { useId } from 'react'
import { formatMinutes } from '../lib/format'
import { weekdayShort } from '../lib/date'
import type { DayPoint } from '../lib/stats'
import { Tooltip, useTooltip } from './Tooltip'
import { useSize } from './useSize'

interface Props {
  points: DayPoint[]
  /** Tagesziel — bestimmt die volle Höhe der Spur. */
  goal: number
  today?: string
}

const TOP = 18
const HEIGHT = 124
const LABEL_H = 22
const BAR_W = 10
const RADIUS = 5

/**
 * Sieben senkrechte Füllstandsanzeigen, eine je Wochentag. Die helle Spur
 * zeigt das Tagesziel, die gefüllte Säule die erreichte Zeit — deshalb sind
 * hier auch runde Enden ehrlich: der Maßstab ist immer sichtbar.
 */
export function WeekBars({ points, goal, today }: Props) {
  const id = useId().replace(/:/g, '')
  const { ref, width } = useSize<HTMLDivElement>()
  const { tip, show, hide } = useTooltip()

  const scale = Math.max(goal, ...points.map((p) => p.minutes), 1)
  const band = points.length > 0 ? width / points.length : width
  const peak = Math.max(0, ...points.map((p) => p.minutes))
  // Nur den ersten Spitzentag beschriften, sonst stapeln sich Labels.
  const firstPeak = points.findIndex((p) => p.minutes === peak)

  return (
    <div ref={ref}>
      <Tooltip state={tip} />
      <svg
        className="chart"
        width={width}
        height={TOP + HEIGHT + LABEL_H}
        viewBox={`0 0 ${Math.max(width, 1)} ${TOP + HEIGHT + LABEL_H}`}
        role="img"
        aria-label={`Lernzeit je Wochentag, Höchstwert ${formatMinutes(peak)}`}
      >
        <defs>
          <linearGradient id={`week-${id}`} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.55" />
            <stop offset="100%" stopColor="var(--accent)" />
          </linearGradient>
        </defs>

        {points.map((point, index) => {
          const x = band * index + (band - BAR_W) / 2
          const filled = Math.min(1, point.minutes / scale)
          const barH = Math.max(point.minutes > 0 ? BAR_W : 0, filled * HEIGHT)
          const isToday = point.date === today
          const reveal = () =>
            show({
              x: band * index + band / 2,
              y: 10,
              title: weekdayShort(point.date),
              rows: [{ label: 'Gelernt', value: formatMinutes(point.minutes, 'nichts'), color: 'var(--accent)' }],
            })

          return (
            <g key={point.date}>
              <rect
                className="chart__track"
                x={x}
                y={TOP}
                width={BAR_W}
                height={HEIGHT}
                rx={RADIUS}
              />
              {barH > 0 ? (
                <rect
                  x={x}
                  y={TOP + HEIGHT - barH}
                  width={BAR_W}
                  height={barH}
                  rx={RADIUS}
                  fill={`url(#week-${id})`}
                />
              ) : null}

              {point.minutes === peak && peak > 0 && index === firstPeak ? (
                <text
                  className="chart__value num"
                  x={band * index + band / 2}
                  y={TOP + HEIGHT - barH - 6}
                  textAnchor="middle"
                >
                  {formatMinutes(peak)}
                </text>
              ) : null}

              <text
                x={band * index + band / 2}
                y={TOP + HEIGHT + 15}
                textAnchor="middle"
                style={{
                  fill: isToday ? 'var(--ink)' : 'var(--ink-2)',
                  fontWeight: isToday ? 700 : 500,
                }}
              >
                {weekdayShort(point.date)}
              </text>

              <rect
                className="chart__hit"
                x={band * index}
                y={0}
                width={Math.max(band, 24)}
                height={TOP + HEIGHT + LABEL_H}
                tabIndex={0}
                role="button"
                aria-label={`${weekdayShort(point.date)}: ${formatMinutes(point.minutes, 'nichts gelernt')}`}
                onPointerEnter={reveal}
                onPointerLeave={hide}
                onFocus={reveal}
                onBlur={hide}
              />
            </g>
          )
        })}
      </svg>
    </div>
  )
}
