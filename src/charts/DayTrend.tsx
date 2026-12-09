import { useId, useMemo } from 'react'
import { formatMinutes } from '../lib/format'
import { barPath, minuteAxis, tickLabel } from './scale'
import { Tooltip, useTooltip } from './Tooltip'
import { useSize } from './useSize'

export interface TrendBucket {
  key: string
  label: string
  minutes: number
  /** Tag liegt noch vor uns — wird leer, aber sichtbar gezeichnet. */
  future?: boolean
}

interface Props {
  buckets: TrendBucket[]
  /** Gleitender Durchschnitt, gleiche Länge wie `buckets`; null = noch kein Fenster. */
  average?: (number | null)[]
  averageLabel?: string
  /** Waagerechte Schwelle, z. B. das Tagesziel. */
  goal?: number | null
  goalLabel?: string
  /** Vollständige Bezeichnung für den Tooltip. */
  titleFor?: (bucket: TrendBucket, index: number) => string
}

const PAD_LEFT = 38
const PAD_RIGHT = 10
const PAD_TOP = 16
const PLOT_H = 148
const AXIS_H = 20
const MAX_BAR = 24
const GAP = 2

export function DayTrend({
  buckets,
  average,
  averageLabel = '7-Tage-Schnitt',
  goal,
  goalLabel = 'Tagesziel',
  titleFor,
}: Props) {
  const id = useId().replace(/:/g, '')
  const { ref, width } = useSize<HTMLDivElement>()
  const { tip, show, hide } = useTooltip()

  const plotW = Math.max(60, width - PAD_LEFT - PAD_RIGHT)
  const height = PAD_TOP + PLOT_H + AXIS_H

  const peak = useMemo(() => Math.max(0, ...buckets.map((b) => b.minutes)), [buckets])
  const axis = useMemo(() => minuteAxis(Math.max(peak, goal ?? 0)), [peak, goal])

  const band = buckets.length > 0 ? plotW / buckets.length : plotW
  const barW = Math.max(3, Math.min(MAX_BAR, band - GAP))
  const y = (minutes: number) => PAD_TOP + PLOT_H - (minutes / axis.max) * PLOT_H

  // Nur der Spitzenwert wird direkt beschriftet — eine Zahl an jedem Balken liest niemand.
  const peakIndex = buckets.findIndex((b) => b.minutes === peak && peak > 0)
  const hasAverage = Boolean(average?.some((v) => v != null))

  const linePoints = (average ?? [])
    .map((value, index) =>
      value == null ? null : [PAD_LEFT + band * index + band / 2, y(value)] as const,
    )
    .filter((p): p is readonly [number, number] => p !== null)

  const labelEvery = Math.max(1, Math.ceil(buckets.length / Math.max(4, Math.floor(plotW / 42))))

  return (
    <div ref={ref}>
      <Tooltip state={tip} />
      <svg
        className="chart"
        width={width}
        height={height}
        viewBox={`0 0 ${Math.max(width, 1)} ${height}`}
        role="img"
        aria-label={`Lernzeit pro Eintrag, Höchstwert ${formatMinutes(peak)}`}
      >
        <defs>
          <linearGradient id={`bar-${id}`} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="var(--series-1)" stopOpacity="0.72" />
            <stop offset="100%" stopColor="var(--series-1)" />
          </linearGradient>
        </defs>

        {axis.ticks.map((tick) => (
          <g key={tick}>
            <line
              className="chart__grid"
              x1={PAD_LEFT}
              x2={PAD_LEFT + plotW}
              y1={y(tick)}
              y2={y(tick)}
            />
            <text x={PAD_LEFT - 7} y={y(tick) + 3.5} textAnchor="end" className="num">
              {tickLabel(tick, axis.max)}
            </text>
          </g>
        ))}

        {goal != null && goal > 0 && goal <= axis.max ? (
          <g>
            <line className="chart__goal" x1={PAD_LEFT} x2={PAD_LEFT + plotW} y1={y(goal)} y2={y(goal)} />
            <text x={PAD_LEFT + plotW} y={y(goal) - 5} textAnchor="end">
              {goalLabel}
            </text>
          </g>
        ) : null}

        {buckets.map((bucket, index) => {
          const x = PAD_LEFT + band * index + (band - barW) / 2
          const barH = (bucket.minutes / axis.max) * PLOT_H
          // Ein Tag, der noch kommt, bekommt eine leere Marke statt eines
          // Balkens — so bleibt die Woche vollständig, ohne Null zu behaupten.
          if (bucket.minutes <= 0 && bucket.future) {
            return (
              <path
                key={bucket.key}
                className="chart__track"
                d={barPath(x, PAD_TOP + PLOT_H - 3, barW, 3)}
              />
            )
          }
          return (
            <path
              key={bucket.key}
              d={barPath(x, y(bucket.minutes), barW, barH)}
              style={{ fill: `url(#bar-${id})` }}
            />
          )
        })}

        {hasAverage && linePoints.length > 1 ? (
          <polyline
            points={linePoints.map(([px, py]) => `${px},${py}`).join(' ')}
            fill="none"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
            style={{ stroke: 'var(--series-2)' }}
          />
        ) : null}

        {peakIndex >= 0 && buckets[peakIndex] ? (
          <text
            className="chart__value num"
            x={PAD_LEFT + band * peakIndex + band / 2}
            y={y(peak) - 6}
            textAnchor="middle"
          >
            {formatMinutes(peak)}
          </text>
        ) : null}

        {buckets.map((bucket, index) =>
          index % labelEvery === 0 ? (
            <text
              key={`l-${bucket.key}`}
              x={PAD_LEFT + band * index + band / 2}
              y={PAD_TOP + PLOT_H + 14}
              textAnchor="middle"
              style={bucket.future ? { fill: 'var(--ink-muted)', opacity: 0.7 } : undefined}
            >
              {bucket.label}
            </text>
          ) : null,
        )}

        <line
          className="chart__axis"
          x1={PAD_LEFT}
          x2={PAD_LEFT + plotW}
          y1={PAD_TOP + PLOT_H}
          y2={PAD_TOP + PLOT_H}
        />

        {buckets.map((bucket, index) => {
          const title = titleFor ? titleFor(bucket, index) : bucket.label
          const avg = average?.[index] ?? null
          const rows = [
            {
              label: 'Gelernt',
              value: bucket.future && bucket.minutes <= 0 ? 'steht noch aus' : formatMinutes(bucket.minutes),
              color: 'var(--series-1)',
            },
            ...(avg != null
              ? [{ label: averageLabel, value: formatMinutes(Math.round(avg)), color: 'var(--series-2)' }]
              : []),
          ]
          const reveal = () =>
            show({ x: PAD_LEFT + band * index + band / 2, y: PAD_TOP, title, rows })
          return (
            <rect
              key={`h-${bucket.key}`}
              className="chart__hit"
              x={PAD_LEFT + band * index}
              y={PAD_TOP}
              width={Math.max(band, 24)}
              height={PLOT_H}
              tabIndex={0}
              role="button"
              aria-label={`${title}: ${formatMinutes(bucket.minutes)}`}
              onPointerEnter={reveal}
              onPointerMove={reveal}
              onPointerLeave={hide}
              onFocus={reveal}
              onBlur={hide}
            />
          )
        })}
      </svg>

      <div className="legend">
        <span className="legend__item">
          <span className="swatch" aria-hidden="true" style={{ background: 'var(--series-1)' }} />
          Lernzeit
        </span>
        {hasAverage ? (
          <span className="legend__item">
            <span
              aria-hidden="true"
              style={{ width: 14, height: 2, borderRadius: 2, background: 'var(--series-2)' }}
            />
            {averageLabel}
          </span>
        ) : null}
      </div>
    </div>
  )
}
