import { exchangeCode, refreshFromServer, revokeOnServer, ServerError, serverStatus, type ServerStatus, type ServerToken } from './server'
import {
  GOOGLE_SCOPES,
  READ_SCOPE,
  WRITE_SCOPE,
  type GoogleCalendar,
  type GoogleEvent,
  type GooglePayload,
} from '../../lib/google'

/* ---------------------------------------------------------------------
   Google Identity Services — das Anmeldefenster.

   Google gibt einer reinen Browser-App kein Dauer-Token: es gibt ein
   Zugriffs-Token für ungefähr eine Stunde, und danach muss der Nutzer wieder
   auf einen Knopf drücken. Das ist für „Termine holen“ genau richtig und
   spart einen Server, der Tokens verwahrt.
   ------------------------------------------------------------------ */

interface TokenResponse {
  access_token?: string
  expires_in?: number
  scope?: string
  error?: string
  error_description?: string
}

interface TokenClient {
  callback: (response: TokenResponse) => void
  requestAccessToken: (options?: { prompt?: string }) => void
}

interface CodeResponse {
  code?: string
  error?: string
  error_description?: string
}

interface CodeClient {
  requestCode: () => void
}

interface Gis {
  accounts: {
    oauth2: {
      initCodeClient: (config: {
        client_id: string
        scope: string
        ux_mode: 'popup'
        callback: (response: CodeResponse) => void
        error_callback?: (error: { type?: string; message?: string }) => void
      }) => CodeClient
      initTokenClient: (config: {
        client_id: string
        scope: string
        callback: (response: TokenResponse) => void
        error_callback?: (error: { type?: string; message?: string }) => void
      }) => TokenClient
      revoke: (token: string, done?: () => void) => void
    }
  }
}

declare global {
  interface Window {
    google?: Gis
  }
}

const GIS_SRC = 'https://accounts.google.com/gsi/client'

let gis: Promise<Gis> | null = null

function loadGis(): Promise<Gis> {
  if (gis) return gis
  gis = new Promise<Gis>((resolve, reject) => {
    if (window.google?.accounts?.oauth2) {
      resolve(window.google)
      return
    }
    const script = document.createElement('script')
    script.src = GIS_SRC
    script.async = true
    script.onload = () => {
      if (window.google?.accounts?.oauth2) resolve(window.google)
      else reject(new Error('Google-Anmeldung konnte nicht geladen werden.'))
    }
    script.onerror = () => {
      gis = null
      reject(new Error('Google ist nicht erreichbar. Bist du online?'))
    }
    document.head.appendChild(script)
  })
  return gis
}

interface HeldToken {
  clientId: string
  value: string
  /** Ablauf als epoch ms, eine Minute früher angesetzt. */
  expires: number
}

let held: HeldToken | null = null
/** Welche Erlaubnisse der Nutzer zuletzt wirklich gegeben hat. */
let granted: string[] = []
let client: { id: string; handle: TokenClient } | null = null

/**
 * Das Token überlebt ein Neuladen.
 *
 * Es lag vorher nur im Arbeitsspeicher, und jedes Schließen der App warf es
 * weg — dann hieß es wieder: Google-Fenster, Konto, Zustimmung. Jetzt steht
 * es bis zu seinem Ablauf im Gerätespeicher. Es gilt ohnehin nur etwa eine
 * Stunde und trägt nur den Kalender-Zugriff, den der Nutzer erlaubt hat.
 */
const TOKEN_KEY = 'lern-tracker:google-token'

function saveHeld(): void {
  try {
    if (held) localStorage.setItem(TOKEN_KEY, JSON.stringify({ ...held, granted }))
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    // Ohne Speicher gilt das Token eben nur für diese Sitzung.
  }
}

function loadHeld(): void {
  if (held) return
  try {
    const raw = localStorage.getItem(TOKEN_KEY)
    if (!raw) return
    const stored = JSON.parse(raw) as Partial<HeldToken> & { granted?: string[] }
    if (
      typeof stored.value === 'string' &&
      typeof stored.clientId === 'string' &&
      typeof stored.expires === 'number' &&
      stored.expires > Date.now()
    ) {
      held = { clientId: stored.clientId, value: stored.value, expires: stored.expires }
      granted = Array.isArray(stored.granted) ? stored.granted : []
    } else {
      localStorage.removeItem(TOKEN_KEY)
    }
  } catch {
    // Kaputter Inhalt — dann eben neu anmelden.
  }
}

/**
 * Der Aufruf, der gerade auf das Google-Fenster wartet.
 *
 * Google meldet sich über zwei getrennte Wege zurück — `callback` mit dem
 * Token, `error_callback`, wenn der Nutzer das Fenster zumacht oder der
 * Browser es blockt. Beide müssen dasselbe Versprechen auflösen, sonst
 * wartet der Knopf ewig auf eine Antwort, die nie kommt.
 */
let waiting: { resolve: (token: string) => void; reject: (error: Error) => void } | null = null

function settle(outcome: { token?: string; error?: Error }): void {
  const pending = waiting
  waiting = null
  if (!pending) return
  if (outcome.token) pending.resolve(outcome.token)
  else pending.reject(outcome.error ?? new Error('Google hat nicht geantwortet.'))
}

/** Übernimmt ein Token vom Server wie eines aus dem Google-Fenster. */
function adopt(clientId: string, token: ServerToken): string | null {
  const scopes = token.scope.split(' ').filter(Boolean)
  // Ohne Lesen geht nichts; dann gilt das Token als nicht da.
  if (!scopes.includes(READ_SCOPE)) return null
  granted = scopes
  held = { clientId, value: token.accessToken, expires: Date.now() + (token.expiresIn - 60) * 1000 }
  saveHeld()
  return token.accessToken
}

/** Darf die App Termine anlegen und ändern, oder wurde das abgelehnt? */
export function canWrite(): boolean {
  loadHeld()
  return granted.includes(WRITE_SCOPE)
}

/** Liegt ein gültiges Token bereit? Dann braucht es kein Google-Fenster. */
export function hasToken(clientId: string): boolean {
  loadHeld()
  return held !== null && held.clientId === clientId && held.expires > Date.now()
}

/**
 * Holt ein Zugriffs-Token. Beim ersten Mal fragt Google nach Konto und
 * Zustimmung — deshalb darf das nur aus einem Klick heraus passieren, sonst
 * blockt der Browser das Fenster.
 */
export async function requestToken(
  clientId: string,
  options: { prompt?: string } = {},
): Promise<string> {
  if (hasToken(clientId)) return held!.value

  // Gibt es einen Dauer-Zugang, braucht es kein Fenster.
  const fromServer = await refreshFromServer()
  const adopted = fromServer ? adopt(clientId, fromServer) : null
  if (adopted) return adopted

  const api = await loadGis()
  if (!client || client.id !== clientId) {
    client = {
      id: clientId,
      handle: api.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: GOOGLE_SCOPES,
        callback: (response) => {
          if (response.error || !response.access_token) {
            settle({
              error: new Error(
                response.error_description ?? response.error ?? 'Google hat kein Token gegeben.',
              ),
            })
            return
          }
          // Google lässt den Nutzer die Häkchen einzeln setzen. Fehlt das
          // Lesen, geht gar nichts; fehlt das Schreiben, bleibt das Holen.
          granted = (response.scope ?? GOOGLE_SCOPES).split(' ')
          if (!granted.includes(READ_SCOPE)) {
            settle({ error: new Error('Der Lesezugriff auf den Kalender wurde nicht erlaubt.') })
            return
          }
          const seconds = Number(response.expires_in)
          held = {
            clientId,
            value: response.access_token,
            expires: Date.now() + (Number.isFinite(seconds) ? seconds - 60 : 540) * 1000,
          }
          saveHeld()
          settle({ token: response.access_token })
        },
        error_callback: (problem) => {
          settle({
            error: new Error(
              problem.type === 'popup_closed'
                ? 'Das Google-Fenster wurde geschlossen.'
                : problem.type === 'popup_failed_to_open'
                  ? 'Der Browser hat das Google-Fenster blockiert. Pop-ups für diese Seite erlauben.'
                  : (problem.message ?? 'Google hat die Anmeldung abgebrochen.'),
            ),
          })
        },
      }),
    }
  }

  // Ein zweiter Klick, während das Fenster noch offen ist, soll den ersten
  // nicht verwaisen lassen.
  settle({ error: new Error('Es läuft schon eine Anmeldung.') })

  const handle = client.handle
  return new Promise<string>((resolve, reject) => {
    waiting = { resolve, reject }
    handle.requestAccessToken(options.prompt === undefined ? undefined : { prompt: options.prompt })
  })
}

/**
 * Ein Token holen, ohne den Nutzer zu stören.
 *
 * `prompt: 'none'` heißt für Google: kein Konto-Fenster, keine Zustimmung —
 * klappt nur, wenn der Nutzer eingeloggt ist und schon zugestimmt hat. Ohne
 * Klick kann der Browser das Fenster trotzdem blocken. Darum gibt es hier
 * nie einen Fehler, nur `null`; dann bleibt der Knopf im Kalender.
 */
export async function requestTokenQuietly(clientId: string): Promise<string | null> {
  if (hasToken(clientId)) return held!.value

  // Der Weg ohne Fenster: der Dauer-Zugang auf dem Server. Nur wenn es den
  // nicht gibt, bleibt der Versuch bei Google selbst.
  const fromServer = await refreshFromServer()
  const adopted = fromServer ? adopt(clientId, fromServer) : null
  if (adopted) return adopted

  let timer: number | undefined
  try {
    return await Promise.race([
      requestToken(clientId, { prompt: 'none' }),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => {
          settle({ error: new Error('Keine Antwort.') })
          reject(new Error('Keine Antwort.'))
        }, 8000)
      }),
    ])
  } catch {
    return null
  } finally {
    window.clearTimeout(timer)
  }
}

/** Das Google-Skript und die Frage nach dem Server schon vor dem Klick erledigen. */
let prepared: ServerStatus = { available: false }

/**
 * Bereitet das Verbinden vor. Der Knopf soll das Fenster öffnen, ohne vorher
 * noch etwas abzuwarten: Safari lässt ein Fenster nur zu, das unmittelbar
 * aus dem Klick kommt. Darum wird alles Warten hierher verlegt.
 */
export async function prepareConnect(): Promise<ServerStatus> {
  const [status] = await Promise.all([serverStatus(), loadGis().catch(() => null)])
  prepared = status
  return status
}

/**
 * Verbindet mit Google. Steht der Server bereit, über den Code-Weg: Google
 * gibt dem Server einen Dauer-Zugang, und die App muss sich nicht mehr
 * anmelden. Sonst wie bisher mit einem Token für etwa eine Stunde.
 */
export async function connectGoogle(clientId: string): Promise<{ token: string; permanent: boolean }> {
  if (!prepared.available) return { token: await requestToken(clientId), permanent: false }

  const api = await loadGis()
  const code = await new Promise<string>((resolve, reject) => {
    const handle = api.accounts.oauth2.initCodeClient({
      client_id: clientId,
      scope: GOOGLE_SCOPES,
      ux_mode: 'popup',
      callback: (response) => {
        if (response.error || !response.code) {
          reject(new Error(response.error_description ?? response.error ?? 'Google hat keinen Code gegeben.'))
        } else resolve(response.code)
      },
      error_callback: (problem) =>
        reject(
          new Error(
            problem.type === 'popup_closed'
              ? 'Das Google-Fenster wurde geschlossen.'
              : problem.type === 'popup_failed_to_open'
                ? 'Der Browser hat das Google-Fenster blockiert. Pop-ups für diese Seite erlauben.'
                : (problem.message ?? 'Google hat die Anmeldung abgebrochen.'),
          ),
        ),
    })
    handle.requestCode()
  })

  const token = adopt(clientId, await exchangeCode(code))
  if (!token) throw new ServerError('Der Lesezugriff auf den Kalender wurde nicht erlaubt.')
  prepared = { available: true, linked: true }
  return { token, permanent: true }
}

/** Gibt das Token zurück und vergisst es. Die geholten Termine bleiben. */
export async function disconnectGoogle(): Promise<void> {
  await revokeOnServer()
  if (prepared.available) prepared = { available: true, linked: false }
  forgetToken()
}

export function forgetToken(): void {
  loadHeld()
  const token = held?.value
  held = null
  granted = []
  client = null
  saveHeld()
  settle({ error: new Error('Die Verbindung wurde getrennt.') })
  if (token && window.google?.accounts?.oauth2) {
    window.google.accounts.oauth2.revoke(token)
  }
}

/* ---------------------------------------------------------------------
   Die Kalender-API.
   ------------------------------------------------------------------ */

const API = 'https://www.googleapis.com/calendar/v3'

async function get<T>(path: string, token: string, params: Record<string, string> = {}): Promise<T> {
  const url = new URL(API + path)
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)

  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
  if (response.ok) return (await response.json()) as T

  if (response.status === 401) {
    held = null
    saveHeld()
    throw new Error('Die Anmeldung ist abgelaufen. Bitte noch einmal verbinden.')
  }
  if (response.status === 403) {
    throw new Error(
      'Google verweigert den Zugriff. Ist die Calendar API im Projekt aktiviert und dein Konto als Testnutzer eingetragen?',
    )
  }
  if (response.status === 404) {
    throw new Error('Diesen Kalender gibt es nicht mehr.')
  }
  throw new Error(`Google antwortet mit ${response.status}.`)
}

interface ListResponse<T> {
  items?: T[]
  nextPageToken?: string
}

/** Alle Kalender des Kontos, Hauptkalender zuerst. */
export async function listCalendars(token: string): Promise<GoogleCalendar[]> {
  const data = await get<ListResponse<GoogleCalendar>>('/users/me/calendarList', token, {
    maxResults: '250',
    minAccessRole: 'reader',
  })
  const items = data.items ?? []
  return [...items].sort((a, b) => {
    if (Boolean(a.primary) !== Boolean(b.primary)) return a.primary ? -1 : 1
    return (a.summary ?? '').localeCompare(b.summary ?? '', 'de')
  })
}

/**
 * Die Termine eines Kalenders im Zeitfenster.
 *
 * `singleEvents` löst Serien in einzelne Termine auf — sonst käme „jeden
 * Montag Mathe“ als eine Zeile mit einer Wiederholungsregel, die hier
 * niemand ausrechnen will.
 */
export async function listEvents(
  token: string,
  calendarId: string,
  timeMin: string,
  timeMax: string,
): Promise<GoogleEvent[]> {
  const events: GoogleEvent[] = []
  let pageToken: string | undefined

  // Deckel gegen eine Endlosschleife, falls Google immer weiter blättert.
  for (let page = 0; page < 20; page += 1) {
    const data = await get<ListResponse<GoogleEvent>>(
      `/calendars/${encodeURIComponent(calendarId)}/events`,
      token,
      {
        singleEvents: 'true',
        orderBy: 'startTime',
        maxResults: '250',
        timeMin,
        timeMax,
        ...(pageToken ? { pageToken } : {}),
      },
    )
    events.push(...(data.items ?? []))
    if (!data.nextPageToken) break
    pageToken = data.nextPageToken
  }

  return events
}

/* ---------------------------------------------------------------------
   Schreiben. Nur Termine, nur im gewählten Kalender.
   ------------------------------------------------------------------ */

async function send<T>(
  method: 'POST' | 'PATCH' | 'DELETE',
  path: string,
  token: string,
  body?: unknown,
): Promise<T | null> {
  const response = await fetch(API + path, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

  // Weg ist weg: Ein Termin, den Google nicht mehr kennt, ist kein Fehler.
  if (method === 'DELETE' && (response.status === 404 || response.status === 410)) return null
  if (response.status === 204) return null
  if (response.ok) return (await response.json()) as T

  if (response.status === 401) {
    held = null
    saveHeld()
    throw new Error('Die Anmeldung ist abgelaufen. Bitte noch einmal verbinden.')
  }
  if (response.status === 403) {
    throw new Error('Google lässt das Schreiben nicht zu. Ist der Kalender wirklich deiner?')
  }
  throw new Error(`Google antwortet mit ${response.status}.`)
}

/** Legt einen Termin an und gibt seine Google-ID zurück. */
export async function createEvent(
  token: string,
  calendarId: string,
  payload: GooglePayload,
): Promise<string> {
  const created = await send<{ id?: string }>(
    'POST',
    `/calendars/${encodeURIComponent(calendarId)}/events`,
    token,
    payload,
  )
  if (!created?.id) throw new Error('Google hat den Termin ohne ID zurückgegeben.')
  return created.id
}

/** Schreibt die geänderten Felder eines Termins fort. */
export async function patchEvent(
  token: string,
  calendarId: string,
  eventId: string,
  payload: GooglePayload,
): Promise<void> {
  await send(
    'PATCH',
    `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    token,
    payload,
  )
}

/** Löscht einen Termin drüben. */
export async function removeEvent(
  token: string,
  calendarId: string,
  eventId: string,
): Promise<void> {
  await send(
    'DELETE',
    `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    token,
  )
}
