import { useEffect, useState } from 'react'
import { getConfig, setConfig } from '../data/sync/config'
import { getClient, resetClient } from '../data/sync/supabase'
import { onStatus, resetPullMarkers, syncNow, type SyncStatus } from '../data/sync/sync'
import { useStore } from '../data/store'
import { Icon } from './Icon'

const PHASE_TEXT: Record<SyncStatus['phase'], string> = {
  idle: 'Synchron',
  running: 'Synchronisiert …',
  offline: 'Offline — wird nachgeholt',
  error: 'Fehler',
  unconfigured: 'Nicht eingerichtet',
  'signed-out': 'Nicht angemeldet',
}

function PhaseBadge({ status }: { status: SyncStatus }) {
  const color =
    status.phase === 'idle'
      ? 'var(--good)'
      : status.phase === 'error'
        ? 'var(--critical)'
        : 'var(--ink-muted)'
  return (
    <span className="badge">
      <span
        aria-hidden="true"
        style={{ width: 7, height: 7, borderRadius: 999, background: color, display: 'inline-block' }}
      />
      {PHASE_TEXT[status.phase]}
    </span>
  )
}

export function SyncPanel() {
  const store = useStore()
  const [status, setStatus] = useState<SyncStatus | null>(null)
  const [url, setUrl] = useState(() => getConfig()?.url ?? '')
  const [anonKey, setAnonKey] = useState(() => getConfig()?.anonKey ?? '')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => onStatus(setStatus), [])

  const connect = () => {
    if (!url.trim() || !anonKey.trim()) return
    setConfig({ url: url.trim().replace(/\/$/, ''), anonKey: anonKey.trim() })
    resetClient()
    setNotice('Verbindung gespeichert. Jetzt anmelden.')
    void syncNow()
  }

  const disconnect = () => {
    setConfig(null)
    resetClient()
    setNotice('Verbindung getrennt. Die Daten auf diesem Gerät bleiben erhalten.')
    void syncNow()
  }

  const auth = async (action: 'signIn' | 'signUp') => {
    const client = getClient()
    if (!client) return
    setBusy(true)
    setNotice(null)
    try {
      const result =
        action === 'signIn'
          ? await client.auth.signInWithPassword({ email: email.trim(), password })
          : await client.auth.signUp({ email: email.trim(), password })
      if (result.error) {
        setNotice(result.error.message)
      } else {
        setPassword('')
        if (action === 'signUp' && !result.data.session) {
          setNotice('Konto angelegt. Bestätige die E-Mail, danach anmelden.')
        } else {
          await resetPullMarkers()
          await syncNow()
          setNotice('Angemeldet und synchronisiert.')
        }
      }
    } finally {
      setBusy(false)
    }
  }

  const signOut = async () => {
    const client = getClient()
    if (!client) return
    await client.auth.signOut()
    setNotice('Abgemeldet. Dieses Gerät synchronisiert nicht mehr.')
    void syncNow()
  }

  return (
    <div className="card">
      <div className="card__head">
        <span className="tile tile--blue" aria-hidden="true"><Icon name="sync" size={17} /></span>
            <span className="card__title">Sync zwischen iPad und iMac</span>
        {status ? <PhaseBadge status={status} /> : null}
      </div>

      {status?.phase === 'unconfigured' ? (
        <>
          <p className="stat__hint" style={{ marginBottom: 12 }}>
            Trage die Projekt-URL und den <code>anon</code>-Key deines Supabase-Projekts ein. Beide
            Werte sind für den Browser gedacht — geschützt wird über deinen Login und die
            Row-Level-Security in der Datenbank. Die Anleitung steht in der README.
          </p>
          <div className="stack">
            <div className="field">
              <label className="field__label" htmlFor="sb-url">
                Projekt-URL
              </label>
              <input
                id="sb-url"
                className="input"
                placeholder="https://xyzcompany.supabase.co"
                autoComplete="off"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
              />
            </div>
            <div className="field">
              <label className="field__label" htmlFor="sb-key">
                anon-Key
              </label>
              <input
                id="sb-key"
                className="input"
                placeholder="eyJ…"
                autoComplete="off"
                value={anonKey}
                onChange={(event) => setAnonKey(event.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn btn--primary"
              onClick={connect}
              disabled={!url.trim() || !anonKey.trim()}
            >
              Verbinden
            </button>
          </div>
        </>
      ) : null}

      {status?.phase === 'signed-out' ? (
        <>
          <p className="stat__hint" style={{ marginBottom: 12 }}>
            Melde dich mit deiner E-Mail an. Beim ersten Mal auf einem neuen Projekt legst du mit
            „Registrieren“ dein Konto an.
          </p>
          <div className="stack">
            <div className="field">
              <label className="field__label" htmlFor="sb-email">
                E-Mail
              </label>
              <input
                id="sb-email"
                className="input"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            <div className="field">
              <label className="field__label" htmlFor="sb-pass">
                Passwort
              </label>
              <input
                id="sb-pass"
                className="input"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            <div className="row row--wrap">
              <button
                type="button"
                className="btn btn--primary"
                disabled={busy || !email.trim() || password.length < 6}
                onClick={() => void auth('signIn')}
              >
                Anmelden
              </button>
              <button
                type="button"
                className="btn"
                disabled={busy || !email.trim() || password.length < 6}
                onClick={() => void auth('signUp')}
              >
                Registrieren
              </button>
              <span className="spacer" />
              <button type="button" className="btn btn--ghost btn--sm" onClick={disconnect}>
                Verbindung trennen
              </button>
            </div>
          </div>
        </>
      ) : null}

      {status && (status.phase === 'idle' || status.phase === 'running' || status.phase === 'offline' || status.phase === 'error') ? (
        <>
          <div className="grid grid--3">
            <div className="stat">
              <span className="stat__label">Konto</span>
              <span style={{ fontWeight: 650, wordBreak: 'break-all' }}>{status.email ?? '–'}</span>
            </div>
            <div className="stat">
              <span className="stat__label">Letzter Sync</span>
              <span style={{ fontWeight: 650 }}>
                {status.lastSync
                  ? new Date(status.lastSync).toLocaleString('de-DE', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })
                  : 'noch nie'}
              </span>
            </div>
            <div className="stat">
              <span className="stat__label">Wartet auf Upload</span>
              <span className="num" style={{ fontWeight: 650 }}>
                {status.pending}
              </span>
            </div>
          </div>

          {status.message ? (
            <p role="alert" style={{ marginTop: 10, color: 'var(--critical)', fontSize: '0.86rem' }}>
              {status.message}
            </p>
          ) : null}

          <div className="row row--wrap" style={{ marginTop: 14 }}>
            <button
              type="button"
              className="btn btn--sm"
              onClick={() => void syncNow()}
              disabled={status.phase === 'running'}
            >
              Jetzt synchronisieren
            </button>
            <button type="button" className="btn btn--sm" onClick={() => void store.reload()}>
              Ansicht neu laden
            </button>
            <span className="spacer" />
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => void signOut()}>
              Abmelden
            </button>
          </div>
        </>
      ) : null}

      {notice ? (
        <p role="status" style={{ marginTop: 10, fontSize: '0.86rem' }}>
          {notice}
        </p>
      ) : null}
    </div>
  )
}
