import { formatMinutes, formatPercent } from '../lib/format'
import { Tooltip, useTooltip } from './Tooltip'
import { useSize } from './useSize'

export interface Segment {
  id: string
  name: string
  minutes: number
  color: string
  /** Schriftfarbe auf der Fläche — als CSS-Wert, weil erst das Stylesheet
   *  weiß, ob gerade der helle oder der dunkle Modus läuft. */
  inkOnFill?: string
}

interface Props {
  segments: Segment[]
  total: number
}

const HEIGHT = 28
const GAP = 2
const RADIUS = 4
const CHAR_W = 6.1
const LABEL_PAD = 14

/**
 * Ein Ganzes, in Teile zerlegt — die ehrlichere Form für Anteile als ein
 * Kreisdiagramm. Keine Grundlinie, also keine eckige Kante; die Trennung
 * übernehmen 2px Lücken in der Flächenfarbe.
 */
export function SegmentedBar({ segments, total }: Props) {
  const { ref, width } = useSize<HTMLDivElement>()
  const { tip, show, hide } = useTooltip()

  const visible = segments.filter((s) => s.minutes > 0)
  if (total <= 0 || visible.length === 0) {
    return <p className="empty">Noch keine Zeit in diesem Zeitraum.</p>
  }

  const gaps = GAP * Math.max(0, visible.length - 1)
  const usable = Math.max(10, width - gaps)

  let cursor = 0
  const blocks = visible.map((segment) => {
    const w = (segment.minutes / total) * usable
    const x = cursor
    cursor += w + GAP
    return { segment, x, w }
  })

  return (
    <div ref={ref}>
      <Tooltip state={tip} />
      <svg
        className="chart"
        width={width}
        height={HEIGHT}
        viewBox={`0 0 ${Math.max(width, 1)} ${HEIGHT}`}
        role="img"
        aria-label={`Verteilung der Lernzeit auf ${visible.length} Fächer, gesamt ${formatMinutes(total)}`}
      >
        {blocks.map(({ segment, x, w }) => {
          const share = formatPercent(segment.minutes / total)
          // Name mit in die Fläche schreiben, wo Platz ist: dann hängt die
          // Zuordnung nicht am Farbton, sondern steht da. Sonst nur der
          // Anteil, und bei ganz schmalen Blöcken gar nichts.
          const withName = `${segment.name} · ${share}`
          const label = w >= withName.length * CHAR_W + LABEL_PAD ? withName : share
          const fits = w >= label.length * CHAR_W + LABEL_PAD
          const reveal = () =>
            show({
              x: x + w / 2,
              y: 0,
              title: segment.name,
              rows: [
                { label: 'Zeit', value: formatMinutes(segment.minutes), color: segment.color },
                { label: 'Anteil', value: share },
              ],
            })
          return (
            <g key={segment.id}>
              <rect
                x={x}
                y={0}
                width={Math.max(w, 1)}
                height={HEIGHT}
                rx={RADIUS}
                style={{ fill: segment.color }}
              />
              {fits ? (
                <text
                  x={x + 7}
                  y={HEIGHT / 2 + 3.5}
                  className="num"
                  style={{
                    fill: segment.inkOnFill ?? '#ffffff',
                    fontWeight: 650,
                  }}
                >
                  {label}
                </text>
              ) : null}
              <rect
                className="chart__hit"
                x={x}
                y={0}
                width={Math.max(w, 1)}
                height={HEIGHT}
                tabIndex={0}
                role="button"
                aria-label={`${segment.name}: ${formatMinutes(segment.minutes)}, ${share}`}
                onPointerEnter={reveal}
                onPointerMove={reveal}
                onPointerLeave={hide}
                onFocus={reveal}
                onBlur={hide}
              />
            </g>
          )
        })}
      </svg>

      <div className="legend">
        {blocks.map(({ segment }) => (
          <span className="legend__item" key={segment.id}>
            <span className="swatch" aria-hidden="true" style={{ background: segment.color }} />
            {segment.name}
          </span>
        ))}
      </div>
    </div>
  )
}
