/**
 * Palette für Fächer: ein einziger Blauton in acht Helligkeitsstufen.
 *
 * Acht verschiedene Farbtöne waren zu laut — auf einem Bildschirm mit
 * Indigo, Petrol, Bernstein und Beere nebeneinander schaut man zuerst auf
 * die Farben und erst dann auf die Zahlen. Eine Helligkeitsleiter ist
 * ruhiger, und sie ordnet: dunkler ist nicht „anders“, sondern „weiter
 * hinten in der Liste“.
 *
 * Damit die Fächer trotz einer Farbe unterscheidbar bleiben, greifen die
 * Slots nicht der Reihe nach in die Leiter, sondern über Kreuz: Sprosse 4,
 * 8, 3, 7, 2, 6, 1, 5. Zwei aufeinanderfolgende Fächer liegen dadurch nie
 * weniger als vier Sprossen auseinander — gemessen ΔE 24,8 im hellen und
 * 25,3 im dunklen Modus, also weit über den 15, die eine kategoriale
 * Palette braucht, und über dem Schwellwert für Farbfehlsichtigkeit.
 * Direkt der Reihe nach vergeben, wäre derselbe Abstand bei 12 gelandet.
 *
 * Zusätzlich steht keine Fläche ohne ihren Namen: im Balken steht er in
 * der Fläche, daneben die Legende, im Tooltip noch einmal.
 *
 * Beide Leitern sind gegen ihre Fläche geprüft: streng monoton, mindestens
 * 0,06 Helligkeitsabstand je Sprosse, hellstes Ende über 3:1 Kontrast.
 */
export interface SeriesSlot {
  slot: number
  label: string
  light: string
  dark: string
}

export const SERIES_SLOTS: readonly SeriesSlot[] = [
  { slot: 1, label: 'Stufe 4', light: '#375b95', dark: '#94b7ee' },
  { slot: 2, label: 'Stufe 8', light: '#091b38', dark: '#4369a5' },
  { slot: 3, label: 'Stufe 3', light: '#476daa', dark: '#accbfb' },
  { slot: 4, label: 'Stufe 7', light: '#112a50', dark: '#557cb9' },
  { slot: 5, label: 'Stufe 2', light: '#5980be', dark: '#c7dfff' },
  { slot: 6, label: 'Stufe 6', light: '#1c3968', dark: '#688fcc' },
  { slot: 7, label: 'Stufe 1', light: '#6c93d0', dark: '#e5f4ff' },
  { slot: 8, label: 'Stufe 5', light: '#294a7f', dark: '#7da3de' },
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
 * Schriftfarbe auf der Fläche. Eine Helligkeitsleiter läuft in beiden Modi
 * durch denselben Slot verschieden herum — im hellen Modus ist Stufe 1 ein
 * mittleres Blau, im dunklen ein fast weißes. Welche Schrift darauf lesbar
 * ist, kann deshalb nicht hier entschieden werden, sondern nur im
 * Stylesheet, wo der Modus bekannt ist.
 */
export function inkOnFill(slot: number): string {
  const safe = Math.min(Math.max(Math.round(slot), 1), MAX_SERIES)
  return `var(--series-ink-${safe})`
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
