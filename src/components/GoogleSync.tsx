import { useEffect, useState } from 'react'
import { useStore } from '../data/store'
import { CHANGED, getGoogleConfig } from '../data/google/config'
import { syncFromGoogle } from '../data/google/sync'

/**
 * Der Abgleich mit Google, dort wo man die Termine sucht: im Kalender.
 *
 * Vorher ging das nur in den Einstellungen, und nach jedem Neuladen musste
 * man sich dort erst wieder verbinden. Hier reicht ein Klick: Er öffnet das
 * Google-Fenster, wenn nötig, und holt gleich die Termine. Beim Öffnen der
 * App läuft der Abgleich ohnehin still von selbst (data/google/auto.ts);
 * dieser Knopf ist der Weg, wenn das nicht gereicht hat.
 */
export function GoogleSync() {
  const store = useStore()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [, bump] = useState(0)
  const config = getGoogleConfig()

  const run = async () => {
    setBusy(true)
    setFailed(false)
    setMessage(null)
    try {
      const result = await syncFromGoogle(store)
      if (!result) return
      setMessage(
        result.added + result.changed + result.removed === 0
          ? `${result.checked} Termine geprüft, nichts Neues.`
          : `${result.added} neu, ${result.changed} geändert, ${result.removed} entfernt.`,
      )
    } catch (problem) {
      setFailed(true)
      setMessage(problem instanceof Error ? problem.message : 'Unbekannter Fehler.')
    } finally {
      setBusy(false)
      bump((n) => n + 1)
    }
  }

  // Der stille Abgleich beim Öffnen läuft in der App (data/google/auto.ts);
  // hier genügt es, seine Uhrzeit nachzuführen.
  useEffect(() => {
    const onChange = () => bump((n) => n + 1)
    window.addEventListener(CHANGED, onChange)
    return () => window.removeEventListener(CHANGED, onChange)
  }, [])

  if (!config.clientId) {
    return (
      <button type="button" className="btn" onClick={() => (window.location.hash = '#/einstellungen')}>
        Google einrichten
      </button>
    )
  }

  const last = config.lastImport
    ? new Date(config.lastImport).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })
    : null

  return (
    <>
      <button type="button" className="btn" disabled={busy} onClick={() => void run()}>
        {busy ? 'Holt …' : 'Aus Google holen'}
      </button>
      <span
        className="stat__hint"
        role={failed ? 'alert' : 'status'}
        style={failed ? { color: 'var(--critical)' } : undefined}
      >
        {message ?? (last ? `Zuletzt ${last}` : 'Noch nie geholt')}
      </span>
    </>
  )
}
