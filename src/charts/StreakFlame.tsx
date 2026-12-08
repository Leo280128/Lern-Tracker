import { useId } from 'react'

interface Props {
  /** Länge der laufenden Serie. 0 lässt die Flamme ausgehen. */
  days: number
  size?: number
}

/**
 * Flamme für die Serie, als eigenes SVG statt als Lottie: ein Player wöge
 * mehr als die gesamte übrige App, und die soll offline starten.
 *
 * Die Kontur wird zwischen drei Fassungen hin- und hergeblendet, der innere
 * Kern mit einer anderen Dauer — durch die ungleichen Perioden wiederholt
 * sich das Flackern nicht sichtbar. Dazu steigen drei Funken auf.
 */
const OUTER = [
  'M50 6 C 58 30 78 40 78 66 C 78 92 66 112 50 112 C 34 112 22 92 22 66 C 22 46 32 40 38 24 C 42 40 46 44 50 34 Z',
  'M50 11 C 62 32 80 42 80 68 C 80 94 66 112 50 112 C 34 112 20 94 20 68 C 20 48 30 38 36 20 C 44 38 44 46 50 30 Z',
  'M50 3 C 56 28 76 38 76 63 C 76 90 66 112 50 112 C 34 112 24 90 24 63 C 24 44 34 42 41 27 C 40 42 48 46 50 37 Z',
]

const INNER = [
  'M50 52 C 56 65 65 72 65 85 C 65 99 58 107 50 107 C 42 107 35 99 35 85 C 35 75 41 70 44 59 C 46 70 48 73 50 63 Z',
  'M50 58 C 58 68 67 74 67 86 C 67 100 58 107 50 107 C 42 107 33 100 33 86 C 33 76 40 72 43 63 C 47 73 48 75 50 67 Z',
  'M50 48 C 55 63 63 70 63 84 C 63 98 58 107 50 107 C 42 107 37 98 37 84 C 37 74 42 68 45 56 C 46 68 49 72 50 60 Z',
]

const seq = (paths: string[]) => `${paths.join(';')};${paths[0]}`

export function StreakFlame({ days, size = 92 }: Props) {
  const id = useId().replace(/:/g, '')
  const alive = days > 0

  return (
    <svg
      className="flame"
      width={size}
      height={size * 1.2}
      viewBox="0 0 100 120"
      role="img"
      aria-label={alive ? `${days} Tage Serie` : 'Keine laufende Serie'}
    >
      <defs>
        <linearGradient id={`flame-${id}`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#FFCE00" />
          <stop offset="0.49" stopColor="#FFB400" />
          <stop offset="1" stopColor="#FF9A00" />
        </linearGradient>
        <linearGradient id={`core-${id}`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#FFF4C2" />
          <stop offset="1" stopColor="#FFCE00" />
        </linearGradient>
      </defs>

      {alive ? (
        <g className="flame__sparks">
          <circle cx="34" cy="78" r="3.5" style={{ animationDelay: '0s' }} />
          <circle cx="66" cy="84" r="3" style={{ animationDelay: '1.1s' }} />
          <circle cx="50" cy="90" r="2.5" style={{ animationDelay: '2.2s' }} />
        </g>
      ) : null}

      <path d={OUTER[0]} fill={alive ? `url(#flame-${id})` : 'var(--track)'}>
        {alive ? (
          <animate attributeName="d" dur="1.7s" repeatCount="indefinite" values={seq(OUTER)} />
        ) : null}
      </path>

      {alive ? (
        <path d={INNER[0]} fill={`url(#core-${id})`} opacity="0.85">
          <animate attributeName="d" dur="1.1s" repeatCount="indefinite" values={seq(INNER)} />
        </path>
      ) : null}

      <text
        className="flame__count num"
        x="50"
        y="97"
        textAnchor="middle"
        style={{ fill: alive ? '#3A2200' : 'var(--ink-2)' }}
      >
        {days}
      </text>
    </svg>
  )
}
