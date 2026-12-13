/**
 * Der bewegte Hintergrund — gefaltete Glasscheiben, die hinter allem
 * liegen.
 *
 * Die Einstellungen gehören dem Gerät, nicht dem Konto: Was auf dem
 * großen Bildschirm schön ist, kostet auf dem iPad Strom, und die
 * Farben hängen am Modus. Darum stehen sie im `meta`-Speicher und
 * fahren nicht mit dem Sync mit.
 */

export interface BackgroundColors {
  /** Der Körper der Scheiben. */
  color1: string
  /** Der Grund dahinter. */
  color2: string
  /** Die beleuchteten Kanten. */
  color3: string
}

export interface BackgroundPrefs {
  on: boolean
  /** Tempo. 0 friert das Bild ein — dann läuft auch keine Schleife mehr. */
  speed: number
  /** Wie dicht die Falten liegen. Größer heißt mehr und kleinere. */
  scale: number
  /** Filmkorn. */
  noise: number
  /**
   * Wie stark der Grund hinter die Oberfläche tritt. 0 heißt: volle
   * Farbe. Darüber liegt ein Schleier in der Farbe des ruhenden
   * Untergrunds — ohne ihn steht die Schrift neben den Karten auf einem
   * wandernden Lichtband und ist mal da, mal weg.
   */
  veil: number
  light: BackgroundColors
  dark: BackgroundColors
}

export const BACKGROUND_DEFAULTS: BackgroundPrefs = {
  on: true,
  speed: 0.5,
  scale: 1,
  noise: 0.12,
  veil: 0.55,
  // Hell: ein heller Grund, sonst stünde die dunkle Schrift auf Nacht.
  light: { color1: '#aeb8cc', color2: '#eef0f4', color3: '#ffffff' },
  dark: { color1: '#1e3cc8', color2: '#06081e', color3: '#96d7ff' },
}

export const BACKGROUND_RANGE = {
  speed: { min: 0, max: 1.5, step: 0.05 },
  scale: { min: 0.4, max: 2.5, step: 0.05 },
  noise: { min: 0, max: 0.5, step: 0.01 },
  veil: { min: 0, max: 0.9, step: 0.05 },
} as const

const HEX = /^#[0-9a-f]{6}$/i

function clamp(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

/** Dreistellige Kurzform auf sechs Stellen bringen, Unsinn verwerfen. */
export function cleanColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback
  const raw = value.trim()
  const short = /^#[0-9a-f]{3}$/i
  if (short.test(raw)) {
    const [, r, g, b] = raw
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase()
  }
  return HEX.test(raw) ? raw.toLowerCase() : fallback
}

function colors(value: unknown, fallback: BackgroundColors): BackgroundColors {
  const source = (value ?? {}) as Partial<BackgroundColors>
  return {
    color1: cleanColor(source.color1, fallback.color1),
    color2: cleanColor(source.color2, fallback.color2),
    color3: cleanColor(source.color3, fallback.color3),
  }
}

/**
 * Macht aus dem, was im Speicher stand, verlässliche Werte: fehlende
 * Felder kommen aus den Standardwerten, Zahlen werden in ihre Grenzen
 * gezwungen, kaputte Farben verworfen.
 */
export function normalizeBackground(value: unknown): BackgroundPrefs {
  const source = (value ?? {}) as Partial<BackgroundPrefs>
  return {
    on: typeof source.on === 'boolean' ? source.on : BACKGROUND_DEFAULTS.on,
    speed: clamp(
      source.speed,
      BACKGROUND_DEFAULTS.speed,
      BACKGROUND_RANGE.speed.min,
      BACKGROUND_RANGE.speed.max,
    ),
    scale: clamp(
      source.scale,
      BACKGROUND_DEFAULTS.scale,
      BACKGROUND_RANGE.scale.min,
      BACKGROUND_RANGE.scale.max,
    ),
    noise: clamp(
      source.noise,
      BACKGROUND_DEFAULTS.noise,
      BACKGROUND_RANGE.noise.min,
      BACKGROUND_RANGE.noise.max,
    ),
    veil: clamp(
      source.veil,
      BACKGROUND_DEFAULTS.veil,
      BACKGROUND_RANGE.veil.min,
      BACKGROUND_RANGE.veil.max,
    ),
    light: colors(source.light, BACKGROUND_DEFAULTS.light),
    dark: colors(source.dark, BACKGROUND_DEFAULTS.dark),
  }
}

/** Was eine Änderung enthalten darf: Farben auch einzeln. */
export type BackgroundPatch = Partial<Omit<BackgroundPrefs, 'light' | 'dark'>> & {
  light?: Partial<BackgroundColors>
  dark?: Partial<BackgroundColors>
}

/** Eine Änderung einarbeiten — die Farben eine Ebene tief. */
export function mergeBackground(
  current: BackgroundPrefs,
  patch: BackgroundPatch,
): BackgroundPrefs {
  return normalizeBackground({
    ...current,
    ...patch,
    light: { ...current.light, ...(patch.light ?? {}) },
    dark: { ...current.dark, ...(patch.dark ?? {}) },
  })
}

/** Die Farben, die zum gerade sichtbaren Modus gehören. */
export function colorsFor(prefs: BackgroundPrefs, dark: boolean): BackgroundColors {
  return dark ? prefs.dark : prefs.light
}
