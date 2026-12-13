import { useRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { hexToHsl, hslToHex, type Hsl } from '../lib/background'

/*
 * Ein Farbfeld zum Hineintippen, wie der Farbwähler von iOS eines
 * zeigt.
 *
 * Quer liegt der Farbton, hoch die Helligkeit: oben weiß, in der Mitte
 * die reine Farbe, unten schwarz. Wie satt sie ist, sagt der Regler
 * darunter — er färbt das Feld gleich mit ein.
 *
 * Der Farbwähler des Browsers kam dafür nicht in Frage: Safari zeigt
 * auf dem Mac erst ein Raster fertiger Farben, und das freie Feld
 * steckt hinter „Farben einblenden“ in einem eigenen Fenster.
 */

interface Props {
  value: Hsl
  onChange: (next: Hsl) => void
  /** Für die Beschriftung: „Grund“, „Scheiben“, „Kanten“. */
  label: string
}

/** Der Regenbogen quer durch das Feld, in der gewählten Sättigung. */
function rainbow(saturation: number): string {
  const stops = [0, 60, 120, 180, 240, 300, 360]
    .map((hue) => `hsl(${hue} ${saturation}% 50%)`)
    .join(', ')
  return `linear-gradient(90deg, ${stops})`
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value))

export function ColorField({ value, onChange, label }: Props) {
  const field = useRef<HTMLDivElement | null>(null)

  const pickAt = (clientX: number, clientY: number) => {
    const box = field.current?.getBoundingClientRect()
    if (!box || box.width === 0 || box.height === 0) return
    const x = clamp01((clientX - box.left) / box.width)
    const y = clamp01((clientY - box.top) / box.height)
    onChange({ ...value, h: Math.round(x * 360), l: Math.round((1 - y) * 100) })
  }

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    // Der Finger soll ziehen, nicht die Seite scrollen.
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    event.currentTarget.focus()
    pickAt(event.clientX, event.clientY)
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
    pickAt(event.clientX, event.clientY)
  }

  const step = (dh: number, dl: number) =>
    onChange({
      ...value,
      h: (value.h + dh + 360) % 360,
      l: Math.min(100, Math.max(0, value.l + dl)),
    })

  const onKeyDown = (event: { key: string; shiftKey: boolean; preventDefault: () => void }) => {
    const size = event.shiftKey ? 10 : 2
    const moves: Record<string, () => void> = {
      ArrowLeft: () => step(-size, 0),
      ArrowRight: () => step(size, 0),
      ArrowUp: () => step(0, size),
      ArrowDown: () => step(0, -size),
    }
    const move = moves[event.key]
    if (!move) return
    event.preventDefault()
    move()
  }

  return (
    <div
      className="colorfield"
      ref={field}
      role="application"
      tabIndex={0}
      aria-label={`${label}: Ton ${value.h} Grad, Helligkeit ${value.l} Prozent. Mit den Pfeiltasten ändern.`}
      style={{ '--rainbow': rainbow(value.s) } as CSSProperties}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onKeyDown={onKeyDown}
    >
      <span
        className="colorfield__knob"
        aria-hidden="true"
        style={{
          left: `${(value.h / 360) * 100}%`,
          top: `${100 - value.l}%`,
          background: hslToHex(value),
        }}
      />
    </div>
  )
}

/**
 * Die drei Zahlen hinter einer Farbe, über das Ziehen hinweg
 * festgehalten.
 *
 * Gespeichert wird ein Hexwert, und der kennt weder Ton noch
 * Sättigung, sobald die Farbe schwarz oder weiß ist: Wer den Punkt nach
 * ganz unten zieht und wieder hoch, bekäme sonst Rot statt seiner
 * Farbe zurück. Darum behält der Wähler die Zahlen, aus denen der
 * aktuelle Hexwert entstanden ist, und rechnet nur dann neu, wenn die
 * Farbe von woanders herkommt.
 */
export function useHsl(hex: string): [Hsl, (next: Hsl) => string] {
  const last = useRef<Hsl | null>(null)
  const current = last.current && hslToHex(last.current) === hex ? last.current : hexToHsl(hex)

  const remember = (next: Hsl) => {
    last.current = next
    return hslToHex(next)
  }

  return [current, remember]
}
