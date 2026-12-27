/**
 * Der bewegte Hintergrund — gefaltete Glasscheiben oder ein Wolkenhimmel,
 * die hinter allem liegen.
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

/**
 * Welches Bild läuft: die gefalteten Glasscheiben oder Wolken, die über
 * einen blauen Himmel ziehen.
 */
export type BackgroundKind = 'glass' | 'clouds'

export const BACKGROUND_KINDS: readonly BackgroundKind[] = ['glass', 'clouds']

/** Die Regler eines Bildes. */
export interface BackgroundTuning {
  /** Tempo. 0 friert das Bild ein — dann läuft auch keine Schleife mehr. */
  speed: number
  /**
   * Bei den Scheiben: wie dicht die Falten liegen, größer heißt mehr und
   * kleinere. Bei den Wolken: wie groß sie sind.
   */
  scale: number
  /**
   * Wie stark der Grund hinter die Oberfläche tritt. 0 heißt: volle
   * Farbe. Darüber liegt ein Schleier in der Farbe des ruhenden
   * Untergrunds — ohne ihn steht die Schrift neben den Karten auf einem
   * wandernden Lichtband und ist mal da, mal weg.
   */
  veil: number
}

export interface BackgroundPrefs {
  on: boolean
  kind: BackgroundKind
  /**
   * Jedes Bild hat seine eigenen Regler. Was die Scheiben ruhig macht —
   * ein dichter Schleier —, macht die Wolken milchig.
   */
  tuning: Record<BackgroundKind, BackgroundTuning>
  /**
   * Wie schnell die Flocken fallen, wenn es vor den Wolken schneit. 1 ist so
   * schnell wie in echt, darunter ist es eine Zeitlupe.
   */
  snowSpeed: number
  light: BackgroundColors
  dark: BackgroundColors
}

export const BACKGROUND_DEFAULTS: BackgroundPrefs = {
  on: true,
  kind: 'glass',
  tuning: {
    glass: { speed: 0.5, scale: 1, veil: 0.55 },
    // Wolken sollen klar stehen: kaum Schleier.
    clouds: { speed: 0.5, scale: 1, veil: 0.1 },
  },
  // Hinter der Arbeit soll es ganz entspannt schneien.
  snowSpeed: 0.5,
  // Hell: ein heller Grund, sonst stünde die dunkle Schrift auf Nacht.
  light: { color1: '#aeb8cc', color2: '#eef0f4', color3: '#ffffff' },
  dark: { color1: '#1e3cc8', color2: '#06081e', color3: '#96d7ff' },
}

/** Die Regler laufen stufenlos: `step` ist nur so fein, dass man keine Stufe spürt. */
export const BACKGROUND_RANGE = {
  speed: { min: 0, max: 1.5, step: 0.001 },
  scale: { min: 0.4, max: 2.5, step: 0.001 },
  veil: { min: 0, max: 0.9, step: 0.001 },
  // Nicht bis 0: Flocken, die in der Luft stehen, sähen kaputt aus.
  snowSpeed: { min: 0.1, max: 1.5, step: 0.001 },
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

function tuning(value: unknown, fallback: BackgroundTuning): BackgroundTuning {
  const source = (value ?? {}) as Partial<BackgroundTuning>
  const R = BACKGROUND_RANGE
  return {
    speed: clamp(source.speed, fallback.speed, R.speed.min, R.speed.max),
    scale: clamp(source.scale, fallback.scale, R.scale.min, R.scale.max),
    veil: clamp(source.veil, fallback.veil, R.veil.min, R.veil.max),
  }
}

/**
 * Macht aus dem, was im Speicher stand, verlässliche Werte: fehlende
 * Felder kommen aus den Standardwerten, Zahlen werden in ihre Grenzen
 * gezwungen, kaputte Farben verworfen.
 */
export function normalizeBackground(value: unknown): BackgroundPrefs {
  const source = (value ?? {}) as Partial<BackgroundPrefs>
  const tunings = (source.tuning ?? {}) as Partial<Record<BackgroundKind, unknown>>
  return {
    on: typeof source.on === 'boolean' ? source.on : BACKGROUND_DEFAULTS.on,
    kind: BACKGROUND_KINDS.includes(source.kind as BackgroundKind)
      ? (source.kind as BackgroundKind)
      : BACKGROUND_DEFAULTS.kind,
    tuning: {
      // Früher gab es nur die Scheiben, und ihre Regler standen ganz oben.
      // Wer sie so gespeichert hat, behält sie.
      glass: tuning(tunings.glass ?? source, BACKGROUND_DEFAULTS.tuning.glass),
      clouds: tuning(tunings.clouds, BACKGROUND_DEFAULTS.tuning.clouds),
    },
    snowSpeed: clamp(
      source.snowSpeed,
      BACKGROUND_DEFAULTS.snowSpeed,
      BACKGROUND_RANGE.snowSpeed.min,
      BACKGROUND_RANGE.snowSpeed.max,
    ),
    light: colors(source.light, BACKGROUND_DEFAULTS.light),
    dark: colors(source.dark, BACKGROUND_DEFAULTS.dark),
  }
}

/** Die Regler des Bildes, das gerade gewählt ist. */
export function activeTuning(prefs: BackgroundPrefs): BackgroundTuning {
  return prefs.tuning[prefs.kind]
}

/** Eine Änderung an den Reglern eines Bildes, als Patch. */
export function tuningPatch(kind: BackgroundKind, patch: Partial<BackgroundTuning>): BackgroundPatch {
  return { tuning: { [kind]: patch } }
}

/**
 * Eine gemerkte Farbkombi: die drei Farben für beide Modi. Tempo, Falten
 * und Co. gehören nicht dazu — gemerkt wird nur, wie es aussieht.
 */
export interface BackgroundPreset {
  light: BackgroundColors
  dark: BackgroundColors
}

/** Wie viele Plätze es für Farbkombis gibt. */
export const PRESET_SLOTS = 4

/** Aus dem Speicher wieder vier verlässliche Plätze machen. */
export function normalizePresets(value: unknown): (BackgroundPreset | null)[] {
  const list = Array.isArray(value) ? value : []
  return Array.from({ length: PRESET_SLOTS }, (_, index) => {
    const entry = list[index] as Partial<BackgroundPreset> | null | undefined
    if (!entry || typeof entry !== 'object') return null
    return {
      light: colors(entry.light, BACKGROUND_DEFAULTS.light),
      dark: colors(entry.dark, BACKGROUND_DEFAULTS.dark),
    }
  })
}

/** Gleiche Farben? Für die Markierung des Platzes, der gerade gilt. */
export function samePreset(a: BackgroundPreset, prefs: BackgroundPrefs): boolean {
  const same = (x: BackgroundColors, y: BackgroundColors) =>
    x.color1 === y.color1 && x.color2 === y.color2 && x.color3 === y.color3
  return same(a.light, prefs.light) && same(a.dark, prefs.dark)
}

/** Was eine Änderung enthalten darf: Farben und Regler auch einzeln. */
export type BackgroundPatch = Partial<Pick<BackgroundPrefs, 'on' | 'kind' | 'snowSpeed'>> & {
  tuning?: Partial<Record<BackgroundKind, Partial<BackgroundTuning>>>
  light?: Partial<BackgroundColors>
  dark?: Partial<BackgroundColors>
}

/** Eine Änderung einarbeiten — Farben und Regler eine Ebene tief. */
export function mergeBackground(
  current: BackgroundPrefs,
  patch: BackgroundPatch,
): BackgroundPrefs {
  return normalizeBackground({
    ...current,
    ...patch,
    tuning: {
      glass: { ...current.tuning.glass, ...(patch.tuning?.glass ?? {}) },
      clouds: { ...current.tuning.clouds, ...(patch.tuning?.clouds ?? {}) },
    },
    light: { ...current.light, ...(patch.light ?? {}) },
    dark: { ...current.dark, ...(patch.dark ?? {}) },
  })
}

/** Die Farben, die zum gerade sichtbaren Modus gehören. */
export function colorsFor(prefs: BackgroundPrefs, dark: boolean): BackgroundColors {
  return dark ? prefs.dark : prefs.light
}

/* --- Farben als Ton, Sättigung, Helligkeit ---------------------------
 *
 * Der Farbwähler des Browsers ist auf dem Mac ein Raster fertiger
 * Farben; der freie Regler kommt erst hinter „Farben einblenden“. Zwei
 * Klicks für etwas, das hier die Hauptsache ist. Darum rechnet die App
 * die Farbe selbst um und zeigt drei eigene Regler.
 */

export interface Hsl {
  /** Farbton, 0 bis 360 Grad. */
  h: number
  /** Sättigung in Prozent. */
  s: number
  /** Helligkeit in Prozent. */
  l: number
}

/** Sechsstellige Farbe in ihre drei Zahlen zerlegen. */
export function hexToHsl(hex: string): Hsl {
  const clean = cleanColor(hex, '#000000').slice(1)
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255

  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const span = max - min
  const l = (max + min) / 2

  if (span === 0) return { h: 0, s: 0, l: Math.round(l * 100) }

  const s = span / (1 - Math.abs(2 * l - 1))
  let h: number
  if (max === r) h = ((g - b) / span) % 6
  else if (max === g) h = (b - r) / span + 2
  else h = (r - g) / span + 4

  return {
    h: Math.round(((h * 60) % 360 + 360) % 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  }
}

/** Und zurück. */
export function hslToHex({ h, s, l }: Hsl): string {
  const hue = ((h % 360) + 360) % 360
  const sat = Math.min(100, Math.max(0, s)) / 100
  const light = Math.min(100, Math.max(0, l)) / 100

  const c = (1 - Math.abs(2 * light - 1)) * sat
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1))
  const m = light - c / 2

  const [r, g, b] =
    hue < 60
      ? [c, x, 0]
      : hue < 120
        ? [x, c, 0]
        : hue < 180
          ? [0, c, x]
          : hue < 240
            ? [0, x, c]
            : hue < 300
              ? [x, 0, c]
              : [c, 0, x]

  const byte = (value: number) =>
    Math.round((value + m) * 255)
      .toString(16)
      .padStart(2, '0')

  return `#${byte(r)}${byte(g)}${byte(b)}`
}
