import { useId } from 'react'

interface Props {
  /** Erreichter Anteil, 0–1 (Werte über 1 werden geklemmt). */
  progress: number
  size?: number
  stroke?: number
  label?: string
  /** Farbverlauf des Rings — Standard ist der Akzent der App. */
  from?: string
  to?: string
  /** Text in der Mitte. Ohne Angabe steht dort der Prozentwert. */
  centerText?: string
  centerSub?: string
}

export function GoalRing({
  progress,
  size = 96,
  stroke = 10,
  label,
  from = 'var(--accent)',
  to = 'var(--accent-2)',
  centerText,
  centerSub,
}: Props) {
  const id = useId().replace(/:/g, '')
  const clamped = Math.max(0, Math.min(progress, 1))
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const done = clamped >= 1

  return (
    <svg
      className="ring"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label ?? `${Math.round(clamped * 100)} Prozent des Ziels`}
    >
      <defs>
        <linearGradient id={`ring-${id}`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" stopColor={done ? 'var(--good)' : from} />
          <stop offset="100%" stopColor={done ? 'var(--accent)' : to} />
        </linearGradient>
        <filter id={`glow-${id}`} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="4" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <circle
        className="ring__track"
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        strokeWidth={stroke}
      />
      <circle
        className="ring__fill"
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={`url(#ring-${id})`}
        strokeWidth={stroke}
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - clamped)}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        filter={clamped > 0.02 ? `url(#glow-${id})` : undefined}
      />
      <text
        x={size / 2}
        y={size / 2 + (centerSub ? 1 : 6)}
        textAnchor="middle"
        className="num"
        style={{ fill: 'var(--ink)', fontSize: size / 5.2, fontWeight: 700, letterSpacing: '-0.03em' }}
      >
        {centerText ?? `${Math.round(clamped * 100)}%`}
      </text>
      {centerSub ? (
        <text
          x={size / 2}
          y={size / 2 + size / 7}
          textAnchor="middle"
          style={{ fill: 'var(--ink-2)', fontSize: size / 11, fontWeight: 600 }}
        >
          {centerSub}
        </text>
      ) : null}
    </svg>
  )
}
