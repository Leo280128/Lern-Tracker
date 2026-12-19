/*
 * Die Farben des wabernden Rings hinter dem Timer.
 *
 * Der Ring und der Blitz beim Start des Timers sollen genau dieselben Farben
 * haben, also steht die Vorlage und ihre Drehung hier an einer einzigen
 * Stelle. Der Ring-Shader setzt sie als Konstanten ein, der Blitz liest sie
 * als Zahlen.
 */

export type Vec3 = [number, number, number]

/** Die drei Farben der Vorlage: Violett, Türkis und ein tiefes Blau. */
export const ORB_BASE: { violet: Vec3; cyan: Vec3; deep: Vec3 } = {
  violet: [0.611765, 0.262745, 0.996078],
  cyan: [0.298039, 0.760784, 0.913725],
  deep: [0.062745, 0.078431, 0.6],
}

/**
 * Farbdrehung für den Ring. Die Vorlage kommt in Violett und Türkis;
 * gedreht liegt sie auf dem Rosa und Blau der App, damit der Timer nicht
 * aussieht wie aus einer anderen Anwendung.
 */
export const ORB_HUE = -42

const clamp01 = (value: number) => Math.min(1, Math.max(0, value))

/**
 * Dreht eine Farbe im YIQ-Raum, wie es der Shader tut (`adjustHue`). Dort
 * wird nicht begrenzt, sondern erst später; hier ist das Ergebnis
 * gleich begrenzt, weil es als Anzeigefarbe gebraucht wird.
 */
export function shiftHue([r, g, b]: Vec3, degrees: number): Vec3 {
  const y = 0.299 * r + 0.587 * g + 0.114 * b
  const i = 0.596 * r - 0.274 * g - 0.322 * b
  const q = 0.211 * r - 0.523 * g + 0.312 * b
  const angle = (degrees * Math.PI) / 180
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const i2 = i * cos - q * sin
  const q2 = i * sin + q * cos
  return [
    clamp01(y + 0.956 * i2 + 0.621 * q2),
    clamp01(y - 0.272 * i2 - 0.647 * q2),
    clamp01(y - 1.106 * i2 + 1.703 * q2),
  ]
}

/** Die drei Ringfarben, so wie man sie sieht. */
export function orbPalette(hue = ORB_HUE): { violet: Vec3; cyan: Vec3; deep: Vec3 } {
  return {
    violet: shiftHue(ORB_BASE.violet, hue),
    cyan: shiftHue(ORB_BASE.cyan, hue),
    deep: shiftHue(ORB_BASE.deep, hue),
  }
}

/** Eine Farbe als GLSL-Ausdruck. */
export function glslVec3([r, g, b]: Vec3): string {
  return `vec3(${r.toFixed(6)}, ${g.toFixed(6)}, ${b.toFixed(6)})`
}
