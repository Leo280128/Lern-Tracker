/** Der Zeigereffekt von Apples App-Symbolen: was unter dem Cursor liegt,
 *  wird ein wenig größer und neigt sich dorthin, wo der Zeiger steht —
 *  es geht also mit, statt stur liegen zu bleiben.
 *
 *  Mit dem Finger gibt es keinen Zeiger, den man verfolgen könnte. Welches
 *  Gerät gerade zeigt, steht am Ereignis selbst: `pointerType`. Danach
 *  richtet sich der Effekt, und nach nichts sonst.
 *
 *  Vorher stand hier zusätzlich `(hover: hover) and (pointer: fine)`, und
 *  genau daran lag es, dass am iPad nichts passierte: diese Abfragen
 *  beschreiben das *erste* Eingabegerät, und das bleibt dort der Finger,
 *  auch wenn ein Magic Keyboard mit Trackpad hängt. Die Frage „gibt es
 *  einen Zeiger?“ war ohnehin die falsche — richtig ist „hat sich gerade
 *  einer bewegt?“, und die beantwortet jedes Ereignis von selbst. */

/** Alles, was sich angefahren anfühlen soll. Verschachtelt gewinnt das
 *  innerste Element: wer auf einen Wochentag in der Karte zeigt, bewegt
 *  den Tag und nicht die ganze Karte. */
const TARGETS = [
  '.card',
  '.btn',
  '.chip',
  '.nav__item',
  '.side__item',
  '.segmented__btn',
  '.skyline__day',
  '.goalweek__day',
].join(',')

const ON = 'is-pointed'

/** Wer das setzt, bleibt liegen — samt allem, was darin steckt. Das
 *  Kalenderblatt etwa: Ein Raster, in dem man Tage und Stunden trifft,
 *  darf sich unter dem Zeiger nicht neigen, sonst zielt man daneben. */
const OFF = '[data-magnet="off"]'

function clear(element: HTMLElement): void {
  element.classList.remove(ON)
  element.style.removeProperty('--mx')
  element.style.removeProperty('--my')
}

export function startPointerMagnet(): () => void {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)')

  let current: HTMLElement | null = null
  let pending: { element: HTMLElement; x: number; y: number } | null = null
  let frame: number | null = null

  const drop = () => {
    if (current) clear(current)
    current = null
    pending = null
    if (frame !== null) {
      cancelAnimationFrame(frame)
      frame = null
    }
  }

  /** Gemessen und geschrieben wird gesammelt im Frame — ein `pointermove`
   *  kommt öfter als der Bildschirm sich erneuert. */
  const paint = () => {
    frame = null
    const next = pending
    pending = null
    if (!next || !next.element.isConnected) return
    const box = next.element.getBoundingClientRect()
    if (box.width === 0 || box.height === 0) return
    const mx = (next.x - (box.left + box.width / 2)) / (box.width / 2)
    const my = (next.y - (box.top + box.height / 2)) / (box.height / 2)
    next.element.style.setProperty('--mx', clamp(mx).toFixed(3))
    next.element.style.setProperty('--my', clamp(my).toFixed(3))
    next.element.classList.add(ON)
  }

  const move = (event: PointerEvent) => {
    if (event.pointerType === 'touch' || still.matches) {
      if (current) drop()
      return
    }
    const found =
      event.target instanceof Element ? event.target.closest<HTMLElement>(TARGETS) : null
    const target = found && found.closest(OFF) ? null : found
    if (target !== current) {
      if (current) clear(current)
      current = target
    }
    if (!target) {
      pending = null
      return
    }
    pending = { element: target, x: event.clientX, y: event.clientY }
    if (frame === null) frame = requestAnimationFrame(paint)
  }

  window.addEventListener('pointermove', move, { passive: true })
  /* Verlässt der Zeiger das Fenster oder rutscht der Inhalt unter ihm
     weg, ist die gemessene Position nichts mehr wert. */
  document.documentElement.addEventListener('pointerleave', drop, { passive: true })
  window.addEventListener('blur', drop)
  document.addEventListener('scroll', drop, { capture: true, passive: true })

  return () => {
    window.removeEventListener('pointermove', move)
    document.documentElement.removeEventListener('pointerleave', drop)
    window.removeEventListener('blur', drop)
    document.removeEventListener('scroll', drop, { capture: true })
    drop()
  }
}

/** −1 am linken bzw. oberen Rand, +1 am rechten bzw. unteren. */
function clamp(value: number): number {
  return Math.max(-1, Math.min(1, value))
}
