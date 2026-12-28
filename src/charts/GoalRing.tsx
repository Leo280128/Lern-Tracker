import { useId } from 'react'
import type { CSSProperties } from 'react'
import { formatMinutes } from '../lib/format'
import { goalLight, hourMarks } from '../lib/goalRing'

/*
 * Der Ring für das Tagesziel: eine Rinne aus Glas, in die Karte eingelassen,
 * die sich mit Licht füllt.
 *
 * Eine Runde ist das Ziel, die Marken innen sind volle Stunden. Wer mehr
 * schafft, sieht das Licht über den Anfang hinweg in die nächste Runde
 * laufen. Was die Stoppuhr gerade dazulegt, leuchtet nach außen.
 */

interface Props {
  /** Minuten, die gerade zu sehen sind. Zählt der Aufrufer hoch, wächst der Ring mit. */
  minutes: number
  /** Das Tagesziel in Minuten. 0 heißt: keins. */
  goal: number
  /** Davon Minuten der laufenden Stoppuhr. */
  running?: number
  label: string
  /** Das Ziel ist eben gefallen: Der ganze Ring leuchtet einmal auf. */
  cheer?: boolean
}

const SIZE = 212
const STROKE = 13
const C = SIZE / 2
const R = C - STROKE / 2 - 1
const INNER = R - STROKE / 2
const OUTER = R + STROKE / 2

/** In so vielen Stücken geht das Licht vom Anfang zur Spitze über. */
const PIECES = 120

const deg = (part: number) => part * 360
/** Punkt auf einem Kreis, von zwölf Uhr im Uhrzeigersinn. */
function at(part: number, radius: number): [number, number] {
  const angle = part * Math.PI * 2 - Math.PI / 2
  return [C + Math.cos(angle) * radius, C + Math.sin(angle) * radius]
}

/** Der volle Verlauf, einmal gezeichnet; gedreht wird er so, dass er an der Spitze endet. */
const SWEEP = Array.from({ length: PIECES }, (_, i) => {
  const [x0, y0] = at(i / PIECES, R)
  // Etwas Überstand, sonst scheint zwischen zwei Stücken der Grund durch.
  const [x1, y1] = at(Math.min(1, (i + 1.35) / PIECES), R)
  return (
    <path
      key={i}
      d={`M${x0.toFixed(2)} ${y0.toFixed(2)}A${R} ${R} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`}
      style={{ '--at': `${((i / (PIECES - 1)) * 100).toFixed(1)}%` } as CSSProperties}
    />
  )
})

/** Zahlen groß, Einheiten klein: „3 h 57 min“ liest sich so auf einen Blick. */
function Amount({ minutes }: { minutes: number }) {
  const parts = formatMinutes(minutes).split(' ')
  return (
    <span className="goalring__value">
      {parts.map((part, i) =>
        i % 2 === 0 ? <b key={i}>{part}</b> : <small key={i}>{part}</small>,
      )}
    </span>
  )
}

export function GoalRing({ minutes, goal, running = 0, label, cheer = false }: Props) {
  const id = useId().replace(/:/g, '')
  const light = goalLight(minutes, goal, running)
  const tip = Math.min(0.014, light.filled)
  // Der Schatten der Spitze fällt ein Stück voraus auf die Runde darunter.
  const [sx, sy] = at(light.head + 0.012, R)
  const lit = light.filled > 0
  const arc = {
    cx: C,
    cy: C,
    r: R,
    pathLength: 1,
    fill: 'none',
    strokeWidth: STROKE,
    strokeLinecap: 'round',
  } as const

  return (
    <div className="goalring" role="img" aria-label={label}>
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
        <defs>
          <mask id={`fill-${id}`} maskUnits="userSpaceOnUse" x="0" y="0" width={SIZE} height={SIZE}>
            <circle
              {...arc}
              stroke="#fff"
              strokeDasharray={light.filled >= 1 ? undefined : `${light.filled} 2`}
              transform={`rotate(-90 ${C} ${C})`}
            />
          </mask>
          <mask id={`band-${id}`} maskUnits="userSpaceOnUse" x="0" y="0" width={SIZE} height={SIZE}>
            <circle cx={C} cy={C} r={R} fill="none" stroke="#fff" strokeWidth={STROKE} />
          </mask>
          {/* Oben fällt Schatten in die Rinne, unten fängt ihre Kante Licht. */}
          <linearGradient id={`rim-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" className="goalring__dark" />
            <stop offset="0.5" stopOpacity="0" />
            <stop offset="1" className="goalring__bright" />
          </linearGradient>
          <linearGradient id={`lip-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" className="goalring__bright" />
            <stop offset="0.5" stopOpacity="0" />
            <stop offset="1" className="goalring__dark" />
          </linearGradient>
          {/* Quer zur Rinne: außen ein Glanz, innen dunkler, wie ein runder Stab. */}
          <radialGradient id={`body-${id}`} gradientUnits="userSpaceOnUse" cx={C} cy={C} r={OUTER}>
            <stop offset={INNER / OUTER} stopColor="#001a4d" stopOpacity="0.3" />
            <stop offset={(R - 1) / OUTER} stopColor="#001a4d" stopOpacity="0" />
            <stop offset={(R + STROKE * 0.12) / OUTER} stopColor="#fff" stopOpacity="0" />
            <stop offset={(R + STROKE * 0.27) / OUTER} stopColor="#fff" stopOpacity="0.24" />
            <stop offset={(R + STROKE * 0.42) / OUTER} stopColor="#fff" stopOpacity="0" />
            <stop offset="1" stopColor="#001a4d" stopOpacity="0.16" />
          </radialGradient>
          <radialGradient id={`shade-${id}`}>
            <stop offset="0.3" className="goalring__shade" />
            <stop offset="1" className="goalring__shade" stopOpacity="0" />
          </radialGradient>
          <filter id={`soft-${id}`} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="7" />
          </filter>
        </defs>

        {/* Die leere Rinne */}
        <circle className="goalring__track" cx={C} cy={C} r={R} fill="none" strokeWidth={STROKE} />
        <circle cx={C} cy={C} r={OUTER - 0.5} fill="none" stroke={`url(#rim-${id})`} />
        <circle cx={C} cy={C} r={INNER + 0.5} fill="none" stroke={`url(#lip-${id})`} />

        {hourMarks(goal).map((part) => {
          const [x0, y0] = at(part, INNER - 5)
          const [x1, y1] = at(part, INNER - 9)
          return <line key={part} className="goalring__hour" x1={x0} y1={y0} x2={x1} y2={y1} />
        })}
        {goal > 0 ? (
          <line className="goalring__goal" x1={C} y1={C - INNER + 5} x2={C} y2={C - INNER + 12} />
        ) : null}

        {lit ? (
          <>
            {cheer ? (
              <circle {...arc} className="goalring__cheer" filter={`url(#soft-${id})`} />
            ) : null}
            {light.live > 0 ? (
              <circle
                {...arc}
                className="goalring__glow"
                filter={`url(#soft-${id})`}
                strokeDasharray={light.live >= 1 ? undefined : `${light.live} 2`}
                transform={`rotate(${-90 + deg(light.head - light.live)} ${C} ${C})`}
              />
            ) : null}

            <g mask={`url(#fill-${id})`}>
              <g
                className="goalring__sweep"
                fill="none"
                strokeWidth={STROKE + 1}
                transform={`rotate(${deg(light.head)} ${C} ${C})`}
              >
                {SWEEP}
              </g>
            </g>
            {light.over ? (
              <g mask={`url(#band-${id})`}>
                <circle cx={sx} cy={sy} r={STROKE * 1.15} fill={`url(#shade-${id})`} />
              </g>
            ) : null}
            {/* Ein kurzes Stück statt einer Scheibe: Es deckt den Schatten ab,
                der sonst nach hinten auf das eigene Licht fiele. */}
            <circle
              {...arc}
              className="goalring__head"
              strokeDasharray={`${tip} 2`}
              transform={`rotate(${-90 + deg(light.head - tip)} ${C} ${C})`}
            />
            <circle
              cx={C}
              cy={C}
              r={R}
              fill="none"
              stroke={`url(#body-${id})`}
              strokeWidth={STROKE}
              mask={`url(#fill-${id})`}
            />
          </>
        ) : null}
      </svg>

      <span className="goalring__center">
        <Amount minutes={minutes} />
        {goal > 0 ? <span className="goalring__of">von {formatMinutes(goal)}</span> : null}
      </span>
    </div>
  )
}
