import { useEffect, useRef, useState } from 'react'

/** Grundlänge einer Zählfahrt in Millisekunden. */
const DURATION = 620

/** Schnell los, sanft ankommen — dasselbe Gefühl wie bei den Balken. */
function easeOut(t: number): number {
  return 1 - (1 - t) ** 3
}

function stillPreferred(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

/**
 * Lässt eine Zahl auf ihren Wert hochlaufen: beim ersten Erscheinen von null,
 * danach von dem Wert, der gerade zu sehen ist.
 *
 * Kommt mitten in der Fahrt ein neuer Wert — etwa weil nebenan eine Session
 * eingetragen wurde —, startet die nächste Fahrt an der aktuellen Stelle.
 * Ein Sprung zurück auf den alten Wert wäre das Einzige, was hier wirklich
 * auffiele.
 */
export function useCountUp(value: number, duration = DURATION): number {
  const [shown, setShown] = useState(0)
  const at = useRef(0)
  const frame = useRef<number | null>(null)

  useEffect(() => {
    if (duration <= 0 || stillPreferred()) {
      at.current = value
      setShown(value)
      return
    }
    const begin = at.current
    const distance = value - begin
    if (distance === 0) return

    const start = performance.now()
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      const current = t >= 1 ? value : begin + distance * easeOut(t)
      at.current = current
      setShown(current)
      if (t < 1) frame.current = requestAnimationFrame(step)
    }
    frame.current = requestAnimationFrame(step)

    return () => {
      if (frame.current != null) cancelAnimationFrame(frame.current)
    }
  }, [value, duration])

  return shown
}
