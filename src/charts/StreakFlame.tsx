interface Props {
  /** Länge der laufenden Serie. 0 lässt die Flamme ausgehen. */
  days: number
  size?: number
}

/**
 * Die Serie als Flamme, auf eine Linie heruntergebracht.
 *
 * Vorher war sie ein gelb-orangener Farbklecks mit Funkenflug — das einzige
 * Bild auf einer Seite voller Zahlen, und damit das Erste, worauf das Auge
 * fiel. Jetzt ist es eine einzelne Kontur in der Akzentfarbe, mit einem
 * Hauch Füllung dahinter und der Zahl darin.
 *
 * Bewegung bleibt, nur leiser: die Kontur zeichnet sich beim Laden einmal
 * selbst, danach wandert die Silhouette ganz langsam zwischen zwei
 * Fassungen — ein Flackern, das man eher spürt als sieht. Die beiden
 * Perioden sind ungleich, damit sich nichts sichtbar wiederholt.
 */
const SHAPES = [
  'M50 6 C 51 28 38 33 34 46 C 31 55 22 57 22 72 C 22 93 35 110 50 110 C 65 110 78 93 78 72 C 78 50 57 36 50 6 Z',
  'M50 10 C 54 30 37 36 33 48 C 30 57 21 59 21 73 C 21 94 35 110 50 110 C 65 110 79 94 79 73 C 79 51 55 38 50 10 Z',
  'M50 3 C 49 27 40 31 36 45 C 33 54 24 56 24 71 C 24 92 35 110 50 110 C 65 110 76 92 76 71 C 76 49 52 34 50 3 Z',
]

const seq = (paths: string[]) => `${paths.join(';')};${paths[0]}`

export function StreakFlame({ days, size = 92 }: Props) {
  const alive = days > 0

  return (
    <svg
      className={alive ? 'flame flame--alive' : 'flame'}
      width={size}
      height={size * 1.2}
      viewBox="0 0 100 120"
      role="img"
      aria-label={alive ? `${days} Tage Serie` : 'Keine laufende Serie'}
    >
      {/* pathLength normiert die Kontur auf 1 — dann braucht das Stylesheet
          die echte Länge des Pfades nicht zu kennen, um ihn zu zeichnen. */}
      <path className="flame__line" d={SHAPES[0]} pathLength={1}>
        {alive ? (
          <animate attributeName="d" dur="4.3s" repeatCount="indefinite" values={seq(SHAPES)} />
        ) : null}
      </path>

      <text className="flame__count num" x="50" y="88" textAnchor="middle">
        {days}
      </text>
    </svg>
  )
}
