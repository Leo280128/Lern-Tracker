/**
 * Weiche Übergänge für die bewegten Hintergründe.
 *
 * Ein Regler, ein Wetterwechsel oder der Wechsel zwischen hell und dunkel
 * setzt nur das Ziel. Das Bild läuft ihm Bild für Bild nach, statt zu
 * springen: schnell am Anfang, sanft am Ende.
 */

/** Wie zügig ein Wert seinem Ziel folgt. Bei 4 ist er nach gut einer Sekunde da. */
export const EASE_RATE = 4

/** Ein Schritt von `current` auf `target` zu, für `dt` Sekunden. */
export function approach(current: number, target: number, dt: number, rate = EASE_RATE): number {
  const next = current + (target - current) * (1 - Math.exp(-dt * rate))
  return Math.abs(target - next) < 1e-4 ? target : next
}

export type Vec3 = [number, number, number]

/** Dasselbe für eine Farbe, Kanal für Kanal. */
export function approachVec3(current: Vec3, target: Vec3, dt: number, rate = EASE_RATE): Vec3 {
  return [
    approach(current[0], target[0], dt, rate),
    approach(current[1], target[1], dt, rate),
    approach(current[2], target[2], dt, rate),
  ]
}

export function sameVec3(a: Vec3, b: Vec3): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2]
}

export function mixVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}
