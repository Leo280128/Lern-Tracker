import { beforeEach, describe, expect, it, vi } from 'vitest'

/* Nachgebauter Supabase-Client: nur Sitzung und functions.invoke. */
const fake = {
  session: { user: { id: 'u' } } as object | null,
  calls: [] as { action: string; code?: string }[],
  /** Was invoke als Nächstes liefert: Daten oder ein Fehler mit Antwort. */
  next: [] as ({ data: unknown } | { status: number; body: unknown } | { network: true })[],
}

vi.mock('../sync/supabase', () => ({
  getClient: () => ({
    auth: { getSession: async () => ({ data: { session: fake.session } }) },
    functions: {
      invoke: async (_name: string, options: { body: { action: string; code?: string } }) => {
        fake.calls.push(options.body)
        const step = fake.next.shift() ?? { data: { linked: false } }
        if ('data' in step) return { data: step.data, error: null }
        if ('network' in step) return { data: null, error: new Error('Failed to fetch') }
        return {
          data: null,
          error: { context: new Response(JSON.stringify(step.body), { status: step.status }) },
        }
      },
    },
  }),
}))

async function fresh() {
  vi.resetModules()
  return import('./server')
}

beforeEach(() => {
  fake.session = { user: { id: 'u' } }
  fake.calls = []
  fake.next = []
})

describe('serverStatus', () => {
  it('meldet „nicht da“, wenn man nicht bei Supabase angemeldet ist', async () => {
    fake.session = null
    const { serverStatus } = await fresh()
    expect(await serverStatus()).toEqual({ available: false })
    expect(fake.calls).toHaveLength(0)
  })

  it('meldet „nicht da“, wenn die Funktion fehlt (404) oder nicht eingerichtet ist', async () => {
    const { serverStatus } = await fresh()
    fake.next = [{ status: 404, body: {} }]
    expect(await serverStatus()).toEqual({ available: false })
    fake.next = [{ status: 503, body: { error: 'not_configured' } }]
    expect(await serverStatus()).toEqual({ available: false })
  })

  it('meldet „nicht da“ ohne Netz', async () => {
    const { serverStatus } = await fresh()
    fake.next = [{ network: true }]
    expect(await serverStatus()).toEqual({ available: false })
  })

  it('sagt, ob verbunden', async () => {
    const { serverStatus } = await fresh()
    fake.next = [{ data: { linked: true } }]
    expect(await serverStatus()).toEqual({ available: true, linked: true })
    fake.next = [{ data: { linked: false } }]
    expect(await serverStatus()).toEqual({ available: true, linked: false })
  })
})

describe('refreshFromServer', () => {
  it('liefert das Token', async () => {
    const { refreshFromServer } = await fresh()
    fake.next = [{ data: { linked: true, access_token: 'AT', expires_in: 3599, scope: 'a b' } }]
    expect(await refreshFromServer()).toEqual({ accessToken: 'AT', expiresIn: 3599, scope: 'a b' })
  })

  it('teilt sich eine Anfrage, wenn mehrere gleichzeitig fragen', async () => {
    const { refreshFromServer } = await fresh()
    fake.next = [{ data: { linked: true, access_token: 'AT', expires_in: 3599, scope: 'a' } }]
    const [a, b] = await Promise.all([refreshFromServer(), refreshFromServer()])
    expect(a).toEqual(b)
    expect(fake.calls).toHaveLength(1)
  })

  it('fragt nach einem Fehlschlag fünf Minuten lang nicht noch einmal', async () => {
    const { refreshFromServer } = await fresh()
    fake.next = [{ data: { linked: false } }]
    expect(await refreshFromServer()).toBeNull()
    expect(await refreshFromServer()).toBeNull()
    expect(fake.calls).toHaveLength(1)
  })
})

describe('exchangeCode', () => {
  it('schickt den Code und gibt das Token zurück', async () => {
    const { exchangeCode } = await fresh()
    fake.next = [{ data: { linked: true, access_token: 'AT', expires_in: 3599, scope: 'a' } }]
    await expect(exchangeCode('abc')).resolves.toMatchObject({ accessToken: 'AT' })
    expect(fake.calls[0]).toEqual({ action: 'exchange', code: 'abc' })
  })

  it('erklärt, was zu tun ist, wenn Google keinen Dauer-Zugang gibt', async () => {
    const { exchangeCode } = await fresh()
    fake.next = [{ status: 422, body: { error: 'no_refresh_token' } }]
    await expect(exchangeCode('abc')).rejects.toThrow(/permissions/)
  })

  it('weist auf das fehlende SQL hin, wenn die Tabelle fehlt', async () => {
    const { exchangeCode } = await fresh()
    fake.next = [{ status: 500, body: { error: 'db', detail: 'relation does not exist' } }]
    await expect(exchangeCode('abc')).rejects.toThrow(/schema\.sql/)
  })

  it('gibt Googles Begründung weiter', async () => {
    const { exchangeCode } = await fresh()
    fake.next = [{ status: 400, body: { error: 'google', detail: 'Code abgelaufen' } }]
    await expect(exchangeCode('abc')).rejects.toThrow(/Code abgelaufen/)
  })
})
