/*
 * Der Farbblitz beim Start des Timers.
 *
 * Ein Schein läuft vom Startknopf über den ganzen Bildschirm,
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
  const run = clamp01(t / 0.9)
  return {
    // Schnell los, am Ende langsam: der Schein läuft aus.
    front: (1 - Math.pow(1 - run, 2)) * 1.3,
    fill: smoothstep(0, 0.3, t) * (1 - smoothstep(0.55, 1.3, t)),
    edge: smoothstep(0.1, 0.6, t) * (1 - smoothstep(1.0, FLASH_SECONDS, t)),
  }
}

/** Von wo der Schein ausgeht, als Bruchteil des Fensters: (0, 0) ist oben links, (1, 1) unten rechts. */
export interface FlashOrigin {
  x: number
  y: number
}

/** Die Mitte eines Rechtecks (etwa eines Knopfs) als Ursprung des Blitzes. */
export function flashOriginOf(
  rect: { left: number; top: number; width: number; height: number },
  viewportWidth: number,
  viewportHeight: number,
): FlashOrigin {
  const x = (rect.left + rect.width / 2) / Math.max(viewportWidth, 1)
  const y = (rect.top + rect.height / 2) / Math.max(viewportHeight, 1)
  return { x: clamp01(x), y: clamp01(y) }
}

/** Ohne Angabe geht der Schein von der Mitte aus. */
const CENTER: FlashOrigin = { x: 0.5, y: 0.5 }

type Listener = (origin: FlashOrigin) => void
const listeners = new Set<Listener>()

/** Löst den Blitz aus. Wer ihn zeigt, hört mit `onScreenFlash` zu. */
export function flashScreen(origin: FlashOrigin = CENTER): void {
  for (const listener of [...listeners]) listener(origin)
}

export function onScreenFlash(listener: Listener): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
