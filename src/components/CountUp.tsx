import { useCountUp } from '../lib/useCountUp'

interface Props {
  /** Zielwert, in der Einheit, die `format` erwartet. */
  value: number
  format: (value: number) => string
  /** Länge der Fahrt in Millisekunden; 0 schaltet sie ab. */
  duration?: number
}

/**
 * Eine Zahl, die beim Erscheinen auf ihren Wert hochläuft. Ohne eigenes
 * Element, damit sie überall dort stehen kann, wo vorher der fertige Text
 * stand, ohne das Layout zu verändern.
 */
export function CountUp({ value, format, duration }: Props) {
  const shown = useCountUp(value, duration)
  return <>{format(Math.round(shown))}</>
}
