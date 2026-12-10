import type { CSSProperties } from 'react'
import { stagger } from '../lib/motion'
import { useId, useMemo } from 'react'
import { formatDateShort, parseKey, weekdayShort } from '../lib/date'
import { formatMinutes } from '../lib/format'
import { hasUniformGoal, type DayPoint } from '../lib/stats'
import { barPath } from './scale'
import { Tooltip, useTooltip } from './Tooltip'
import { useSize } from './useSize'

interface Props {
  points: DayPoint[]
  /** Tagesziel je Punkt, gleiche Reihenfolge wie `points`. */
  goals: number[]
  today?: string
}

const TOP = 22
const PLOT_H = 112
const LABEL_H = 34
const BAR_MAX = 22
const BAR_MIN = 6
const GAP = 10
const STUB = 3

/**
 * Verlauf der letzten Tage als Säulen statt als Kurve. Säulen sagen bei
 * Tageswerten die Wahrheit: jeder Tag ist ein eigener Wert, keine Strecke
 * zwischen zwei Tagen. Gezeichnet wird in echten Pixeln — die viewBox wird
 * nie gestreckt, deshalb bleiben Kreise rund und Text gleich groß.
 *
 * Erreichte Tage stehen in voller Akzentfarbe, verfehlte blass. Die
 * gestrichelte Linie ist das Tagesziel; sind die Ziele über die Woche
 * verschieden, bekommt jeder Tag seine eigene kurze Marke.
 */
export function TrendBars({ points, goals, today }: Props) {
  const id = useId().replace(/:/g, '')
  const { ref, width } = useSize<HTMLDivElement>()
  const { tip, show, hide } = useTooltip()

  const peak = useMemo(() => Math.max(0, ...points.map((p) => p.minutes)), [points])
  const goalPeak = useMemo(() => Math.max(0, ...goals), [goals])
  const uniformGoal = goals.length > 0 && hasUniformGoal(goals) ? goals[0]! : null

  // Etwas Luft über dem höchsten Wert, damit die Zahl darüber Platz hat.
  const scale = Math.max(peak, goalPeak, 1) * 1.12
  const band = points.length > 0 ? width / points.length : width
  const barW = Math.max(BAR_MIN, Math.min(BAR_MAX, band - GAP))
  const height = TOP + PLOT_H + LABEL_H
  const base = TOP + PLOT_H
  const y = (minutes: number) => base - (minutes / scale) * PLOT_H

  const firstPeak = points.findIndex((p) => p.minutes === peak)

  return (
    <div className="chart-wrap" ref={ref}>
      <Tooltip state={tip} />
      <svg
        className="chart"
        width={width}
        height={height}
        viewBox={`0 0 ${Math.max(width, 1)} ${height}`}
        role="img"
        aria-label={`Lernzeit der letzten ${points.length} Tage, Höchstwert ${formatMinutes(peak)}`}
      >
        <defs>
          <linearGradient id={`trend-${id}`} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.62" />
            <stop offset="100%" stopColor="var(--accent)" />
          </linearGradient>
        </defs>

        {uniformGoal != null && uniformGoal > 0 ? (
          <g>
            <line className="chart__goal" x1={0} x2={width} y1={y(uniformGoal)} y2={y(uniformGoal)} />
            <text x={0} y={y(uniformGoal) - 6} textAnchor="start">
              Tagesziel {formatMinutes(uniformGoal)}
            </text>
          </g>
        ) : null}

        {points.map((point, index) => {
          const x = band * index + (band - barW) / 2
          const dayGoal = goals[index] ?? 0
          const met = dayGoal > 0 && point.minutes >= dayGoal
          const isToday = point.date === today
          const barH = point.minutes > 0 ? Math.max(STUB, (point.minutes / scale) * PLOT_H) : 0
          const label = parseKey(point.date).getDate()

          const reveal = () =>
            show({
              x: band * index + band / 2,
              y: TOP,
              title: isToday ? 'Heute' : formatDateShort(point.date),
              rows: [
                { label: 'Gelernt', value: formatMinutes(point.minutes, 'nichts'), color: 'var(--accent)' },
                { label: 'Ziel', value: formatMinutes(dayGoal, 'keins') },
              ],
            })

          return (
            <g key={point.date}>
              {barH > 0 ? (
                <path
                  className="chart__rise"
                  style={{ animationDelay: stagger(index, points.length) } as CSSProperties}
                  d={barPath(x, base - barH, barW, barH)}
                  fill={met ? `url(#trend-${id})` : 'var(--accent)'}
                  fillOpacity={met ? 1 : 0.28}
                />
              ) : (
                <path d={barPath(x, base - STUB, barW, STUB)} className="chart__track" />
              )}

              {!uniformGoal && dayGoal > 0 && dayGoal <= scale ? (
                <line
                  className="chart__goal"
                  x1={x - 3}
                  x2={x + barW + 3}
                  y1={y(dayGoal)}
                  y2={y(dayGoal)}
                />
              ) : null}

              {index === firstPeak && peak > 0 ? (
                // Am Rand kippt die Zahl nach innen, sonst steht sie halb außerhalb der Karte.
                <text
                  className="chart__value num"
                  x={Math.min(Math.max(band * index + band / 2, 0), width)}
                  y={base - barH - 7}
                  textAnchor={
                    band * index + band / 2 > width - 34
                      ? 'end'
                      : band * index + band / 2 < 34
                        ? 'start'
                        : 'middle'
                  }
                >
                  {formatMinutes(peak)}
                </text>
              ) : null}

              <text
                x={band * index + band / 2}
                y={base + 16}
                textAnchor="middle"
                style={{
                  fill: isToday ? 'var(--ink)' : 'var(--ink-2)',
                  fontWeight: isToday ? 700 : 500,
                }}
              >
                {weekdayShort(point.date)}
              </text>
              <text
                className="num"
                x={band * index + band / 2}
                y={base + 28}
                textAnchor="middle"
                style={{ fill: 'var(--ink-muted)' }}
              >
                {label}.
              </text>

              <rect
                className="chart__hit"
                x={band * index}
                y={0}
                width={Math.max(band, 24)}
                height={height}
                tabIndex={0}
                role="button"
                aria-label={`${formatDateShort(point.date)}: ${formatMinutes(point.minutes, 'nichts gelernt')}`}
                onPointerEnter={reveal}
                onPointerMove={reveal}
                onPointerLeave={hide}
                onFocus={reveal}
                onBlur={hide}
              />
            </g>
          )
        })}

        <line className="chart__axis" x1={0} x2={width} y1={base} y2={base} />
      </svg>
    </div>
  )
}
