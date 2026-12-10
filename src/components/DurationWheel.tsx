import { useEffect, useRef } from 'react'
import type { KeyboardEvent } from 'react'

/** Zeilenhöhe eines Rads in Pixeln. Muss zu `.wheel__item` in index.css
 *  passen: die Auswahl wird aus der Scrollposition zurückgerechnet. */
const ITEM = 36

type WheelProps = {
  label: string
  unit: string
  values: number[]
  value: number
  onChange: (value: number) => void
}

/** Ein Rad. Gescrollt wird mit dem Finger, dem Rad der Maus oder den
 *  Pfeiltasten; CSS-Snapping fängt jede Zeile mittig ein. */
function Wheel({ label, unit, values, value, onChange }: WheelProps) {
  const ref = useRef<HTMLDivElement>(null)
  const settle = useRef<number | null>(null)
  /** Während wir selbst scrollen, darf der Scroll-Handler nichts melden —
   *  sonst schaukeln sich Rad und Zustand gegenseitig auf. */
  const quiet = useRef(false)
  const mounted = useRef(false)

  const index = Math.max(0, values.indexOf(value))
  const first = values[0] ?? 0
  const last = values[values.length - 1] ?? 0

  // Beim ersten Rendern springt das Rad ohne Animation auf den Wert,
  // später fährt es sichtbar dorthin.
  useEffect(() => {
    const node = ref.current
    if (!node) return
    const top = index * ITEM
    if (Math.abs(node.scrollTop - top) < 2) return
    const smooth = mounted.current
    quiet.current = true
    node.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' })
    // Chrome rückt nach einem Klick die angeklickte Zeile selbst zurecht und
    // bügelt unsere Bewegung dabei weg. Deshalb am Ende noch einmal nachsetzen,
    // sonst bleibt das Rad zwischen zwei Zeilen stehen.
    const release = window.setTimeout(() => {
      const current = ref.current
      if (current && Math.abs(current.scrollTop - top) > 1) current.scrollTop = top
      quiet.current = false
    }, smooth ? 360 : 50)
    return () => {
      window.clearTimeout(release)
      quiet.current = false
    }
  }, [index])

  useEffect(() => {
    mounted.current = true
    return () => {
      if (settle.current) window.clearTimeout(settle.current)
    }
  }, [])

  // Der Browser snappt selbst; wir warten nur, bis die Bewegung steht, und
  // lesen dann die mittlere Zeile ab. Bleibt das Rad doch einmal zwischen zwei
  // Zeilen stehen — das passiert bei abgebremsten Mausrad-Schüben —, rücken
  // wir es selbst zurecht, statt uns auf das Snapping zu verlassen.
  const handleScroll = () => {
    const node = ref.current
    if (!node || quiet.current) return
    if (settle.current) window.clearTimeout(settle.current)
    settle.current = window.setTimeout(() => {
      const row = Math.min(values.length - 1, Math.max(0, Math.round(node.scrollTop / ITEM)))
      const top = row * ITEM
      if (Math.abs(node.scrollTop - top) > 1) {
        quiet.current = true
        node.scrollTo({ top, behavior: 'smooth' })
        window.setTimeout(() => {
          if (ref.current && Math.abs(ref.current.scrollTop - top) > 1) ref.current.scrollTop = top
          quiet.current = false
        }, 300)
      }
      const next = values[row]
      if (next != null && next !== value) onChange(next)
    }, 130)
  }

  /** Tasten drehen am Rad, nicht am Zustand: mehrere schnelle Anschläge
   *  gehen sonst verloren, weil der neue Wert erst beim nächsten Rendern
   *  ankommt. Den Wert meldet danach der Scroll-Handler. */
  const jump = (row: number) => {
    const node = ref.current
    if (!node) return
    const target = Math.min(values.length - 1, Math.max(0, row))
    node.scrollTo({ top: target * ITEM, behavior: 'auto' })
  }

  const handleKey = (event: KeyboardEvent) => {
    const node = ref.current
    if (!node) return
    const here = Math.round(node.scrollTop / ITEM)
    const moves: Record<string, number> = {
      ArrowUp: -1,
      ArrowDown: 1,
      PageUp: -5,
      PageDown: 5,
    }
    if (event.key in moves) {
      event.preventDefault()
      jump(here + moves[event.key]!)
      return
    }
    if (event.key === 'Home') {
      event.preventDefault()
      jump(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      jump(values.length - 1)
    }
  }

  return (
    <div
      className="wheel"
      ref={ref}
      onScroll={handleScroll}
      onKeyDown={handleKey}
      tabIndex={0}
      role="spinbutton"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={first}
      aria-valuemax={last}
      aria-valuetext={`${value} ${unit}`}
    >
      <div className="wheel__pad" />
      {values.map((item) => (
        <button
          key={item}
          type="button"
          tabIndex={-1}
          className={`wheel__item${item === value ? ' wheel__item--on' : ''}`}
          // Der Fokus bleibt auf dem Rad selbst; sonst scrollt der Browser
          // die angeklickte Zeile eigenmächtig zurecht.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onChange(item)}
        >
          {item}
        </button>
      ))}
      <div className="wheel__pad" />
    </div>
  )
}

const MINUTES = Array.from({ length: 60 }, (_, index) => index)

type Props = {
  /** Gesamtdauer in Minuten. */
  minutes: number
  onChange: (minutes: number) => void
  /** Kleinste erlaubte Dauer. Eine Session von null Minuten ist keine,
   *  ein Tagesziel von null Minuten dagegen schon: ein freier Tag. */
  min?: number
  /** Größte wählbare Stundenzahl — die Länge des linken Rads. */
  maxHours?: number
}

/** Stunden und Minuten als zwei Räder, wie der Timer auf dem iPhone. */
export function DurationWheel({ minutes, onChange, min = 1, maxHours = 6 }: Props) {
  const hourValues = Array.from({ length: maxHours + 1 }, (_, index) => index)
  const ceiling = maxHours * 60 + 59
  const total = Math.max(min, Math.min(ceiling, Math.round(minutes)))
  const hours = Math.floor(total / 60)
  const mins = total % 60

  // Dreht jemand kurz hintereinander an beiden Rädern, ist der Wert aus den
  // Props noch der alte. Deshalb merken wir uns die eigene letzte Eingabe —
  // sonst überschreibt das zweite Rad die Änderung des ersten.
  const latest = useRef(total)
  useEffect(() => {
    latest.current = total
  }, [total])

  const write = (part: 'hours' | 'minutes', value: number) => {
    const current = latest.current
    const next =
      part === 'hours' ? value * 60 + (current % 60) : Math.floor(current / 60) * 60 + value
    latest.current = Math.max(min, Math.min(ceiling, next))
    onChange(latest.current)
  }

  return (
    <div className="wheels">
      <div className="wheels__labels" aria-hidden="true">
        <span>Stunden</span>
        <span>Minuten</span>
      </div>
      <div className="wheels__row">
        {/* Ein durchgehendes Band hinter beiden Rädern, wie auf dem iPhone. */}
        <div className="wheels__band" aria-hidden="true" />
        <Wheel
          label="Stunden"
          unit="Stunden"
          values={hourValues}
          value={hours}
          onChange={(next) => write('hours', next)}
        />
        <Wheel
          label="Minuten"
          unit="Minuten"
          values={MINUTES}
          value={mins}
          onChange={(next) => write('minutes', next)}
        />
      </div>
    </div>
  )
}
