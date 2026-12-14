import { useState } from 'react'
import { useStore } from '../data/store'
import { clearGoogleConfig, getGoogleConfig, setGoogleConfig } from '../data/google/config'
import { forgetToken, hasToken, listCalendars, listEvents, requestToken } from '../data/google/api'
import { mapGoogleEvent, type GoogleCalendar } from '../lib/google'
import { addDays, todayKey } from '../lib/date'
import type { LocalEvent } from '../data/types'

/** Grenzen des Zeitfensters in Tagen. */
const DAYS = { min: 0, max: 730 }

function clampDays(value: string, fallback: number): number {
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.min(DAYS.max, Math.max(DAYS.min, Math.round(num)))
}

export function GooglePanel() {
  const store = useStore()
  const [config, setConfig] = useState(() => getGoogleConfig())
  const [draftId, setDraftId] = useState(() => getGoogleConfig().clientId)
  const [calendars, setCalendars] = useState<GoogleCalendar[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const connected = calendars !== null && hasToken(config.clientId)
  const imported = store.events.filter((event) => event.source === 'google').length

  const patch = (next: Parameters<typeof setGoogleConfig>[0]) => {
    setConfig(setGoogleConfig(next))
  }

  const run = async (job: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await job()
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Unbekannter Fehler.')
    } finally {
      setBusy(false)
    }
  }

  const connect = () =>
    run(async () => {
      setNotice(null)
      const token = await requestToken(config.clientId)
      const list = await listCalendars(token)
      setCalendars(list)
      if (list.length === 0) {
        setNotice('Das Konto hat keine Kalender.')
        return
      }
      // Beim ersten Mal den Hauptkalender vorschlagen, damit ein Klick reicht.
      if (config.calendars.length === 0) {
        const primary = list.find((entry) => entry.primary) ?? list[0]
        if (primary) patch({ calendars: [primary.id] })
      }
      setNotice('Verbunden. Jetzt die Kalender wählen und holen.')
    })

  const toggle = (id: string) => {
    const next = config.calendars.includes(id)
      ? config.calendars.filter((entry) => entry !== id)
      : [...config.calendars, id]
    patch({ calendars: next })
  }

  const fetchEvents = () =>
    run(async () => {
      setNotice(null)
      const token = await requestToken(config.clientId)
      const today = todayKey()
      const from = addDays(today, -config.past)
      const to = addDays(today, config.future)
      const timeMin = new Date(`${from}T00:00:00`).toISOString()
      const timeMax = new Date(`${addDays(to, 1)}T00:00:00`).toISOString()

      const now = new Date().toISOString()
      const rows: LocalEvent[] = []
      for (const id of config.calendars) {
        const items = await listEvents(token, id, timeMin, timeMax)
        for (const item of items) {
          const row = mapGoogleEvent(item, id, now)
          if (row) rows.push(row)
        }
      }

      const result = await store.importExternalEvents(rows, config.calendars, { from, to })
      patch({ lastImport: now })
      setNotice(
        result.added + result.changed + result.removed === 0
          ? `Nichts Neues — ${rows.length} Termine geprüft.`
          : `${result.added} neu, ${result.changed} geändert, ${result.removed} entfernt.`,
      )
    })

  const disconnect = () => {
    forgetToken()
    clearGoogleConfig()
    setConfig(getGoogleConfig())
    setDraftId('')
    setCalendars(null)
    setNotice('Getrennt. Die geholten Termine bleiben im Kalender stehen.')
  }

  return (
    <div className="card">
      <div className="card__head">
        <span className="card__title">Google Kalender</span>
        <span className="stat__hint">{imported} geholte Termine</span>
      </div>

      {!config.clientId ? (
        <>
          <p className="stat__hint" style={{ marginBottom: 12 }}>
            Trage die OAuth-Client-ID deines Google-Projekts ein. Wie du sie bekommst, steht in{' '}
            <code>docs/google-kalender.md</code>. Die ID ist öffentlich gedacht — sie sagt nur,
            welche App fragt; erlaubt wird der Zugriff durch deine Zustimmung im Google-Fenster.
          </p>
          <div className="stack">
            <div className="field">
              <label className="field__label" htmlFor="gc-id">
                Client-ID
              </label>
              <input
                id="gc-id"
                className="input"
                placeholder="1234567890-abc….apps.googleusercontent.com"
                autoComplete="off"
                value={draftId}
                onChange={(event) => setDraftId(event.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn btn--primary"
              disabled={!draftId.trim().endsWith('.apps.googleusercontent.com')}
              onClick={() => patch({ clientId: draftId.trim() })}
            >
              Speichern
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="stat__hint" style={{ marginBottom: 12 }}>
            Termine werden nur gelesen. Was hier eingetragen wird, geht nie nach Google zurück.
          </p>

          {connected && calendars ? (
            <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="field__label">Kalender</legend>
              {calendars.map((entry) => (
                <label key={entry.id} className="check">
                  <input
                    type="checkbox"
                    checked={config.calendars.includes(entry.id)}
                    onChange={() => toggle(entry.id)}
                  />
                  <span>
                    {entry.summary}
                    {entry.primary ? ' · Haupt' : ''}
                  </span>
                </label>
              ))}
            </fieldset>
          ) : null}

          <div className="row row--wrap" style={{ marginTop: 14 }}>
            <div className="field" style={{ flex: '1 1 120px' }}>
              <label className="field__label" htmlFor="gc-past">
                Tage zurück
              </label>
              <input
                id="gc-past"
                className="input"
                type="number"
                min={DAYS.min}
                max={DAYS.max}
                value={config.past}
                onChange={(event) => patch({ past: clampDays(event.target.value, config.past) })}
              />
            </div>
            <div className="field" style={{ flex: '1 1 120px' }}>
              <label className="field__label" htmlFor="gc-future">
                Tage voraus
              </label>
              <input
                id="gc-future"
                className="input"
                type="number"
                min={DAYS.min}
                max={DAYS.max}
                value={config.future}
                onChange={(event) => patch({ future: clampDays(event.target.value, config.future) })}
              />
            </div>
          </div>

          <div className="row row--wrap" style={{ marginTop: 14 }}>
            {connected ? (
              <button
                type="button"
                className="btn btn--primary"
                disabled={busy || config.calendars.length === 0}
                onClick={() => void fetchEvents()}
              >
                {busy ? 'Holt …' : 'Termine holen'}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn--primary"
                disabled={busy}
                onClick={() => void connect()}
              >
                {busy ? 'Verbindet …' : 'Mit Google verbinden'}
              </button>
            )}
            <span className="stat__hint">
              {config.lastImport
                ? `Zuletzt ${new Date(config.lastImport).toLocaleString('de-DE', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}`
                : 'Noch nie geholt'}
            </span>
            <span className="spacer" />
            <button type="button" className="btn btn--ghost btn--sm" onClick={disconnect}>
              Trennen
            </button>
          </div>
        </>
      )}

      {error ? (
        <p role="alert" style={{ marginTop: 10, color: 'var(--critical)', fontSize: '0.86rem' }}>
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" style={{ marginTop: 10, fontSize: '0.86rem' }}>
          {notice}
        </p>
      ) : null}
    </div>
  )
}
