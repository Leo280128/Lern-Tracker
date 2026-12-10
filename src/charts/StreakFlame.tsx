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
 * Sie ist das einzige warme Element auf einer Seite, die sonst nur Blau
 * kennt — zusammen mit dem Timer-Ring. Beides sind die Dinge, die gerade
 * laufen; alles, was bloß Daten zeigt, bleibt kühl.
 *
 * Die Kontur wird zwischen drei Fassungen hin- und hergeblendet, der
 * innere Kern mit einer anderen Dauer, der Schein dahinter mit einer
 * dritten — durch die ungleichen Perioden wiederholt sich das Flackern
 * nicht sichtbar.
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

  if (!alive) {
    return (
      <svg
        className="flame"
        width={size}
        height={size * 1.2}
        viewBox="0 0 100 120"
        role="img"
        aria-label="Keine laufende Serie"
      >
        <path className="flame__out" d={OUTER[0]} />
        <text className="flame__count num" x="50" y="97">
          {days}
        </text>
      </svg>
    )
  }

  return (
    <svg
      className="flame flame--alive"
      width={size}
      height={size * 1.2}
      viewBox="0 0 100 120"
      role="img"
      aria-label={`${days} Tage Serie`}
    >
      <defs>
        <linearGradient id={`flame-${id}`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#FFC94A" />
          <stop offset="0.45" stopColor="#FFA81C" />
          <stop offset="1" stopColor="#F2701A" />
        </linearGradient>
        <linearGradient id={`core-${id}`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#FFF6D2" />
          <stop offset="1" stopColor="#FFD24A" />
        </linearGradient>
      </defs>

      {/* Der Schein: dieselbe Kontur, weichgezeichnet, dahinter. Die
          Unschärfe wird einmal gerechnet, bewegt wird die Deckkraft. */}
      <path className="flame__glow" d={OUTER[0]} fill={`url(#flame-${id})`}>
        <animate attributeName="d" dur="1.7s" repeatCount="indefinite" values={seq(OUTER)} />
      </path>

      <path className="flame__body" d={OUTER[0]} fill={`url(#flame-${id})`}>
        <animate attributeName="d" dur="1.7s" repeatCount="indefinite" values={seq(OUTER)} />
      </path>

      <path className="flame__core" d={INNER[0]} fill={`url(#core-${id})`}>
        <animate attributeName="d" dur="1.1s" repeatCount="indefinite" values={seq(INNER)} />
      </path>

      <text className="flame__count flame__count--on num" x="50" y="97">
        {days}
      </text>
    </svg>
  )
}
