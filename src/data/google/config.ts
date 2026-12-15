/**
 * Die Google-Einstellungen gehören dem Gerät, nicht dem Konto: sie liegen im
 * `localStorage` und fahren nicht im Sync mit. Die Termine selbst schon.
 */
export interface GoogleConfig {
  /** OAuth-Client-ID aus der Google Cloud Console. Leer heißt: nicht eingerichtet. */
  clientId: string
  /** Welche Kalender geholt werden. Leer heißt: noch keiner gewählt. */
  calendars: string[]
  /**
   * In welchen Kalender die App selbst schreibt. `null` heißt: gar nicht —
   * dann bleibt alles, was hier eingetragen wird, auch hier.
   */
  writeCalendar: string | null
  /** Wie viele Tage zurück geholt werden. */
  past: number
  /** Wie viele Tage voraus. */
  future: number
  /** Wann zuletzt geholt wurde, als ISO-Zeitstempel. */
  lastImport: string | null
}

const STORAGE_KEY = 'lern-tracker:google'

/** Wird gesendet, wenn sich die Google-Einstellungen geändert haben. */
export const CHANGED = 'lern-tracker:google-changed'

export const GOOGLE_DEFAULTS: GoogleConfig = {
  clientId: '',
  calendars: [],
  writeCalendar: null,
  past: 30,
  future: 180,
  lastImport: null,
}

function clampDays(value: unknown, fallback: number): number {
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.min(730, Math.max(0, Math.round(num)))
}

/**
 * Die Client-ID kommt entweder aus dem Build (`.env` / GitHub-Secret) oder
 * wird einmalig in den Einstellungen eingetragen. Sie ist öffentlich gedacht:
 * sie sagt nur, welche App fragt. Erlaubt wird der Zugriff durch die Liste
 * der zugelassenen Ursprünge in der Cloud Console und durch die Zustimmung
 * im Google-Fenster — nicht durch Geheimhaltung.
 */
export function getGoogleConfig(): GoogleConfig {
  const fromEnv = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? ''
  let stored: Partial<GoogleConfig> = {}
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) stored = JSON.parse(raw) as Partial<GoogleConfig>
  } catch {
    // Kein Speicher oder kaputter Inhalt — dann zählt nur der Build.
  }
  return {
    clientId: (stored.clientId ?? '').trim() || fromEnv.trim(),
    calendars: Array.isArray(stored.calendars) ? stored.calendars.filter((id) => typeof id === 'string') : [],
    writeCalendar: typeof stored.writeCalendar === 'string' ? stored.writeCalendar : null,
    past: clampDays(stored.past, GOOGLE_DEFAULTS.past),
    future: clampDays(stored.future, GOOGLE_DEFAULTS.future),
    lastImport: typeof stored.lastImport === 'string' ? stored.lastImport : null,
  }
}

export function setGoogleConfig(patch: Partial<GoogleConfig>): GoogleConfig {
  const next = { ...getGoogleConfig(), ...patch }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Ohne Speicher gilt die Einstellung nur für diese Sitzung.
  }
  // Wer „Zuletzt geholt“ anzeigt, soll es auch merken, wenn der Abgleich im
  // Hintergrund lief.
  window.dispatchEvent(new Event(CHANGED))
  return next
}

/** Löscht die gespeicherte Einrichtung. Die geholten Termine bleiben liegen. */
export function clearGoogleConfig(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignorieren
  }
}
