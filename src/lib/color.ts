import type { Hsl } from './background'

/*
 * Farbumrechnung für den Farbwähler.
 *
 * Gerechnet wird in HSV, nicht in HSL: Im Feld des Wählers liegt quer
 * die Sättigung und hoch der Wert, und beide bleiben beim Ziehen
 * stehen, wo sie sind. In HSL kippt dagegen die Sättigung, sobald man
 * nach oben in Richtung Weiß zieht — das Feld bewegte sich dann unter
 * dem Finger.
 *
 * HSL kann der Wähler trotzdem anzeigen; dafür stehen die beiden
 * Brücken am Ende der Datei.
 */

export interface Rgb {
  /** 0 bis 255. */
  r: number
  g: number
  b: number
}

export interface Hsv {
  /** Farbton, 0 bis 360 Grad. */
  h: number
  /** Sättigung in Prozent. */
  s: number
  /** Hellwert in Prozent. */
  v: number
}

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

/** Auf `digits` Nachkommastellen runden. */
export function round(value: number, digits = 0): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

/**
 * Liest `#abc`, `#aabbcc` und dasselbe ohne Doppelkreuz.
 *
 * Vier- und achtstellige Werte mit Alpha weist der Wähler ab: Die
 * Farben, die hier gewählt werden, decken immer.
 */
export function parseHex(input: string): Rgb | null {
  const raw = input.trim().replace(/^#/, '')
  if (!/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw)) return null
  const full =
    raw.length === 3
      ? raw
          .split('')
          .map((c) => c + c)
          .join('')
      : raw
  return {
    r: Number.parseInt(full.slice(0, 2), 16),
    g: Number.parseInt(full.slice(2, 4), 16),
    b: Number.parseInt(full.slice(4, 6), 16),
  }
}

const byte = (value: number) =>
  Math.round(clamp(value, 0, 255))
    .toString(16)
    .padStart(2, '0')

export function rgbToHex({ r, g, b }: Rgb): string {
  return `#${byte(r)}${byte(g)}${byte(b)}`
}

export function hsvToRgb({ h, s, v }: Hsv): Rgb {
  const hue = (((h % 360) + 360) % 360) / 60
  const sat = clamp(s, 0, 100) / 100
  const val = clamp(v, 0, 100) / 100
  const c = val * sat
  const x = c * (1 - Math.abs((hue % 2) - 1))
  const m = val - c
  const segment = Math.floor(hue) % 6
  const parts: readonly (readonly [number, number, number])[] = [
    [c, x, 0],
    [x, c, 0],
    [0, c, x],
    [0, x, c],
    [x, 0, c],
    [c, 0, x],
  ]
  const [r, g, b] = parts[segment] ?? parts[0] ?? [0, 0, 0]
  return {
    r: Math.round((r + m) * 255),
    g: Math.round((g + m) * 255),
    b: Math.round((b + m) * 255),
  }
}

export function rgbToHsv({ r, g, b }: Rgb): Hsv {
  const red = clamp(r, 0, 255) / 255
  const green = clamp(g, 0, 255) / 255
  const blue = clamp(b, 0, 255) / 255
  const max = Math.max(red, green, blue)
  const min = Math.min(red, green, blue)
  const span = max - min

  let h = 0
  if (span !== 0) {
    if (max === red) h = 60 * (((green - blue) / span) % 6)
    else if (max === green) h = 60 * ((blue - red) / span + 2)
    else h = 60 * ((red - green) / span + 4)
  }
  if (h < 0) h += 360

  return {
    h: round(h, 1),
    s: max === 0 ? 0 : round((span / max) * 100, 1),
    v: round(max * 100, 1),
  }
}

export function hsvToHex(hsv: Hsv): string {
  return rgbToHex(hsvToRgb(hsv))
}

/** Unleserliches wird zu Schwarz — der Wähler darf nie ohne Farbe dastehen. */
export function hexToHsv(hex: string): Hsv {
  return rgbToHsv(parseHex(hex) ?? { r: 0, g: 0, b: 0 })
}

export function hsvToHsl({ h, s, v }: Hsv): Hsl {
  const val = clamp(v, 0, 100) / 100
  const sat = clamp(s, 0, 100) / 100
  const l = val * (1 - sat / 2)
  const sl = l === 0 || l === 1 ? 0 : (val - l) / Math.min(l, 1 - l)
  // Eine Nachkommastelle, nicht ganze Zahlen: Der Weg HSV → HSL → HSV
  // liegt sonst bis zu zwei Stufen je Kanal daneben, und die Farbe
  // wanderte, sobald jemand nur die Anzeige umschaltet.
  return { h: round(((h % 360) + 360) % 360, 1), s: round(sl * 100, 1), l: round(l * 100, 1) }
}

export function hslToHsv({ h, s, l }: Hsl): Hsv {
  const light = clamp(l, 0, 100) / 100
  const sat = clamp(s, 0, 100) / 100
  const v = light + sat * Math.min(light, 1 - light)
  return {
    h: ((h % 360) + 360) % 360,
    s: v === 0 ? 0 : round(2 * (1 - light / v) * 100, 1),
    v: round(v * 100, 1),
  }
}

/**
 * Ob auf der Farbe ein dunkles Häkchen besser steht als ein helles.
 * Gewichtet nach WCAG, nicht nach dem Mittel der drei Kanäle: Grün
 * trägt zur Helligkeit viermal so viel bei wie Blau.
 */
export function isLight({ r, g, b }: Rgb): boolean {
  const channel = (value: number) => {
    const v = clamp(value, 0, 255) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b) > 0.45
}
