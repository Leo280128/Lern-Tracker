import { getClient } from '../sync/supabase'

/**
 * Der Weg zum Dauer-Zugang: die Edge Function `google-token` in Supabase.
 *
 * Alles hier ist freiwillig. Gibt es keine Verbindung zu Supabase, keine
 * Anmeldung, keine Funktion oder keine Tabelle, antwortet jede Funktion mit
 * „nicht da“ — und die App macht weiter wie vorher, mit dem Google-Fenster
 * und einem Token für etwa eine Stunde.
 */

const FUNCTION = 'google-token'

/** Ein frisches Token, wie die Funktion es herausgibt. */
export interface ServerToken {
  accessToken: string
  /** Sekunden bis zum Ablauf. */
  expiresIn: number
  scope: string
}

export type ServerStatus = { available: false } | { available: true; linked: boolean }

/** Ein Fehler, den die Funktion bewusst gemeldet hat — mit Text für den Nutzer. */
export class ServerError extends Error {}

interface Reply {
  linked?: boolean
  reason?: string
  access_token?: string
  expires_in?: number
  scope?: string
  error?: string
  detail?: string
}

/** Wie lange nach einem Fehlschlag nicht erneut gefragt wird. */
const COOLDOWN_MS = 5 * 60 * 1000
let failedAt = 0

/** Antworten, die sagen: Hier gibt es die Funktion (noch) nicht. */
function missing(status: number, error?: string): boolean {
  return status === 404 || error === 'not_configured' || error === 'server'
}

/**
 * Ruft die Funktion auf. `null` heißt: nicht erreichbar oder nicht
 * eingerichtet. Ein `ServerError` kommt nur bei Antworten, die der Nutzer
 * lesen soll (etwa „Google hat den Code abgelehnt“).
 */
async function call(action: string, extra: Record<string, unknown> = {}): Promise<Reply | null> {
  const client = getClient()
  if (!client) return null
  const { data: session } = await client.auth.getSession()
  if (!session.session) return null

  const { data, error } = await client.functions.invoke(FUNCTION, { body: { action, ...extra } })
  if (!error) return (data ?? {}) as Reply

  // Eine Antwort mit Fehlerstatus: Der Rumpf sagt, was los ist.
  const response = (error as { context?: unknown }).context
  if (response instanceof Response) {
    const body = (await response.json().catch(() => ({}))) as Reply
    if (missing(response.status, body.error)) return null
    if (response.status === 401) return null
    if (body.error === 'no_refresh_token') {
      throw new ServerError(
        'Google hat keinen Dauer-Zugang herausgegeben. Entziehe der App unter myaccount.google.com/permissions den Zugriff und verbinde noch einmal.',
      )
    }
    if (body.error === 'google') {
      throw new ServerError(`Google lehnt ab: ${body.detail || 'unbekannter Grund'}.`)
    }
    if (body.error === 'db') {
      throw new ServerError(
        'Die Tabelle google_tokens fehlt oder ist nicht erreichbar. Hast du das SQL aus supabase/schema.sql ausgeführt?',
      )
    }
  }
  // Kein Netz, gesperrt, nicht erreichbar: dann eben ohne Server.
  return null
}

function asToken(reply: Reply | null): ServerToken | null {
  if (!reply?.linked || !reply.access_token) return null
  return {
    accessToken: reply.access_token,
    expiresIn: Number(reply.expires_in) || 3600,
    scope: reply.scope ?? '',
  }
}

/** Gibt es die Funktion, und ist ein Dauer-Zugang hinterlegt? */
export async function serverStatus(): Promise<ServerStatus> {
  try {
    const reply = await call('status')
    if (!reply || typeof reply.linked !== 'boolean') return { available: false }
    return { available: true, linked: reply.linked }
  } catch {
    return { available: false }
  }
}

let refreshing: Promise<ServerToken | null> | null = null

/**
 * Ein frisches Stunden-Token aus dem Dauer-Zugang — ohne Fenster.
 *
 * Mehrere Aufrufer zugleich (der Abgleich beim Start, das Schieben neuer
 * Termine) teilen sich eine Anfrage; sonst fragte jeder einzeln bei Google
 * nach.
 */
export function refreshFromServer(): Promise<ServerToken | null> {
  if (refreshing) return refreshing
  if (Date.now() - failedAt < COOLDOWN_MS) return Promise.resolve(null)

  refreshing = (async () => {
    try {
      const token = asToken(await call('refresh'))
      if (!token) failedAt = Date.now()
      return token
    } catch {
      failedAt = Date.now()
      return null
    } finally {
      refreshing = null
    }
  })()
  return refreshing
}

/** Tauscht den Code aus dem Google-Fenster gegen den Dauer-Zugang. */
export async function exchangeCode(code: string): Promise<ServerToken> {
  const token = asToken(await call('exchange', { code }))
  if (!token) throw new ServerError('Die Funktion in Supabase antwortet nicht.')
  failedAt = 0
  return token
}

/** Widerruft den Dauer-Zugang bei Google und vergisst ihn. */
export async function revokeOnServer(): Promise<void> {
  try {
    await call('revoke')
  } catch {
    // Beim Trennen soll ein Fehler hier nichts aufhalten.
  }
  failedAt = 0
}
