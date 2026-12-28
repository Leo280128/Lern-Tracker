import { useId } from 'react'
import type { SkyKind } from '../lib/weather'

/*
 * Wettersymbole in der Art der Wetter-App von Apple: flache Formen, weiße
 * Wolken, gelbe Sonne, blaue Tropfen. Eigene Zeichnung, alles in einem
 * Feld von 32 × 28; die Farben stehen in `index.css` unter „Wetter-Symbol“.
 */

const CLOUD = 'M9.2 21a5.6 5.6 0 0 1-.7-11.15 7.6 7.6 0 0 1 14.4-.35A5.8 5.8 0 0 1 22.6 21Z'
const MOON = 'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z'
const RAYS = [0, 45, 90, 135, 180, 225, 270, 315]

function Sun({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <g className="sky__sun" transform={`translate(${x} ${y})`}>
      <circle r={r} />
      {RAYS.map((angle) => (
        <line key={angle} y1={-r * 1.45} y2={-r * 1.9} transform={`rotate(${angle})`} />
      ))}
    </g>
  )
}

interface Props {
  kind: SkyKind
  /** Nachts steht ein Mond da, wo tagsüber die Sonne ist. */
  isDay?: boolean
  /** Höhe in Pixeln. */
  size?: number
}

export function SkyIcon({ kind, isDay = true, size = 28 }: Props) {
  const mask = useId().replace(/:/g, '')
  const wet = kind === 'drizzle' || kind === 'rain'
  // Was unter der Wolke hängt, braucht Platz: Sie rückt dafür nach oben.
  const lift = kind === 'cloudy' ? 1.5 : kind === 'partly' ? 4 : -1.5
  const behind = kind === 'partly' || (wet && !isDay)

  return (
    <svg className="sky" width={(size * 32) / 28} height={size} viewBox="0 0 32 28" aria-hidden="true">
      {kind === 'clear' ? (
        isDay ? (
          <Sun x={16} y={14} r={6.2} />
        ) : (
          <path className="sky__moon" d={MOON} transform="translate(4 2)" />
        )
      ) : (
        <>
          {behind ? (
            <>
              {/* Ein schmaler Spalt trennt die Wolke von dem, was hinter ihr steht. */}
              <mask id={mask} maskUnits="userSpaceOnUse" x="-4" y="-4" width="40" height="36">
                <rect x="-4" y="-4" width="40" height="36" fill="#fff" />
                <path d={CLOUD} transform={`translate(0 ${lift})`} stroke="#000" strokeWidth="2.6" />
              </mask>
              <g mask={`url(#${mask})`}>
                {isDay ? (
                  <Sun x={22} y={9} r={4.6} />
                ) : (
                  <path
                    className="sky__moon"
                    d={MOON}
                    transform={`translate(17.5 ${lift < 0 ? -2.2 : 0}) scale(0.62)`}
                  />
                )}
              </g>
            </>
          ) : null}
          <path className="sky__cloud" d={CLOUD} transform={`translate(0 ${lift})`} />
        </>
      )}

      {kind === 'drizzle' ? (
        <path className="sky__drops" d="M11.5 22.6l-.7 1.8M16.5 22.6l-.7 1.8M21.5 22.6l-.7 1.8" />
      ) : null}
      {kind === 'rain' ? (
        <path className="sky__drops" d="M10 22.4l-1.6 4M14.6 22.4l-1.6 4M19.2 22.4l-1.6 4M23.8 22.4l-1.6 4" />
      ) : null}
      {kind === 'storm' ? (
        <>
          <path className="sky__drops" d="M10 22.4l-1.6 4M24 22.4l-1.6 4" />
          <path className="sky__bolt" d="M17.6 17.2l-4.4 5.6h3l-1.4 4.6 5-6.2h-3.1z" />
        </>
      ) : null}
      {kind === 'snow' ? (
        <path className="sky__flakes" d="M10 23h0M16 23h0M22 23h0M13 26.3h0M19 26.3h0" />
      ) : null}
      {kind === 'fog' ? <path className="sky__mist" d="M7 23h18M10 26.4h12" /> : null}
    </svg>
  )
}
