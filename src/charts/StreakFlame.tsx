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

/* Die Silhouette ist aus der Vorlage abgemessen, nicht nachempfunden:
   Zeile für Zeile wurde ermittelt, wo dort Farbe liegt und wo nicht,
   und daraus sind die Stützpunkte dieser Kurve geworden. Daher die
   krummen Zahlen.
 *
   Ein Zug, kein zweiter Pfad: die Spitze, die rechte Flanke hinunter
   bis zur Fußspitze, von dort innen wieder hinauf bis unter die Decke
   des Hohlraums, als Zapfen wieder herunter und über die linke Sichel
   zurück nach oben. Der Hohlraum ist oben nur ein Spalt und öffnet
   sich nach unten — das unterscheidet diese Flamme von einem Tropfen
   mit Loch. */
const FLAME =
  'M46 4 C 54 11 69 22 76 36 C 82 44 89 56 89 70 C 89 88 81 102 65 111 C 72 107 76 86 65 70 C 61 65 56 58 51 54 C 48 55 46 62 46 71 C 46 79 44 83 39 88 C 38 82 37 77 36 72 C 33 77 28 86 27 95 C 28 103 31 108 35 111 C 27 107 13 93 11 79 C 11 70 14 56 21 47 C 29 38 42 22 46 4 Z'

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

/* Die Wege führen durch die Sicheln und den Kopf, nicht durch die
   Mitte: dort ist der Hohlraum, und was dort stiege, schnitte der
   Ausschnitt ohnehin weg. */
const BLOBS: Blob[] = [
  { rx: 16, ry: 24, cx: '30;23;20;27;41', cy: '110;92;70;44;16', peak: 1, dur: '4.3s', begin: '0s' },
  {
    rx: 14,
    ry: 22,
    cx: '68;75;78;66;50',
    cy: '112;96;74;46;14',
    peak: 0.9,
    dur: '5.9s',
    begin: '-2.5s',
  },
  {
    rx: 11,
    ry: 16,
    cx: '45;53;46;55;50',
    cy: '104;84;60;36;10',
    peak: 0.85,
    dur: '3.4s',
    begin: '-1.2s',
  },
  // Der dunkle läuft mit: ohne ihn würde es nur heller, nicht unruhig.
  {
    rx: 20,
    ry: 28,
    cx: '52;41;58;44;46',
    cy: '114;94;72;48;22',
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
        {/* Ausgegangen: nur die Kontur. */}
        <path className="flame__out" d={FLAME} />
        <text className="flame__count num" x="50" y="105">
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
        {/* Senkrecht, Gelb oben, Rot unten — wie in der Vorlage, die
            Werte sind aus ihr ausgelesen. Die Grenze dazwischen
            verschiebt sich langsam hoch und wieder herunter, damit der
            Verlauf nicht festgenagelt wirkt. */}
        <linearGradient id={`flame-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FEC601" />
          <stop offset="0.5" stopColor="#FF8201">
            <animate
              attributeName="offset"
              values="0.34;0.66;0.34"
              keyTimes="0;0.5;1"
              calcMode="spline"
              keySplines="0.45 0 0.55 1;0.45 0 0.55 1"
              dur="3.7s"
              repeatCount="indefinite"
            />
          </stop>
          <stop offset="1" stopColor="#FA3D02" />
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
          <path d={FLAME} />
        </clipPath>
      </defs>

      {/* Der Schein: dieselbe Kontur, weichgezeichnet, dahinter. Die
          Unschärfe wird einmal gerechnet, bewegt wird die Deckkraft. */}
      <path className="flame__glow" d={FLAME} fill={`url(#flame-${id})`} />

      <path className="flame__body" d={FLAME} fill={`url(#flame-${id})`} />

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

      {/* Die Zahl sitzt in der Öffnung der Flamme, also auf dem
          Kartengrund und nicht mehr auf der Glut — deshalb trägt sie die
          normale Textfarbe statt des Dunkelbraun von vorher. */}
      <text className="flame__count flame__count--on num" x="50" y="105">
        {days}
      </text>
    </svg>
  )
}
