/**
 * Dauer-Zugang zu Google Kalender für den Lern-Tracker.
 *
 * Eine reine Browser-App bekommt von Google nur ein Token für etwa eine
 * Stunde. Ein Dauer-Zugang (Refresh-Token) gibt Google nur an jemanden, der
 * ein Geheimnis verwahren kann — und das kann ein Browser nicht. Diese
 * Funktion ist dieser Jemand: Sie nimmt den Code aus dem Google-Fenster
 * entgegen, tauscht ihn gegen den Dauer-Zugang, legt den in der Tabelle
 * `google_tokens` ab und gibt der App bei Bedarf ein frisches Stunden-Token.
 *
 * Alles andere — Termine lesen, anlegen, ändern — macht die App weiterhin
 * selbst, direkt mit Google. Diese Funktion sieht keinen einzigen Termin.
 *
 * Die Datei steht absichtlich allein: Man kann sie im Supabase-Dashboard in
 * den Editor einfügen. Anleitung: docs/google-dauerhaft.md
 *
 * Geheimnisse (im Dashboard unter Edge Functions → Secrets eintragen,
 * niemals in den Code):
 *   GOOGLE_CLIENT_ID      die Client-ID des Google-Projekts
 *   GOOGLE_CLIENT_SECRET  der Clientschlüssel dazu
 * SUPABASE_URL, SUPABASE_ANON_KEY und SUPABASE_SERVICE_ROLE_KEY stellt
 * Supabase der Funktion selbst zur Verfügung.
 */
import { createClient } from 'npm:@supabase/supabase-js@2'

/** Von wo die App diese Funktion aufrufen darf. */
const ORIGINS = ['https://leo280128.github.io', 'http://localhost:5173', 'http://127.0.0.1:5173']

const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token'
const GOOGLE_REVOKE = 'https://oauth2.googleapis.com/revoke'

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? ''
  return {
    'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

function reply(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), 'Content-Type': 'application/json' },
  })
}

/** Ein Aufruf bei Google, als Formular, wie dessen Token-Schnittstelle es will. */
async function google(url: string, form: Record<string, string>) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form),
  })
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>
  return { ok: response.ok, data }
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(req) })
  if (req.method !== 'POST') return reply(req, { error: 'method' }, 405)

  const url = Deno.env.get('SUPABASE_URL')
  const anon = Deno.env.get('SUPABASE_ANON_KEY')
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !anon || !service) return reply(req, { error: 'server' }, 500)

  const clientId = Deno.env.get('GOOGLE_CLIENT_ID')
  const clientSecret = Deno.env.get('GOOGLE_CLIENT_SECRET')
  if (!clientId || !clientSecret) return reply(req, { error: 'not_configured' }, 503)

  // Wer fragt? Nur wer in der App angemeldet ist — und nur für das eigene Konto.
  const caller = createClient(url, anon, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  })
  const { data: who, error: whoError } = await caller.auth.getUser()
  const user = who?.user
  if (whoError || !user) return reply(req, { error: 'unauthorized' }, 401)

  // Die Tabelle ist für Browser gesperrt (siehe schema.sql); nur diese
  // Funktion kommt mit dem Dienstschlüssel heran.
  const admin = createClient(url, service, { auth: { persistSession: false } })

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
  const action = text(body.action)

  const row = async () => {
    const { data, error } = await admin
      .from('google_tokens')
      .select('refresh_token, scope')
      .eq('user_id', user.id)
      .maybeSingle()
    return { row: data as { refresh_token: string; scope: string } | null, error }
  }

  const drop = async () => {
    await admin.from('google_tokens').delete().eq('user_id', user.id)
  }

  /* ---- Ist ein Dauer-Zugang hinterlegt? ---- */
  if (action === 'status') {
    const { row: found, error } = await row()
    if (error) return reply(req, { error: 'db', detail: error.message }, 500)
    return reply(req, { linked: found !== null })
  }

  /* ---- Code aus dem Google-Fenster gegen den Dauer-Zugang tauschen ---- */
  if (action === 'exchange') {
    const code = text(body.code)
    if (!code) return reply(req, { error: 'code' }, 400)

    const result = await google(GOOGLE_TOKEN, {
      code,
      client_id: clientId,
      client_secret: clientSecret,
      // Bei einem Code aus dem Popup (GIS) ist das die vorgeschriebene Angabe.
      redirect_uri: 'postmessage',
      grant_type: 'authorization_code',
    })
    if (!result.ok) {
      return reply(req, { error: 'google', detail: text(result.data.error_description) || text(result.data.error) }, 400)
    }

    const access = text(result.data.access_token)
    const refresh = text(result.data.refresh_token)
    const scope = text(result.data.scope)
    if (!access) return reply(req, { error: 'google', detail: 'Kein Token erhalten.' }, 502)

    // Google gibt den Dauer-Zugang nur bei der ersten Zustimmung heraus. Fehlt
    // er und es gibt keinen alten, hilft nur: der App den Zugriff entziehen
    // und neu zustimmen. Lieber laut scheitern als still nichts speichern.
    if (refresh) {
      const { error } = await admin
        .from('google_tokens')
        .upsert({ user_id: user.id, refresh_token: refresh, scope, updated_at: new Date().toISOString() })
      if (error) return reply(req, { error: 'db', detail: error.message }, 500)
    } else {
      const { row: found, error } = await row()
      if (error) return reply(req, { error: 'db', detail: error.message }, 500)
      if (!found) return reply(req, { error: 'no_refresh_token' }, 422)
    }

    return reply(req, {
      linked: true,
      access_token: access,
      expires_in: Number(result.data.expires_in) || 3600,
      scope,
    })
  }

  /* ---- Ein frisches Stunden-Token aus dem Dauer-Zugang ---- */
  if (action === 'refresh') {
    const { row: found, error } = await row()
    if (error) return reply(req, { error: 'db', detail: error.message }, 500)
    if (!found) return reply(req, { linked: false })

    const result = await google(GOOGLE_TOKEN, {
      refresh_token: found.refresh_token,
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'refresh_token',
    })
    if (!result.ok) {
      // „invalid_grant“: Der Zugang wurde bei Google widerrufen (oder lief im
      // Testbetrieb nach sieben Tagen ab). Dann ist er wertlos — weg damit,
      // damit die App sauber zum Neuverbinden zurückfällt.
      if (text(result.data.error) === 'invalid_grant') {
        await drop()
        return reply(req, { linked: false, reason: 'revoked' })
      }
      return reply(req, { error: 'google', detail: text(result.data.error_description) || text(result.data.error) }, 502)
    }

    const access = text(result.data.access_token)
    if (!access) return reply(req, { error: 'google', detail: 'Kein Token erhalten.' }, 502)
    return reply(req, {
      linked: true,
      access_token: access,
      expires_in: Number(result.data.expires_in) || 3600,
      // Google nennt bei der Erneuerung nicht immer den Umfang; dann gilt der gemerkte.
      scope: text(result.data.scope) || found.scope,
    })
  }

  /* ---- Trennen: bei Google widerrufen und hier vergessen ---- */
  if (action === 'revoke') {
    const { row: found } = await row()
    await drop()
    if (found) await google(GOOGLE_REVOKE, { token: found.refresh_token })
    return reply(req, { linked: false })
  }

  return reply(req, { error: 'action' }, 400)
})
