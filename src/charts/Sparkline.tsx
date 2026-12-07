import { useId } from 'react'
import type { DayPoint } from '../lib/stats'

interface Props {
  points: DayPoint[]
  width?: number
  height?: number
  /** Punkte auf der Linie zeigen — bei vielen Werten besser aus. */
  dots?: boolean
}

/**
 * Kleine Verlaufskurve ohne Achsen. Sie zeigt die Form der letzten Tage, nicht
 * ihre genauen Werte — die stehen daneben als Zahl und in der Statistik.
 */
export function Sparkline({ points, width = 260, height = 64, dots = true }: Props) {
  const id = useId().replace(/:/g, '')
  if (points.length < 2) return null

  const max = Math.max(1, ...points.map((p) => p.minutes))
  const step = width / (points.length - 1)
  const y = (minutes: number) => height - 6 - (minutes / max) * (height - 14)

  const coords = points.map((p, i) => [i * step, y(p.minutes)] as const)

  // Weiche Kurve über Mittelpunkte: ruhiger als eine Zickzack-Linie.
  const path = coords
    .map(([x, py], i) => {
      if (i === 0) return `M ${x} ${py}`
      const [px, ppy] = coords[i - 1]!
      const cx = (px + x) / 2
      return `C ${cx} ${ppy} ${cx} ${py} ${x} ${py}`
    })
    .join(' ')

  const area = `${path} L ${width} ${height} L 0 ${height} Z`
  const last = coords[coords.length - 1]!

  return (
    <svg
      width="100%"
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      role="img"
      aria-hidden="true"
      style={{ display: 'block', overflow: 'visible' }}
    >
      <defs>
        <linearGradient id={`spark-${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.55" />
          <stop offset="100%" stopColor="var(--accent)" />
        </linearGradient>
        <linearGradient id={`sparkfill-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.16" />
          <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
        </linearGradient>
      </defs>

      <path d={area} fill={`url(#sparkfill-${id})`} />
      <path
        d={path}
        fill="none"
        stroke={`url(#spark-${id})`}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />

      {dots
        ? coords.map(([x, py], i) =>
            points[i]!.minutes > 0 ? (
              <circle key={i} cx={x} cy={py} r={1.9} fill="var(--accent)" opacity={0.55} />
            ) : null,
          )
        : null}

      <circle cx={last[0]} cy={last[1]} r={3.4} fill="var(--accent)" stroke="var(--surface-solid)" strokeWidth={2} />
    </svg>
  )
}
