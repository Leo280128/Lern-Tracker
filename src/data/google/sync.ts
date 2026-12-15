import { addDays, todayKey } from '../../lib/date'
import { mapGoogleEvent } from '../../lib/google'
import type { LocalEvent } from '../types'
import { listCalendars, listEvents, requestToken, requestTokenQuietly } from './api'
import { getGoogleConfig, setGoogleConfig } from './config'

/** Was der Store zum Übernehmen braucht — mehr wissen wir von ihm nicht. */
interface Importer {
  importExternalEvents: (
    incoming: LocalEvent[],
    calendars: string[],
    window: { from: string; to: string },
  ) => Promise<{ added: number; changed: number; removed: number }>
}

export interface SyncResult {
  added: number
  changed: number
  removed: number
  /** Wie viele Termine Google geliefert hat. */
  checked: number
}

/**
 * Holt die Termine der gewählten Kalender und gleicht sie mit dem Bestand ab.
 *
 * Das Google-Fenster öffnet sich nur, wenn kein gültiges Token da ist —
 * darum muss der erste Aufruf aus einem Klick kommen. Mit `quiet` wird gar
 * nichts geöffnet; ohne Token kommt dann `null` zurück. Ist noch kein Kalender
 * gewählt, wird der Hauptkalender genommen: Wer „holen“ drückt, will seine
 * Termine sehen und nicht erst eine Liste durchgehen.
 */
export async function syncFromGoogle(
  store: Importer,
  options: { quiet?: boolean } = {},
): Promise<SyncResult | null> {
  const config = getGoogleConfig()
  if (!config.clientId) throw new Error('Google ist noch nicht eingerichtet.')

  // Im ruhigen Modus gibt es kein Fenster: Klappt es nicht, passiert nichts.
  const token = options.quiet
    ? await requestTokenQuietly(config.clientId)
    : await requestToken(config.clientId)
  if (!token) return null

  let calendars = config.calendars
  if (calendars.length === 0) {
    const list = await listCalendars(token)
    const primary = list.find((entry) => entry.primary) ?? list[0]
    if (!primary) throw new Error('Das Konto hat keine Kalender.')
    calendars = [primary.id]
    setGoogleConfig({ calendars })
  }

  const today = todayKey()
  const from = addDays(today, -config.past)
  const to = addDays(today, config.future)
  const timeMin = new Date(`${from}T00:00:00`).toISOString()
  const timeMax = new Date(`${addDays(to, 1)}T00:00:00`).toISOString()

  const now = new Date().toISOString()
  const rows: LocalEvent[] = []
  for (const id of calendars) {
    for (const item of await listEvents(token, id, timeMin, timeMax)) {
      const row = mapGoogleEvent(item, id, now)
      if (row) rows.push(row)
    }
  }

  const result = await store.importExternalEvents(rows, calendars, { from, to })
  setGoogleConfig({ lastImport: now })
  return { ...result, checked: rows.length }
}
