/*
 * Der Farbblitz beim Start des Timers.
 *
 * Ein Schein läuft von der oberen linken Ecke über den ganzen Bildschirm,
 * zieht sich dann an die Ränder zurück und verklingt. Das hier ist nur die
 * zeitliche Kurve und der Draht zwischen Auslöser und Anzeige; gezeichnet
 * wird in `StartFlash`.
 *
 * Absichtlich nur ein einziger, weicher Anstieg und Abfall über knapp zwei
 * Sekunden, kein Flackern: Das ist angenehmer und für lichtempfindliche
 * Menschen unbedenklich.
 */

/** Wie lange der Blitz insgesamt dauert, in Sekunden. */
export const FLASH_SECONDS = 2

export interface FlashLevels {
  /** Wie weit der Schein gelaufen ist: 0 in der Ecke, über 1 ist alles erreicht. */
  front: number
  /** Stärke des flächigen Scheins, 0 bis 1. */
  fill: number
  /** Stärke des Leuchtens an den Rändern, 0 bis 1. */
  edge: number
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value))

function smoothstep(from: number, to: number, value: number): number {
  const t = clamp01((value - from) / (to - from))
  return t * t * (3 - 2 * t)
}

/** Der Zustand des Blitzes `seconds` Sekunden nach dem Start. */
export function flashLevels(seconds: number): FlashLevels {
  const t = Math.max(0, seconds)
  const run = clamp01(t / 0.6)
  return {
    // Schnell los, am Ende langsam: der Schein läuft aus.
    front: (1 - Math.pow(1 - run, 3)) * 1.3,
    fill: smoothstep(0, 0.25, t) * (1 - smoothstep(0.4, 1.15, t)),
    edge: smoothstep(0.05, 0.5, t) * (1 - smoothstep(0.9, FLASH_SECONDS, t)),
  }
}

const EVENT = 'lern-tracker:screen-flash'

/** Löst den Blitz aus. Wer ihn zeigt, hört mit `onScreenFlash` zu. */
export function flashScreen(): void {
  window.dispatchEvent(new Event(EVENT))
}

export function onScreenFlash(listener: () => void): () => void {
  window.addEventListener(EVENT, listener)
  return () => window.removeEventListener(EVENT, listener)
}
