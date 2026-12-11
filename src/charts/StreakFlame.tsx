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
 * Die Form steht still. Was sich bewegt, ist das Licht darin: ein heller
 * Streifen wandert schräg durch die Glut, von unten links nach oben
 * rechts, und kehrt nahtlos zurück — der Verlauf wiederholt sich, und
 * verschoben wird er um genau eine Periode. Dazu atmet der Schein
 * dahinter.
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

/* Anfang und Ende einer Periode des Schimmerns, in Koordinaten des
   viewBox. Der Verlauf wiederholt sich (spreadMethod="repeat");
   verschiebt man ihn um genau die Strecke zwischen beiden Punkten,
   sieht niemand, wo die Schleife endet. */
const SHEEN_FROM = { x: 0, y: 124 }
const SHEEN_TO = { x: 56, y: 40 }
const STEP = `${SHEEN_TO.x - SHEEN_FROM.x} ${SHEEN_TO.y - SHEEN_FROM.y}`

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
        {/* Der Verlauf selbst wandert: die Grenze zwischen Orange und
            Rot schiebt sich langsam hoch und wieder herunter. Gelb bleibt
            unten, Rot oben — die Flamme behält ihr Gesicht, nur die Glut
            steht nicht still. */}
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
            {/* Eigene Dauer, teilerfremd zu den anderen: sonst fielen
                alle drei Bewegungen regelmäßig zusammen und man sähe
                den Takt. */}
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
        {/* Das Schimmern: ein schmaler heller Streifen auf sonst
            durchsichtigem Grund, schräg zur Flammenachse. Er steht in
            Koordinaten des viewBox statt in Anteilen der Form — nur so
            ist es über Körper und innerer Zunge derselbe Streifen und
            nicht zweimal derselbe Effekt in zwei Maßstäben. */}
        <linearGradient
          id={`sheen-${id}`}
          gradientUnits="userSpaceOnUse"
          x1={SHEEN_FROM.x}
          y1={SHEEN_FROM.y}
          x2={SHEEN_TO.x}
          y2={SHEEN_TO.y}
          spreadMethod="repeat"
        >
          <stop offset="0" stopColor="#FFEBA2" stopOpacity="0" />
          <stop offset="0.3" stopColor="#FFEBA2" stopOpacity="0" />
          <stop offset="0.5" stopColor="#FFEBA2" stopOpacity="0.62" />
          <stop offset="0.7" stopColor="#FFEBA2" stopOpacity="0" />
          <stop offset="1" stopColor="#FFEBA2" stopOpacity="0" />
          <animateTransform
            attributeName="gradientTransform"
            type="translate"
            from="0 0"
            to={STEP}
            dur="3.1s"
            repeatCount="indefinite"
          />
        </linearGradient>
      </defs>

      {/* Der Schein: dieselbe Kontur, weichgezeichnet, dahinter. Die
          Unschärfe wird einmal gerechnet, bewegt wird die Deckkraft. */}
      <path className="flame__glow" d={OUTER} fill={`url(#flame-${id})`} />

      <path className="flame__body" d={OUTER} fill={`url(#flame-${id})`} />
      <path className="flame__core" d={INNER} fill={`url(#core-${id})`} />

      {/* Zwei Pfade, ein Verlauf: deshalb läuft der Streifen über Körper
          und Zunge als ein Stück hinweg. */}
      <path className="flame__sheen" d={OUTER} fill={`url(#sheen-${id})`} />
      <path className="flame__sheen" d={INNER} fill={`url(#sheen-${id})`} />

      <text className="flame__count flame__count--on num" x="50" y="99">
        {days}
      </text>
    </svg>
  )
}
