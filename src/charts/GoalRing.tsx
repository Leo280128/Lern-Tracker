import { useEffect, useId, useState } from 'react'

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
  /** Schriftgröße in der Mitte. Ohne Angabe im Verhältnis zur Ringgröße. */
  centerSize?: number
  subSize?: number
  /** Zusatzklasse am SVG — etwa `ring--pulse` für den laufenden Timer. */
  className?: string
}

export function GoalRing({
  progress,
  size = 96,
  stroke = 8,
  label,
  from = 'var(--accent)',
  to = 'var(--accent-2)',
  centerText,
  centerSub,
  centerSize,
  subSize,
  className,
}: Props) {
  const id = useId().replace(/:/g, '')
  const clamped = Math.max(0, Math.min(progress, 1))

  // Der Ring startet leer und zeichnet sich erst nach dem ersten Bild auf
  // seinen Wert. Ohne das eine Bild Verzögerung gäbe es nichts zu sehen:
  // der Übergang bräuchte einen Anfangswert, den es noch nie gab.
  const [drawn, setDrawn] = useState(0)
  useEffect(() => {
    const frame = requestAnimationFrame(() => setDrawn(clamped))
    return () => cancelAnimationFrame(frame)
  }, [clamped])
  // Beide Zeilen zusammen sollen auf der Ringmitte sitzen, nicht die
  // obere allein. Darum hängt die Grundlinie an der Schriftgröße und
  // nicht an festen Zahlen — sonst rutscht der Text, sobald der Ring
  // größer wird.
  const mainSize = centerSize ?? size / 5.4
  const noteSize = subSize ?? size / 11.5
  const mainY = size / 2 + (centerSub ? mainSize * 0.1 : mainSize * 0.35)
  const noteY = mainY + noteSize * 1.4

  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const done = clamped >= 1

  return (
    <svg
      className={className ? `ring ${className}` : 'ring'}
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label ?? `${Math.round(clamped * 100)} Prozent des Ziels`}
    >
      <defs>
        <linearGradient id={`ring-${id}`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" stopColor={done ? 'var(--good)' : from} />
          <stop offset="100%" stopColor={done ? 'var(--accent-2)' : to} />
        </linearGradient>
      </defs>

      <circle
        className="ring__track"
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        strokeWidth={stroke}
      />
      {/* Liegt hinter dem Bogen und ist dieselbe Geometrie — nur
          weichgezeichnet. Sichtbar wird sie erst über `ring--pulse`. */}
      <circle
        className="ring__glow"
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={`url(#ring-${id})`}
        strokeWidth={stroke}
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - drawn)}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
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
        strokeDashoffset={circumference * (1 - drawn)}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text
        x={size / 2}
        y={mainY}
        textAnchor="middle"
        className="num"
        style={{ fill: 'var(--ink)', fontSize: mainSize, fontWeight: 600, letterSpacing: '-0.03em' }}
      >
        {centerText ?? `${Math.round(clamped * 100)}%`}
      </text>
      {centerSub ? (
        <text
          x={size / 2}
          y={noteY}
          textAnchor="middle"
          style={{ fill: 'var(--ink-2)', fontSize: noteSize, fontWeight: 550 }}
        >
          {centerSub}
        </text>
      ) : null}
    </svg>
  )
}
