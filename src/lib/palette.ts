/**
 * Fächer haben keine eigenen Farben mehr: alle teilen sich einen Blauton.
 *
 * Acht Helligkeitsstufen waren zwar ruhiger als acht Farbtöne, aber sie
 * liefen auf eine Legende hinaus, die man erst lernen musste. Jetzt zählt
 * der Name: In Balken und Rangliste steht er an der Fläche, die Flächen
 * trennt ein Zwischenraum, und die Reihenfolge ist die nach Größe.
 *
 * Die Farbe selbst bleibt eine Variable, damit sie mit dem Farbschema
 * wechselt (die Werte stehen im Stylesheet als `--series-1`).
 */
export const SUBJECT_COLOR = 'var(--series-1)'

/** Schrift auf dieser Fläche; im hellen und dunklen Schema verschieden. */
export const SUBJECT_INK = 'var(--series-ink-1)'

/** So viele Fächer bekommen im Verteilungsbalken eine eigene Fläche, der Rest wird „Sonstige“. */
export const MAX_SEGMENTS = 8

/** Farbe für die Sammelkategorie „Sonstige“. */
export const OTHER_COLOR = 'var(--ink-muted)'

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
