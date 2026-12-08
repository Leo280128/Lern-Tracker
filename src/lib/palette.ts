/**
 * Kategoriale Palette für Fächer. Die Reihenfolge der Slots ist der
 * Sicherheitsmechanismus gegen Farbfehlsichtigkeit — sie wird nie rotiert und
 * nie um generierte Farbtöne erweitert. Beide Modi sind getrennt gewählt und
 * gegen ihre jeweilige Flächenfarbe geprüft (adjacent-Pairlist, alle Checks
 * bestanden; im Light-Modus liegen vier Slots unter 3:1 Kontrast, deshalb
 * tragen alle Diagramme sichtbare Namens- und Wertbeschriftungen).
 */
export interface SeriesSlot {
  slot: number
  label: string
  light: string
  dark: string
}

export const SERIES_SLOTS: readonly SeriesSlot[] = [
  { slot: 1, label: 'Blau', light: '#257de0', dark: '#338ced' },
  { slot: 2, label: 'Orange', light: '#f47230', dark: '#e76624' },
  { slot: 3, label: 'Türkis', light: '#00b894', dark: '#00a888' },
  { slot: 4, label: 'Gelb', light: '#f2a600', dark: '#d28e05' },
  { slot: 5, label: 'Magenta', light: '#ee7fac', dark: '#e24d8b' },
  { slot: 6, label: 'Grün', light: '#008a17', dark: '#0aac23' },
  { slot: 7, label: 'Violett', light: '#6a4ce2', dark: '#9887ef' },
  { slot: 8, label: 'Rot', light: '#ec4647', dark: '#eb6263' },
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
 * Auf welchen Flächen liest sich dunkle Schrift besser als helle? Gelb ist
 * zu hell für weißen Text.
 */
const DARK_INK_SLOTS = [4]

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
 * Paare, die nebeneinander nicht sicher unterscheidbar sind. Orange und Gelb
 * verfehlen als direkte Nachbarn sowohl die Normalsicht- als auch die
 * Farbfehlsichtigkeits-Schwelle; getrennt durch einen anderen Block sind beide
 * unproblematisch.
 */
const CONFLICTING: readonly (readonly [number, number])[] = [[2, 4]]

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
    if (!conflicts(slotOf(out[i] as T), slotOf(out[i + 1] as T))) continue
    const swapWith = out.findIndex(
      (candidate, j) =>
        j > i + 1 &&
        !conflicts(slotOf(out[i] as T), slotOf(candidate)) &&
        !conflicts(slotOf(candidate), slotOf(out[i + 2] as T)),
    )
    if (swapWith === -1) continue
    const tmp = out[i + 1] as T
    out[i + 1] = out[swapWith] as T
    out[swapWith] = tmp
  }

  return out
}
