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
 * Die Form steht still. Was sich bewegt, ist die Glut darin: weiche
 * Lichtballen steigen durch die Flamme auf, werden dabei heller und
 * verlöschen oben wieder, und darunter verschiebt sich der Grundverlauf
 * langsam. Ein gerader Streifen, der stur durchwandert, sähe nach
 * poliertem Blech aus; was wabern soll, braucht mehrere Bewegungen mit
 * verschiedenen Dauern, die sich überlagern und nie gleich aussehen.
 */

/* Die Silhouette folgt der klassischen Signet-Flamme: eine Spitze, die
   nach rechts kippt, links eine kleinere Zunge daneben, und unten kein
   voller Bauch, sondern ein Hohlraum — die Flamme steht auf zwei
   dünnen Sicheln, und in der Lücke dazwischen brennt die innere Zunge.
   Erst der Hohlraum macht aus dem Tropfen eine Flamme. */
const OUTER =
  'M56 5 C 69 26 86 46 86 71 C 86 97 78 111 65 117 C 74 102 76 78 61 60 C 53 51 45 53 39 62 C 24 80 26 102 35 117 C 22 111 14 97 14 71 C 14 50 23 42 30 33 C 33 45 40 49 44 41 C 49 30 54 17 56 5 Z'

const INNER =
  'M49 62 C 54 76 63 83 63 96 C 63 108 57 114 50 114 C 43 114 37 108 37 96 C 37 87 41 83 44 74 C 46 83 48 72 49 62 Z'

/** Ein aufsteigender Lichtballen.
 *
 *  `cx`/`cy` sind Werteketten, keine Gerade von unten nach oben: der
 *  Ballen schlängelt sich seitlich, während er steigt — daher das
 *  Wabern. Die Deckkraft geht dabei von null auf `peak` und zurück auf
 *  null, so braucht er keinen Rückweg, der zu sehen wäre. `begin` ist
 *  negativ, damit die Ballen schon mitten in ihrer Bewegung stehen,
 *  wenn die Seite aufgeht, statt alle gemeinsam unten zu starten. */
interface Blob {
  rx: number
  ry: number
  cx: string
  cy: string
  peak: number
  dur: string
  begin: string
  cool?: boolean
}

const BLOBS: Blob[] = [
  { rx: 17, ry: 25, cx: '42;51;39;54;58', cy: '112;90;68;44;22', peak: 1, dur: '4.3s', begin: '0s' },
  { rx: 13, ry: 19, cx: '58;49;59;45;44', cy: '116;94;71;48;28', peak: 0.9, dur: '5.9s', begin: '-2.5s' },
  { rx: 10, ry: 15, cx: '48;55;45;53;53', cy: '110;90;70;50;34', peak: 0.85, dur: '3.4s', begin: '-1.2s' },
  // Der dunkle läuft mit: ohne ihn würde es nur heller, nicht unruhig.
  {
    rx: 20,
    ry: 27,
    cx: '52;43;55;41;38',
    cy: '118;96;74;52;32',
    peak: 0.75,
    dur: '7.1s',
    begin: '-3.3s',
    cool: true,
  },
]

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
        <path className="flame__out" d={OUTER} />
        <path className="flame__out" d={INNER} />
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
        {/* Der Grundverlauf wandert langsam: die Grenze zwischen Orange
            und Rot schiebt sich hoch und wieder herunter. Gelb bleibt
            unten, Rot oben — die Flamme behält ihr Gesicht. */}
        <linearGradient id={`flame-${id}`} x1="0.1" y1="1" x2="0.9" y2="0">
          <stop offset="0" stopColor="#FFC524" />
          <stop offset="0.46" stopColor="#FB8A18">
            <animate
              attributeName="offset"
              values="0.28;0.64;0.28"
              keyTimes="0;0.5;1"
              calcMode="spline"
              keySplines="0.45 0 0.55 1;0.45 0 0.55 1"
              dur="3.7s"
              repeatCount="indefinite"
            />
          </stop>
          <stop offset="1" stopColor="#F04A1B" />
        </linearGradient>
        {/* Die innere Zunge trägt denselben Verlauf, nur eine Spur heller
            — in der Vorlage ist sie kein weißer Kern, sondern dieselbe
            Flamme eine Nummer kleiner. */}
        <linearGradient id={`core-${id}`} x1="0.1" y1="1" x2="0.9" y2="0">
          <stop offset="0" stopColor="#FFD64C">
            {/* Eigene Dauer, zu den anderen teilerfremd: sonst fielen
                die Bewegungen regelmäßig zusammen und man sähe den
                Takt. */}
            <animate
              attributeName="offset"
              values="0;0.34;0"
              keyTimes="0;0.5;1"
              calcMode="spline"
              keySplines="0.45 0 0.55 1;0.45 0 0.55 1"
              dur="2.6s"
              repeatCount="indefinite"
            />
          </stop>
          <stop offset="1" stopColor="#FB7B16" />
        </linearGradient>

        <radialGradient id={`hot-${id}`}>
          <stop offset="0" stopColor="#FFFBEA" stopOpacity="1" />
          <stop offset="0.45" stopColor="#FFC83C" stopOpacity="0.6" />
          <stop offset="1" stopColor="#FFC83C" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`cool-${id}`}>
          <stop offset="0" stopColor="#C4360D" stopOpacity="0.8" />
          <stop offset="0.5" stopColor="#C4360D" stopOpacity="0.4" />
          <stop offset="1" stopColor="#C4360D" stopOpacity="0" />
        </radialGradient>

        {/* Die Ballen dürfen nur innerhalb der Flamme zu sehen sein. Der
            Browser rechnet erst die Weichzeichnung und schneidet dann ab,
            deshalb bleibt die Kontur scharf, obwohl drinnen alles
            verschwimmt. */}
        <clipPath id={`clip-${id}`}>
          <path d={OUTER} />
          <path d={INNER} />
        </clipPath>
      </defs>

      {/* Der Schein: dieselbe Kontur, weichgezeichnet, dahinter. Die
          Unschärfe wird einmal gerechnet, bewegt wird die Deckkraft. */}
      <path className="flame__glow" d={OUTER} fill={`url(#flame-${id})`} />

      <path className="flame__body" d={OUTER} fill={`url(#flame-${id})`} />
      <path className="flame__core" d={INNER} fill={`url(#core-${id})`} />

      <g className="flame__heat" clipPath={`url(#clip-${id})`}>
        {BLOBS.map((blob, i) => (
          <ellipse
            key={i}
            cx={blob.cx.split(';')[0]}
            cy={blob.cy.split(';')[0]}
            rx={blob.rx}
            ry={blob.ry}
            opacity="0"
            fill={`url(#${blob.cool ? 'cool' : 'hot'}-${id})`}
          >
            <animate
              attributeName="cx"
              values={blob.cx}
              dur={blob.dur}
              begin={blob.begin}
              repeatCount="indefinite"
            />
            <animate
              attributeName="cy"
              values={blob.cy}
              dur={blob.dur}
              begin={blob.begin}
              repeatCount="indefinite"
            />
            <animate
              attributeName="opacity"
              values={`0;${blob.peak};0`}
              keyTimes="0;0.35;1"
              calcMode="spline"
              keySplines="0.3 0 0.5 1;0.5 0 0.7 1"
              dur={blob.dur}
              begin={blob.begin}
              repeatCount="indefinite"
            />
          </ellipse>
        ))}
      </g>

      <text className="flame__count flame__count--on num" x="50" y="99">
        {days}
      </text>
    </svg>
  )
}
