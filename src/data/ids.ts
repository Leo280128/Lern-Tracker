import type { Timestamp } from './types'

/** UUID v4 — die ID entsteht auf dem Gerät, damit offline angelegte Zeilen syncen. */
export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  // Fallback für ältere WebViews.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

export function nowStamp(): Timestamp {
  return new Date().toISOString()
}

/**
 * Der Anfang der Zeitrechnung — der Zeitstempel für Zeilen, die niemand
 * gesetzt hat: die Erstbelegung eines leeren Geräts.
 *
 * Der Abgleich entscheidet über `updated_at`, wer gewinnt. Eine Vorbelegung
 * mit der aktuellen Uhrzeit wäre deshalb die jüngste Fassung überhaupt und
 * würde die echten Einstellungen auf dem Server überschreiben, sobald ein
 * Gerät mit leerer Datenbank startet. Mit diesem Stempel verliert sie gegen
 * alles, was je jemand wirklich eingestellt hat.
 */
export const EPOCH: Timestamp = '1970-01-01T00:00:00.000Z'
