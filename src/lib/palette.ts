/**
 * Kategoriale Palette für Fächer. Die Reihenfolge der Slots ist der
 * Sicherheitsmechanismus gegen Farbfehlsichtigkeit — sie wird nie rotiert und
 * nie um generierte Farbtöne erweitert. Beide Modi sind getrennt gewählt und
 * gegen ihre jeweilige Flächenfarbe geprüft: Helligkeitsband, Sättigungs-
 * untergrenze, Farbfehlsichtigkeit und Kontrast bestehen in beiden Modi über
 * die adjacent-Pairlist.
 *
 * Gewählt sind bewusst keine Grundfarben — Indigo, Petrol, Bernstein und
 * Beere statt Blau, Grün, Orange und Gelb. Entsättigen ging nicht: unter
 * einer Sättigung von 0,10 lesen sich die Flächen als Grau und sind nicht
 * mehr auseinanderzuhalten.
 */
export interface SeriesSlot {
  slot: number
  label: string
  light: string
  dark: string
}

export const SERIES_SLOTS: readonly SeriesSlot[] = [
  { slot: 1, label: 'Indigo', light: '#6366f1', dark: '#8186f5' },
  { slot: 2, label: 'Petrol', light: '#0d9488', dark: '#14a89a' },
  { slot: 3, label: 'Bernstein', light: '#d97706', dark: '#d18a33' },
  { slot: 4, label: 'Beere', light: '#be185d', dark: '#e05588' },
  { slot: 5, label: 'Azur', light: '#0284c7', dark: '#3b9bd9' },
  { slot: 6, label: 'Oliv', light: '#65a30d', dark: '#6f9630' },
  { slot: 7, label: 'Violett', light: '#9333ea', dark: '#a87bea' },
  { slot: 8, label: 'Rot', light: '#dc2626', dark: '#e86a6a' },
] as const

export const MAX_SERIES = SERIES_SLOTS.length

/** CSS-Variable des Slots — der Theme-Wechsel passiert dadurch im Stylesheet. */
export function seriesColor(slot: number): string {
  const safe = Math.min(Math.max(Math.round(slot), 1), MAX_SERIES)
  return `var(--series-${safe})`
}

/** Farbe für die Sammelkategorie „Sonstige“, wenn mehr als 8 Fächer aktiv sind. */
export const OTHER_COLOR = 'var(--ink-muted)'

/**
 * Auf welchen Flächen liest sich dunkle Schrift besser als helle? Bei dieser
 * Palette auf keiner — alle acht sind dunkel genug für weißen Text.
 */
const DARK_INK_SLOTS: number[] = []

export function inkOnFill(slot: number): 'light' | 'dark' {
  return DARK_INK_SLOTS.includes(slot) ? 'dark' : 'light'
}

/** Erster noch unbenutzter Slot, damit neue Fächer sich nicht doppeln. */
export function nextFreeSlot(used: number[]): number {
  for (let slot = 1; slot <= MAX_SERIES; slot++) {
    if (!used.includes(slot)) return slot
  }
  return ((used.length % MAX_SERIES) + 1)
}

/**
 * Sequenzielle Blau-Rampe für die Heatmap: hell → dunkel im Light-Modus,
 * dunkel → hell im Dark-Modus. In beiden Fällen monoton, damit „wenig“ immer
 * zur Fläche hin zurücktritt.
 */
export const HEATMAP_STEPS = 6

export function heatmapColor(level: number): string {
  if (level <= 0) return 'var(--heat-0)'
  return `var(--heat-${Math.min(level, HEATMAP_STEPS)})`
}

/** Ordnet Minuten einer Stufe 0…6 zu — relativ zum stärksten Tag im Zeitraum. */
export function heatLevel(minutes: number, max: number): number {
  if (minutes <= 0 || max <= 0) return 0
  return Math.max(1, Math.ceil((minutes / max) * HEATMAP_STEPS))
}

/**
 * Paare, die nebeneinander nicht sicher unterscheidbar sind. Geprüft über alle
 * Kombinationen in beiden Modi; getrennt durch einen anderen Block sind alle
 * drei unproblematisch:
 *
 *   1 ↔ 7  Indigo und Violett, im dunklen Modus schon für Normalsicht zu nah
 *   4 ↔ 8  Beere und Rot, im hellen Modus
 *   3 ↔ 6  Bernstein und Oliv, bei Rotsehschwäche praktisch gleich
 *
 * Die ersten vier Slots — die vier Startfächer — stoßen sich untereinander
 * nicht.
 */
const CONFLICTING: readonly (readonly [number, number])[] = [
  [1, 7],
  [4, 8],
  [3, 6],
]

function conflicts(a: number | undefined, b: number | undefined): boolean {
  if (a == null || b == null) return false
  return CONFLICTING.some(([x, y]) => (a === x && b === y) || (a === y && b === x))
}

/**
 * Bringt aneinandergrenzende Flächen in die Palettenreihenfolge und schiebt,
 * wenn möglich, einen anderen Block zwischen ein kritisches Paar.
 */
export function arrangeSlots<T>(items: T[], slotOf: (item: T) => number): T[] {
  const out = [...items].sort((a, b) => slotOf(a) - slotOf(b))

  for (let i = 0; i + 1 < out.length; i++) {
    const left = out[i] as T
    const right = out[i + 1] as T
    if (!conflicts(slotOf(left), slotOf(right))) continue

    // Einen Block suchen, der zwischen die beiden passt — gleich, ob er davor
    // oder dahinter liegt. Nur vorwärts zu suchen übersah den Fall, dass das
    // kollidierende Paar am Ende steht und der rettende Block davor.
    const filler = out.findIndex(
      (candidate, j) =>
        j !== i &&
        j !== i + 1 &&
        !conflicts(slotOf(left), slotOf(candidate)) &&
        !conflicts(slotOf(candidate), slotOf(right)),
    )
    if (filler === -1) continue

    const [moved] = out.splice(filler, 1)
    // Lag der Block davor, rutschen left und right um eine Stelle nach vorn.
    out.splice(filler < i ? i : i + 1, 0, moved as T)
  }

  return out
}
