import { useId, useMemo, useState } from 'react'
import { buildCurve } from '../lib/curve'
import { parseHex, rgbToHex, type Rgb } from '../lib/color'
import { formatDateShort } from '../lib/date'
import { formatMinutes } from '../lib/format'
import type { DayPoint } from '../lib/stats'
import { Tooltip, useTooltip } from './Tooltip'
import { useSize } from './useSize'

/**
 * Der Verlauf als Linie aus Licht.
 *
 * Keine Achsen, keine Zahlen, keine Ziellinie — nur die Form der letzten
 * Tage. Hell ist die Linie dort, wo der längste Tag liegt; zu den Rändern
 * hin verliert sie sich. Die Zahlen hält sie zurück, bis jemand mit dem
 * Zeiger darüberfährt: Wer auf die Startseite schaut, will sehen, ob es
 * bergauf ging, und nicht vierzehn Werte lesen.
 */

const HEIGHT = 158
/** Luft über dem höchsten Tag, damit Punkt und Schein nicht anstoßen. */
const TOP = 34
const BOTTOM = 26
const EDGE = 14
/** Rechts mehr Rand: dort sitzt der Punkt von heute samt Schein. */
const EDGE_END = 22
/** Stützstellen des Lichtbands entlang der Linie. */
const STOPS = 26
/** Über welchen Anteil der Breite das Licht abfällt. */
const FALLOFF = 0.3
/** So viel Licht bleibt auch am äußersten Rand stehen. */
const FLOOR = 0.16
const DOT_R = 6
const HALO_R = 26

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return {
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  }
}

const WHITE: Rgb = { r: 255, g: 255, b: 255 }

interface Props {
  points: DayPoint[]
  /** Die Farbe, in der die Linie leuchtet. */
  color: string
  today?: string
}

export function PeakLine({ points, color, today }: Props) {
  const id = useId().replace(/:/g, '')
  const { ref, width } = useSize<HTMLDivElement>()
  const { tip, show, hide } = useTooltip()
  const [hover, setHover] = useState<number | null>(null)

  const base = parseHex(color) ?? { r: 47, g: 125, b: 255 }
  const light = rgbToHex(mix(base, WHITE, 0.42))
  const pale = rgbToHex(mix(base, WHITE, 0.82))

  const curve = useMemo(
    () =>
      buildCurve(points.map((point) => point.minutes), {
        x0: EDGE,
        x1: Math.max(EDGE + 1, width - EDGE_END),
        top: TOP,
        bottom: HEIGHT - BOTTOM,
      }),
    [points, width],
  )

  // Das Licht entlang der Linie: hell am höchsten Tag, zu den Rändern hin
  // schwach. Als Farbverlauf über die Breite, nicht als Filter — ein
  // Weichzeichner über die ganze Karte kostet auf dem iPad zu viel.
  const stops = useMemo(() => {
    const falloff = Math.max(1, FALLOFF * width)
    return Array.from({ length: STOPS + 1 }, (_, index) => {
      const x = (index / STOPS) * width
      const glow = Math.exp(-Math.pow(Math.abs(x - curve.peakX) / falloff, 1.44))
      return { offset: index / STOPS, opacity: FLOOR + (1 - FLOOR) * glow }
    })
  }, [width, curve.peakX])

  // Der Punkt sitzt am Ende der Linie, bei heute — nicht am höchsten Tag.
  // Unter dem Zeiger wandert er mit.
  const marked = hover ?? Math.max(0, points.length - 1)
  const dotX = curve.xs[marked] ?? curve.peakX
  const dotY = curve.at(dotX)
  const total = points.reduce((sum, point) => sum + point.minutes, 0)

  if (points.length === 0) return null

  const reveal = (index: number) => {
    const point = points[index]
    if (!point) return
    setHover(index)
    show({
      x: curve.xs[index] ?? 0,
      y: Math.max(TOP - 8, curve.at(curve.xs[index] ?? 0) - 10),
      title: point.date === today ? 'Heute' : formatDateShort(point.date),
      rows: [{ label: 'Gelernt', value: formatMinutes(point.minutes, 'nichts'), color }],
    })
  }

  const clear = () => {
    setHover(null)
    hide()
  }

  /** Welcher Tag liegt unter dem Zeiger? */
  const pick = (event: { clientX: number; currentTarget: SVGRectElement }) => {
    const box = event.currentTarget.getBoundingClientRect()
    const x = event.clientX - box.left
    const span = (curve.xs[curve.xs.length - 1] ?? 1) - (curve.xs[0] ?? 0)
    const step = span / Math.max(1, points.length - 1)
    const index = Math.round((x - (curve.xs[0] ?? 0)) / step)
    reveal(Math.max(0, Math.min(points.length - 1, index)))
  }

  return (
    <div className="chart-wrap peakline" ref={ref}>
      <Tooltip state={tip} />
      <svg
        className="chart"
        style={{ overflow: 'visible' }}
        width={width}
        height={HEIGHT}
        viewBox={`0 0 ${Math.max(width, 1)} ${HEIGHT}`}
        role="img"
        aria-label={`Verlauf der letzten ${points.length} Tage, zusammen ${formatMinutes(total)}`}
      >
        <defs>
          <linearGradient id={`peak-line-${id}`} x1="0" y1="0" x2={width} y2="0" gradientUnits="userSpaceOnUse">
            {stops.map((stop) => (
              <stop
                key={stop.offset}
                offset={stop.offset}
                stopColor={light}
                stopOpacity={stop.opacity.toFixed(3)}
              />
            ))}
          </linearGradient>

          <radialGradient id={`peak-halo-${id}`}>
            <stop offset="0" stopColor={color} stopOpacity="0.46" />
            <stop offset="0.5" stopColor={color} stopOpacity="0.38" />
            <stop offset="0.72" stopColor={color} stopOpacity="0.14" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </radialGradient>

          <linearGradient id={`peak-dot-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={color} />
            <stop offset="0.45" stopColor={light} />
            <stop offset="1" stopColor={pale} />
          </linearGradient>

          {/* Die Linie wächst von links nach rechts in ihr Bild hinein. */}
          <clipPath id={`peak-wipe-${id}`}>
            <rect className="peakline__wipe" x="0" y="0" width={Math.max(width, 1)} height={HEIGHT} />
          </clipPath>
        </defs>

        <g clipPath={`url(#peak-wipe-${id})`}>
          <path
            d={curve.path}
            fill="none"
            stroke={`url(#peak-line-${id})`}
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>

        {/* Zwei Ebenen: Die äußere trägt den Ort, die innere das
            Auftreten. Eine einzige könnte nicht beides, weil die
            Bildfolge die Verschiebung überschreiben würde. */}
        <g className="peakline__move" style={{ transform: `translate(${dotX}px, ${dotY}px)` }}>
          <g className="peakline__dot">
            <circle className="peakline__halo" r={HALO_R} fill={`url(#peak-halo-${id})`} />
            <circle r={DOT_R} fill={`url(#peak-dot-${id})`} />
          </g>
        </g>

        <rect
          className="chart__hit"
          x="0"
          y="0"
          width={Math.max(width, 1)}
          height={HEIGHT}
          onPointerMove={pick}
          onPointerDown={pick}
          onPointerLeave={clear}
          onPointerCancel={clear}
        />
      </svg>
    </div>
  )
}
