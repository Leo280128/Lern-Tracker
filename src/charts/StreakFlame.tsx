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
/* Die Silhouette folgt der klassischen Signet-Flamme: eine Spitze, die
   nach rechts kippt, links eine kleinere Zunge daneben, und unten kein
   voller Bauch, sondern ein Hohlraum — die Flamme steht auf zwei
   dünnen Sicheln, und in der Lücke dazwischen brennt die innere Zunge.
   Erst der Hohlraum macht aus dem Tropfen eine Flamme.

   Alle drei Fassungen haben dieselbe Zahl und Art von Segmenten; sonst
   könnte der Browser nicht zwischen ihnen überblenden. */
const OUTER = [
  'M56 5 C 69 26 86 46 86 71 C 86 97 78 111 65 117 C 74 102 76 78 61 60 C 53 51 45 53 39 62 C 24 80 26 102 35 117 C 22 111 14 97 14 71 C 14 50 23 42 30 33 C 33 45 40 49 44 41 C 49 30 54 17 56 5 Z',
  'M58 3 C 71 24 88 45 88 71 C 88 98 79 112 66 118 C 76 102 78 76 62 58 C 54 49 45 51 38 61 C 23 79 25 103 34 118 C 21 112 12 98 12 71 C 12 49 22 40 29 29 C 32 44 39 48 43 40 C 49 27 56 15 58 3 Z',
  'M54 8 C 67 29 84 48 84 71 C 84 96 77 110 64 116 C 72 102 74 80 60 63 C 52 54 46 56 40 64 C 26 81 28 101 36 116 C 24 110 16 96 16 71 C 16 52 24 45 31 37 C 34 48 41 52 45 44 C 50 33 53 19 54 8 Z',
]

const INNER = [
  'M49 62 C 54 76 63 83 63 96 C 63 108 57 114 50 114 C 43 114 37 108 37 96 C 37 87 41 83 44 74 C 46 83 48 72 49 62 Z',
  'M50 67 C 56 79 65 85 65 97 C 65 109 57 114 50 114 C 43 114 35 109 35 97 C 35 88 40 85 43 77 C 46 86 48 76 50 67 Z',
  'M49 58 C 53 74 61 81 61 95 C 61 107 57 114 50 114 C 43 114 39 107 39 95 C 39 85 42 79 45 70 C 46 80 48 69 49 58 Z',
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
        {/* Ausgegangen: nur die Kontur. Die innere Zunge gehört dazu,
            sonst bliebe ein leerer Ring übrig statt einer Flamme. */}
        <path className="flame__out" d={OUTER[0]} />
        <path className="flame__out" d={INNER[0]} />
        <text className="flame__count num" x="50" y="99">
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
        <linearGradient id={`flame-${id}`} x1="0.1" y1="1" x2="0.9" y2="0">
          <stop offset="0" stopColor="#FFC524" />
          <stop offset="0.48" stopColor="#FB8A18" />
          <stop offset="1" stopColor="#F04A1B" />
        </linearGradient>
        {/* Die innere Zunge trägt denselben Verlauf, nur eine Spur heller
            — in der Vorlage ist sie kein weißer Kern, sondern dieselbe
            Flamme eine Nummer kleiner. */}
        <linearGradient id={`core-${id}`} x1="0.1" y1="1" x2="0.9" y2="0">
          <stop offset="0" stopColor="#FFD64C" />
          <stop offset="1" stopColor="#FB7B16" />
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

      <text className="flame__count flame__count--on num" x="50" y="99">
        {days}
      </text>
    </svg>
  )
}
