import { useEffect, useState } from 'react'
import { useStore } from '../data/store'
import { clearGoogleConfig, getGoogleConfig, setGoogleConfig } from '../data/google/config'
import {
  connectGoogle,
  disconnectGoogle,
  hasToken,
  listCalendars,
  prepareConnect,
  requestTokenQuietly,
} from '../data/google/api'
import type { ServerStatus } from '../data/google/server'
import { remember } from '../data/google/outbox'
import { syncFromGoogle } from '../data/google/sync'
import { writable, type GoogleCalendar } from '../lib/google'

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
  const [pending, setPending] = useState(() => store.pendingForGoogle())

  /** Gibt es den Server für den Dauer-Zugang, und ist er verbunden? `null`: noch nicht gefragt. */
  const [server, setServer] = useState<ServerStatus | null>(null)

  // Beim Öffnen: Das Google-Skript und die Frage nach dem Server vorbereiten,
  // damit der Knopf später sein Fenster ohne Umweg aufmachen kann — und
  // wiederherstellen, womit man vorhin verbunden war. Vorher sah die Karte nach
  // jedem Neuladen aus, als wäre nichts verbunden, obwohl nur die Liste der
  // Kalender fehlte.
  useEffect(() => {
    const clientId = getGoogleConfig().clientId
    if (!clientId) return
    let alive = true
    void (async () => {
      const status = await prepareConnect()
      if (!alive) return
      setServer(status)
      const token = hasToken(clientId) || (status.available && status.linked)
      if (!token) return
      try {
        const granted = await requestTokenQuietly(clientId)
        if (!granted) return
        const list = await listCalendars(granted)
        if (alive) setCalendars(list)
      } catch {
        // Dann eben der Knopf.
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  const connected = calendars !== null && hasToken(config.clientId)
  const imported = store.events.filter((event) => event.source === 'google').length
  /** Eigene Termine, die noch nirgendwo in Google stehen. */
  const own = store.events.filter((event) => event.source === 'local' && !event.external_id)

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
      setPending(store.pendingForGoogle())
      setBusy(false)
    }
  }

  const connect = () =>
    run(async () => {
      setNotice(null)
      const { token, permanent } = await connectGoogle(config.clientId)
      const list = await listCalendars(token)
      setCalendars(list)
      if (permanent) setServer({ available: true, linked: true })
      if (list.length === 0) {
        setNotice('Das Konto hat keine Kalender.')
        return
      }
      // Beim ersten Mal den Hauptkalender vorschlagen, damit ein Klick reicht.
      if (config.calendars.length === 0) {
        const primary = list.find((entry) => entry.primary) ?? list[0]
        if (primary) patch({ calendars: [primary.id] })
      }
      setNotice(
        permanent
          ? 'Dauerhaft verbunden. Jetzt die Kalender wählen und holen.'
          : 'Verbunden. Jetzt die Kalender wählen und holen.',
      )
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
      const result = await syncFromGoogle(store)
      setConfig(getGoogleConfig())
      if (!result) return
      setNotice(
        result.added + result.changed + result.removed === 0
          ? `Nichts Neues — ${result.checked} Termine geprüft.`
          : `${result.added} neu, ${result.changed} geändert, ${result.removed} entfernt.`,
      )
    })

  const push = () =>
    run(async () => {
      setNotice(null)
      const result = await store.pushToGoogle(true)
      setNotice(
        result.failed > 0
          ? `${result.sent} eingetragen, ${result.failed} warten weiter.`
          : `${result.sent} nach Google eingetragen.`,
      )
    })

  const pushAll = () =>
    run(async () => {
      setNotice(null)
      for (const event of own) remember(event.id, 'create')
      setPending(store.pendingForGoogle())
      const result = await store.pushToGoogle(true)
      setNotice(
        result.failed > 0
          ? `${result.sent} eingetragen, ${result.failed} warten weiter.`
          : `${result.sent} nach Google eingetragen.`,
      )
    })

  const disconnect = async () => {
    await disconnectGoogle()
    clearGoogleConfig()
    setConfig(getGoogleConfig())
    setDraftId('')
    setCalendars(null)
    setServer((current) => (current?.available ? { available: true, linked: false } : current))
    setPending(store.pendingForGoogle())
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
            Termine werden geholt. Wählst du unten einen Zielkalender, geht es auch andersherum:
            Was du in der App einträgst, steht dann auch in Google.
          </p>

          <p className="stat__hint" style={{ marginBottom: 12 }} role="status">
            {server === null
              ? null
              : server.available
                ? server.linked
                  ? 'Dauerhaft verbunden — kein erneutes Anmelden nötig.'
                  : 'Der Server ist bereit: Beim nächsten Verbinden bleibt die Verbindung dauerhaft.'
                : 'Ohne Server meldet Google dich etwa stündlich ab. Wie es dauerhaft wird: docs/google-dauerhaft.md.'}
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

          {connected && calendars ? (
            <div className="field" style={{ marginTop: 14 }}>
              <label className="field__label" htmlFor="gc-write">
                Termine aus der App eintragen in
              </label>
              <select
                id="gc-write"
                className="select"
                value={config.writeCalendar ?? ''}
                onChange={(event) => patch({ writeCalendar: event.target.value || null })}
              >
                <option value="">— nicht eintragen —</option>
                {calendars.filter(writable).map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.summary}
                  </option>
                ))}
              </select>
              <span className="stat__hint">
                Ist hier ein Kalender gewählt, landet jeder Termin, den du in der App anlegst, auch
                dort. Ändern und Löschen gehen mit.
              </span>
            </div>
          ) : null}

          {config.writeCalendar && (pending > 0 || own.length > 0) ? (
            <div className="row row--wrap" style={{ marginTop: 10 }}>
              {pending > 0 ? (
                <button
                  type="button"
                  className="btn btn--sm"
                  disabled={busy}
                  onClick={() => void push()}
                >
                  {pending === 1 ? '1 Termin wartet' : `${pending} Termine warten`} nach Google
                </button>
              ) : null}
              {own.length > 0 ? (
                <button
                  type="button"
                  className="btn btn--sm"
                  disabled={busy}
                  onClick={() => void pushAll()}
                >
                  {own.length === 1
                    ? 'Eigenen Termin eintragen'
                    : `Alle ${own.length} eigenen Termine eintragen`}
                </button>
              ) : null}
            </div>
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
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => void disconnect()}>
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
