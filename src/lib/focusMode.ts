import { useSyncExternalStore } from 'react'

/*
 * Der Konzentrationsmodus: nur der Hintergrund und die laufende Uhr.
 *
 * Ein einziger Schalter, den der Knopf an der Stoppuhr umlegt und den
 * die App auswertet. Er liegt außerhalb von React, weil Knopf und
 * Anzeige weit auseinander sitzen und sonst ein Kontext durch die halbe
 * App müsste, nur um ein Flag zu tragen.
 */

let focused = false
const listeners = new Set<() => void>()

function set(next: boolean): void {
  if (focused === next) return
  focused = next
  for (const listener of [...listeners]) listener()
}

export const enterFocus = () => set(true)
export const leaveFocus = () => set(false)
export const isFocused = () => focused

/** Meldet jede Änderung; gibt eine Funktion zurück, die wieder abmeldet. */
export function onFocusChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** Ob der Konzentrationsmodus gerade an ist; zeichnet bei jeder Änderung neu. */
export function useFocusMode(): boolean {
  return useSyncExternalStore(onFocusChange, isFocused, isFocused)
}
