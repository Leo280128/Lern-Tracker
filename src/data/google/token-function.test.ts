import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

/* ------------------------------------------------------------------
   Die Edge Function läuft in Supabase unter Deno, nicht hier. Damit sie
   trotzdem geprüft ist, bekommt sie Deno, Supabase und Google nachgebaut:
   Der Test ruft den Handler auf, den sie bei Deno.serve anmeldet, und
   prüft Antworten und Schreibvorgänge. Was er nicht prüfen kann: dass
   Google den echten Code annimmt.
   ------------------------------------------------------------------ */

interface Db {
  row: { refresh_token: string; scope: string } | null
  upserts: Record<string, unknown>[]
  deleted: number
  error: { message: string } | null
}

const db: Db = { row: null, upserts: [], deleted: 0, error: null }
const world = {
  user: { id: 'user-1' } as { id: string } | null,
  /** Antworten, die „Google“ der Reihe nach gibt. */
  google: [] as { ok: boolean; body: Record<string, unknown> }[],
  googleCalls: [] as { url: string; form: Record<string, string> }[],
}

const env: Record<string, string> = {
  SUPABASE_URL: 'https://x.supabase.co',
  SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_ROLE_KEY: 'service',
  GOOGLE_CLIENT_ID: 'id.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'geheim',
}

vi.mock('npm:@supabase/supabase-js@2', () => ({
  createClient: (_url: string, key: string) => {
    if (key === 'anon') {
      return { auth: { getUser: async () => ({ data: { user: world.user }, error: world.user ? null : { message: 'x' } }) } }
    }
    return {
      from: () => ({
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: db.row, error: db.error }) }),
        }),
        upsert: async (payload: Record<string, unknown>) => {
          db.upserts.push(payload)
          return { error: db.error }
        },
        delete: () => ({
          eq: async () => {
            db.deleted += 1
            db.row = null
            return { error: null }
          },
        }),
      }),
    }
  },
}))

let handler: (req: Request) => Promise<Response>

beforeAll(async () => {
  vi.stubGlobal('Deno', {
    env: { get: (name: string) => env[name] },
    serve: (fn: typeof handler) => {
      handler = fn
    },
  })
  // Als Zeichenkette, nicht als Import: Die Funktion spricht Deno und gehört
  // nicht in die Typprüfung der App.
  const file = '../../../supabase/functions/google-token/index.ts'
  await import(/* @vite-ignore */ file)
})

beforeEach(() => {
  db.row = null
  db.upserts = []
  db.deleted = 0
  db.error = null
  world.user = { id: 'user-1' }
  world.google = []
  world.googleCalls = []
  env.GOOGLE_CLIENT_SECRET = 'geheim'
  vi.stubGlobal('fetch', async (url: string, init: { body: URLSearchParams }) => {
    world.googleCalls.push({ url, form: Object.fromEntries(init.body.entries()) })
    const next = world.google.shift() ?? { ok: false, body: { error: 'unerwartet' } }
    return { ok: next.ok, json: async () => next.body }
  })
})

const ask = (body: unknown, origin = 'https://leo280128.github.io', method = 'POST') =>
  handler(
    new Request('https://x.supabase.co/functions/v1/google-token', {
      method,
      headers: { Origin: origin, Authorization: 'Bearer jwt', 'Content-Type': 'application/json' },
      body: method === 'POST' ? JSON.stringify(body) : undefined,
    }),
  )

describe('google-token: Vorbedingungen', () => {
  it('beantwortet die Vorab-Anfrage des Browsers mit den erlaubten Köpfen', async () => {
    const res = await ask(null, 'https://leo280128.github.io', 'OPTIONS')
    expect(res.status).toBe(204)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://leo280128.github.io')
    expect(res.headers.get('Access-Control-Allow-Headers')).toContain('authorization')
  })

  it('gibt einer fremden Herkunft die eigene Adresse zurück, nicht die fremde', async () => {
    const res = await ask({ action: 'status' }, 'https://boese.example')
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://leo280128.github.io')
  })

  it('weist ab, wer nicht angemeldet ist', async () => {
    world.user = null
    const res = await ask({ action: 'status' })
    expect(res.status).toBe(401)
    expect(db.upserts).toHaveLength(0)
  })

  it('meldet fehlende Geheimnisse, statt halb zu laufen', async () => {
    delete env.GOOGLE_CLIENT_SECRET
    const res = await ask({ action: 'status' })
    expect(res.status).toBe(503)
    expect((await res.json()).error).toBe('not_configured')
  })

  it('kennt nur seine Aktionen', async () => {
    expect((await ask({ action: 'alles-lesen' })).status).toBe(400)
  })
})

describe('google-token: status', () => {
  it('sagt, ob ein Dauer-Zugang hinterlegt ist', async () => {
    expect(await (await ask({ action: 'status' })).json()).toEqual({ linked: false })
    db.row = { refresh_token: 'r', scope: 's' }
    expect(await (await ask({ action: 'status' })).json()).toEqual({ linked: true })
  })

  it('gibt den Dauer-Zugang selbst nie heraus', async () => {
    db.row = { refresh_token: 'streng-geheim', scope: 's' }
    const text = await (await ask({ action: 'status' })).text()
    expect(text).not.toContain('streng-geheim')
  })
})

describe('google-token: exchange', () => {
  it('tauscht den Code, legt den Dauer-Zugang ab und gibt nur das Stunden-Token zurück', async () => {
    world.google = [
      { ok: true, body: { access_token: 'AT', refresh_token: 'RT', expires_in: 3599, scope: 'a b' } },
    ]
    const res = await ask({ action: 'exchange', code: 'der-code' })
    const body = await res.json()

    expect(body).toEqual({ linked: true, access_token: 'AT', expires_in: 3599, scope: 'a b' })
    expect(JSON.stringify(body)).not.toContain('RT')
    expect(db.upserts[0]).toMatchObject({ user_id: 'user-1', refresh_token: 'RT', scope: 'a b' })
    expect(world.googleCalls[0]?.form).toMatchObject({
      code: 'der-code',
      redirect_uri: 'postmessage',
      grant_type: 'authorization_code',
      client_secret: 'geheim',
    })
  })

  it('scheitert laut, wenn Google keinen Dauer-Zugang gibt und keiner da ist', async () => {
    world.google = [{ ok: true, body: { access_token: 'AT', expires_in: 3599, scope: 'a' } }]
    const res = await ask({ action: 'exchange', code: 'c' })
    expect(res.status).toBe(422)
    expect((await res.json()).error).toBe('no_refresh_token')
    expect(db.upserts).toHaveLength(0)
  })

  it('behält einen vorhandenen Dauer-Zugang, wenn Google keinen neuen gibt', async () => {
    db.row = { refresh_token: 'alt', scope: 'a' }
    world.google = [{ ok: true, body: { access_token: 'AT', expires_in: 3599, scope: 'a' } }]
    const res = await ask({ action: 'exchange', code: 'c' })
    expect(res.status).toBe(200)
    expect(db.upserts).toHaveLength(0)
  })

  it('reicht Googles Ablehnung mit Begründung weiter', async () => {
    world.google = [{ ok: false, body: { error: 'invalid_grant', error_description: 'Code abgelaufen' } }]
    const res = await ask({ action: 'exchange', code: 'c' })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'google', detail: 'Code abgelaufen' })
  })

  it('verlangt einen Code', async () => {
    expect((await ask({ action: 'exchange' })).status).toBe(400)
  })

  it('meldet einen Datenbankfehler, statt Erfolg vorzutäuschen', async () => {
    db.error = { message: 'relation "google_tokens" does not exist' }
    world.google = [{ ok: true, body: { access_token: 'AT', refresh_token: 'RT', scope: 'a' } }]
    const res = await ask({ action: 'exchange', code: 'c' })
    expect(res.status).toBe(500)
    expect((await res.json()).error).toBe('db')
  })
})

describe('google-token: refresh', () => {
  it('sagt „nicht verbunden“, wenn nichts hinterlegt ist, und fragt Google nicht', async () => {
    const res = await ask({ action: 'refresh' })
    expect(await res.json()).toEqual({ linked: false })
    expect(world.googleCalls).toHaveLength(0)
  })

  it('macht aus dem Dauer-Zugang ein frisches Token', async () => {
    db.row = { refresh_token: 'RT', scope: 'gemerkt' }
    world.google = [{ ok: true, body: { access_token: 'NEU', expires_in: 3599 } }]
    const body = await (await ask({ action: 'refresh' })).json()
    expect(body).toEqual({ linked: true, access_token: 'NEU', expires_in: 3599, scope: 'gemerkt' })
    expect(world.googleCalls[0]?.form).toMatchObject({ refresh_token: 'RT', grant_type: 'refresh_token' })
  })

  it('vergisst einen widerrufenen Dauer-Zugang und lässt die App neu verbinden', async () => {
    db.row = { refresh_token: 'RT', scope: 's' }
    world.google = [{ ok: false, body: { error: 'invalid_grant' } }]
    const body = await (await ask({ action: 'refresh' })).json()
    expect(body).toEqual({ linked: false, reason: 'revoked' })
    expect(db.row).toBeNull()
  })

  it('behält den Dauer-Zugang bei einem Googlefehler, der nicht „widerrufen“ heißt', async () => {
    db.row = { refresh_token: 'RT', scope: 's' }
    world.google = [{ ok: false, body: { error: 'temporarily_unavailable' } }]
    const res = await ask({ action: 'refresh' })
    expect(res.status).toBe(502)
    expect(db.row).not.toBeNull()
  })
})

describe('google-token: revoke', () => {
  it('widerruft bei Google und löscht den eigenen Eintrag', async () => {
    db.row = { refresh_token: 'RT', scope: 's' }
    world.google = [{ ok: true, body: {} }]
    const body = await (await ask({ action: 'revoke' })).json()
    expect(body).toEqual({ linked: false })
    expect(db.row).toBeNull()
    expect(world.googleCalls[0]).toMatchObject({ form: { token: 'RT' } })
    expect(world.googleCalls[0]?.url).toContain('revoke')
  })

  it('ist ohne hinterlegten Zugang auch in Ordnung', async () => {
    const res = await ask({ action: 'revoke' })
    expect(res.status).toBe(200)
    expect(world.googleCalls).toHaveLength(0)
  })
})
