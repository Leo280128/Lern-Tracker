import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LocalSession, LocalSettings, LocalSubject } from '../types'

/* ------------------------------------------------------------------
   Nachgebautes Supabase. Es ahmt genau die drei Dinge nach, auf die
   sich der Sync verlässt: die Sitzung, den Upsert und die gefilterte
   Abfrage. Der Filter vergleicht wie Postgres über echte Zeitpunkte,
   nicht über Zeichenketten — sonst würde der Test den Fehler
   verstecken, den er finden soll.
   ------------------------------------------------------------------ */
interface UpsertCall {
  table: string
  payload: Record<string, unknown>[]
  onConflict: string
}

const state = {
  upserts: [] as UpsertCall[],
  selects: [] as { table: string; since: string }[],
  remote: {} as Record<string, Record<string, unknown>[]>,
  session: { id: 'user-1', email: 'leo@example.test' } as { id: string; email: string } | null,
  // Entweder für alle Tabellen derselbe Fehler oder einer je Tabelle.
  upsertError: null as string | ((table: string) => string | null) | null,
}

const fakeClient = {
  auth: {
    getSession: async () => ({
      data: { session: state.session ? { user: state.session } : null },
    }),
  },
  from(table: string) {
    return {
      async upsert(payload: Record<string, unknown>[], options: { onConflict: string }) {
        state.upserts.push({ table, payload, onConflict: options.onConflict })
        const failure =
          typeof state.upsertError === 'function' ? state.upsertError(table) : state.upsertError
        return { error: failure ? { message: failure } : null }
      },
      select() {
        return {
          gt(_field: string, since: string) {
            return {
              async order() {
                state.selects.push({ table, since })
                const rows = (state.remote[table] ?? []).filter(
                  (row) => Date.parse(String(row.updated_at)) > Date.parse(since),
                )
                return { data: rows, error: null }
              },
            }
          },
        }
      },
    }
  },
}

vi.mock('./supabase', () => ({
  getClient: () => fakeClient,
  resetClient: () => undefined,
}))

/* ------------------------------------------------------------------ */

const STAMP = '2026-12-07T10:00:00.000Z'

function subject(overrides: Partial<LocalSubject> = {}): LocalSubject {
  return {
    id: 'sub-1',
    name: 'Mathe',
    color_slot: 1,
    weekly_goal_minutes: 180,
    sort_order: 0,
    archived: false,
    created_at: STAMP,
    updated_at: STAMP,
    deleted_at: null,
    dirty: 1,
    ...overrides,
  }
}

function session(overrides: Partial<LocalSession> = {}): LocalSession {
  return {
    id: 'ses-1',
    subject_id: 'sub-1',
    date: '2026-12-07',
    minutes: 45,
    topic: 'Integrale',
    note: '',
    focus: 4,
    source: 'manual',
    started_at: null,
    ended_at: null,
    created_at: STAMP,
    updated_at: STAMP,
    deleted_at: null,
    dirty: 1,
    ...overrides,
  }
}

/** Eine Eintragszeile, wie der Server sie liefert. */
function remoteSession(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'ses-1',
    user_id: 'user-1',
    subject_id: 'sub-1',
    date: '2026-12-09',
    minutes: 90,
    topic: '',
    note: '',
    focus: null,
    source: 'manual',
    started_at: null,
    ended_at: null,
    created_at: STAMP,
    updated_at: STAMP,
    deleted_at: null,
    ...overrides,
  }
}

/** Eine Einstellungszeile, wie der Server sie liefert. */
function remoteSettings(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    user_id: 'user-1',
    id: 'singleton',
    display_name: 'Leopold',
    daily_goals: [90, 90, 90, 90, 90, 90, 90],
    timer: null,
    pomodoro_work: 25,
    pomodoro_break: 5,
    pomodoro_long_break: 15,
    pomodoro_cycle: 4,
    theme: 'system',
    updated_at: STAMP,
    ...overrides,
  }
}

let openDb: typeof import('../db') | null = null

/**
 * Jeder Test bekommt eine leere Datenbank und frisch geladene Module.
 * Die Verbindung des vorigen Laufs muss zuerst geschlossen werden — sonst
 * blockiert sie das Löschen und der nächste Test wartet ewig.
 */
async function freshModules() {
  if (openDb) {
    ;(await openDb.getDB()).close()
    openDb = null
  }
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase('lern-tracker')
    request.onsuccess = () => resolve()
    request.onerror = () => resolve()
    request.onblocked = () => resolve()
  })
  vi.resetModules()
  const db = await import('../db')
  const sync = await import('./sync')
  openDb = db
  return { db, sync }
}

beforeEach(() => {
  state.upserts = []
  state.selects = []
  state.remote = {}
  state.session = { id: 'user-1', email: 'leo@example.test' }
  state.upsertError = null
})

describe('Push', () => {
  it('hängt user_id an und entfernt das lokale Markierungsfeld', async () => {
    const { db, sync } = await freshModules()
    await db.putRows('subjects', [subject()])
    await db.putRows('sessions', [session()])

    await sync.syncNow()

    const pushedSubject = state.upserts.find((call) => call.table === 'subjects')
    expect(pushedSubject?.payload).toHaveLength(1)
    expect(pushedSubject?.payload[0]).toMatchObject({ id: 'sub-1', name: 'Mathe', user_id: 'user-1' })
    expect(pushedSubject?.payload[0]).not.toHaveProperty('dirty')

    const pushedSession = state.upserts.find((call) => call.table === 'sessions')
    expect(pushedSession?.payload[0]).toMatchObject({ minutes: 45, user_id: 'user-1' })
  })

  it('nimmt für jede Tabelle das richtige Konfliktziel', async () => {
    const { db, sync } = await freshModules()
    await db.putRows('subjects', [subject()])
    await db.putRows('sessions', [session()])
    const { defaultSettings } = await import('../seed')
    await db.putRows('settings', [{ ...defaultSettings(), updated_at: STAMP, dirty: 1 }])

    await sync.syncNow()

    const targets = Object.fromEntries(state.upserts.map((call) => [call.table, call.onConflict]))
    // Von den Einstellungen gibt es genau eine Zeile pro Konto — deshalb
    // erkennt der Server sie an user_id, nicht an der id.
    expect(targets).toEqual({
      subjects: 'id',
      sessions: 'id',
      settings: 'user_id',
    })
  })

  it('löscht die Markierung nach erfolgreichem Push', async () => {
    const { db, sync } = await freshModules()
    await db.putRows('subjects', [subject()])

    await sync.syncNow()

    expect(await db.getDirty('subjects')).toHaveLength(0)
    expect(sync.getStatus().pending).toBe(0)
  })

  it('behält die Markierung, wenn der Server den Push ablehnt', async () => {
    const { db, sync } = await freshModules()
    await db.putRows('subjects', [subject()])
    state.upsertError = 'permission denied'

    await sync.syncNow()

    expect(await db.getDirty('subjects')).toHaveLength(1)
    expect(sync.getStatus().phase).toBe('error')
    expect(sync.getStatus().message).toContain('permission denied')
  })

  it('rührt nichts an, solange niemand angemeldet ist', async () => {
    const { db, sync } = await freshModules()
    await db.putRows('subjects', [subject()])
    state.session = null

    await sync.syncNow()

    expect(state.upserts).toHaveLength(0)
    expect(sync.getStatus().phase).toBe('signed-out')
    expect(await db.getDirty('subjects')).toHaveLength(1)
  })
})

describe('Pull', () => {
  it('übernimmt eine neuere Serverzeile und vereinheitlicht den Zeitstempel', async () => {
    const { db, sync } = await freshModules()
    await db.putRows('subjects', [subject({ dirty: 0, name: 'Mathe' })])
    state.remote['subjects'] = [
      {
        id: 'sub-1',
        user_id: 'user-1',
        name: 'Mathematik',
        color_slot: 1,
        weekly_goal_minutes: 240,
        sort_order: 0,
        archived: false,
        created_at: '2026-12-07T10:00:00+00:00',
        // Schreibweise wie von Postgres geliefert.
        updated_at: '2026-12-07T12:00:00+00:00',
        deleted_at: null,
      },
    ]

    await sync.syncNow()

    const stored = (await db.readAll()).subjects[0]
    expect(stored?.name).toBe('Mathematik')
    expect(stored?.weekly_goal_minutes).toBe(240)
    expect(stored?.updated_at).toBe('2026-12-07T12:00:00.000Z')
    expect(stored?.dirty).toBe(0)
    expect(stored).not.toHaveProperty('user_id')
  })

  it('lässt eine neuere lokale Zeile unangetastet', async () => {
    const { db, sync } = await freshModules()
    await db.putRows('subjects', [
      subject({ dirty: 0, name: 'lokal neuer', updated_at: '2026-12-07T14:00:00.000Z' }),
    ])
    state.remote['subjects'] = [
      {
        id: 'sub-1',
        user_id: 'user-1',
        name: 'vom Server',
        color_slot: 1,
        weekly_goal_minutes: 180,
        sort_order: 0,
        archived: false,
        created_at: STAMP,
        updated_at: '2026-12-07T12:00:00+00:00',
        deleted_at: null,
      },
    ]

    await sync.syncNow()

    expect((await db.readAll()).subjects[0]?.name).toBe('lokal neuer')
  })

  it('übernimmt eine Löschung vom anderen Gerät', async () => {
    const { db, sync } = await freshModules()
    await db.putRows('sessions', [session({ dirty: 0 })])
    state.remote['sessions'] = [
      {
        id: 'ses-1',
        user_id: 'user-1',
        subject_id: 'sub-1',
        date: '2026-12-07',
        minutes: 45,
        topic: 'Integrale',
        note: '',
        focus: 4,
        source: 'manual',
        started_at: null,
        ended_at: null,
        created_at: STAMP,
        updated_at: '2026-12-07T13:00:00+00:00',
        deleted_at: '2026-12-07T13:00:00+00:00',
      },
    ]

    await sync.syncNow()

    expect((await db.readAll()).sessions[0]?.deleted_at).toBe('2026-12-07T13:00:00.000Z')
  })

  it('holt beim zweiten Lauf nur noch Neueres', async () => {
    const { db, sync } = await freshModules()
    await db.putRows('subjects', [subject({ dirty: 0 })])
    state.remote['subjects'] = [
      {
        id: 'sub-2',
        user_id: 'user-1',
        name: 'Bio',
        color_slot: 3,
        weekly_goal_minutes: 180,
        sort_order: 1,
        archived: false,
        created_at: STAMP,
        updated_at: '2026-12-07T12:00:00+00:00',
        deleted_at: null,
      },
    ]

    await sync.syncNow()
    const firstSince = state.selects.find((call) => call.table === 'subjects')?.since
    expect(firstSince).toBe('1970-01-01T00:00:00.000Z')

    state.selects = []
    await sync.syncNow()

    // Gefragt wird ab dem jüngsten gesehenen Zeitstempel, zehn Minuten
    // zurückgesetzt: so fällt keine Zeile durchs Raster, die hinterherkommt.
    expect(state.selects.find((call) => call.table === 'subjects')?.since).toBe(
      '2026-12-07T11:50:00.000Z',
    )
    // Dieselbe Zeile wird trotzdem nicht doppelt angelegt.
    expect((await db.readAll()).subjects).toHaveLength(2)
  })

  it('holt eine Zeile nach, die zwischen zwei Abfragen hinten eingereiht wurde', async () => {
    const { db, sync } = await freshModules()

    // Erster Abgleich: dieses Gerät sieht einen Eintrag von 12:00:06 und
    // merkt sich diesen Zeitstempel als Stand.
    state.remote['sessions'] = [remoteSession({ id: 'ses-ipad', updated_at: '2026-12-09T12:00:06+00:00' })]
    await sync.syncNow()
    expect((await db.readAll()).sessions.map((s) => s.id)).toEqual(['ses-ipad'])

    // Das andere Gerät hatte kurz davor geschrieben — mit seiner eigenen Uhr
    // und damit mit einem älteren Zeitstempel. Auf dem Server wird die Zeile
    // erst jetzt sichtbar. Ein Merker, der strikt nach vorn fragt, läuft an
    // ihr für immer vorbei.
    state.remote['sessions'].push(
      remoteSession({ id: 'ses-imac', minutes: 210, updated_at: '2026-12-09T12:00:05+00:00' }),
    )
    await sync.syncNow()

    expect((await db.readAll()).sessions.map((s) => s.id).sort()).toEqual(['ses-imac', 'ses-ipad'])
  })

  it('füllt fehlende Felder einer alten Einstellungs-Zeile auf', async () => {
    const { db, sync } = await freshModules()
    state.remote['settings'] = [
      {
        id: 'singleton',
        user_id: 'user-1',
        // display_name fehlt: Zeile stammt aus einer älteren Fassung.
        daily_goal_minutes: 120,
        pomodoro_work: 25,
        pomodoro_break: 5,
        pomodoro_long_break: 15,
        pomodoro_cycle: 4,
        theme: 'dark',
        updated_at: '2026-12-07T12:00:00+00:00',
      },
    ]

    await sync.syncNow()

    const stored = (await db.readAll()).settings as LocalSettings | undefined
    // Das frühere einzelne Tagesziel gilt jetzt für alle sieben Wochentage.
    expect(stored?.daily_goals).toEqual([120, 120, 120, 120, 120, 120, 120])
    expect(stored?.theme).toBe('dark')
    expect(stored?.display_name).toBe('')
  })

  it('überschreibt gesetzte Wochentagsziele nicht mit einer Zeile ohne die Spalte', async () => {
    const { db, sync } = await freshModules()
    const { defaultSettings } = await import('../seed')
    await db.putRows('settings', [
      {
        ...defaultSettings(),
        daily_goals: [60, 90, 90, 120, 45, 0, 0],
        // Älter als die Serverzeile: das andere Gerät hat zuletzt geschrieben.
        updated_at: '2026-12-07T10:00:00.000Z',
        dirty: 0,
      },
    ])

    // Eine Datenbank ohne die Spalte `daily_goals` liefert genau das: eine
    // neuere Zeile, die von Wochentagszielen nichts weiß.
    state.remote['settings'] = [
      {
        id: 'singleton',
        user_id: 'user-1',
        display_name: '',
        daily_goal_minutes: 90,
        pomodoro_work: 45,
        pomodoro_break: 5,
        pomodoro_long_break: 15,
        pomodoro_cycle: 4,
        theme: 'dark',
        updated_at: '2026-12-08T12:00:00+00:00',
      },
    ]

    await sync.syncNow()

    const stored = (await db.readAll()).settings as LocalSettings | undefined
    expect(stored?.daily_goals).toEqual([60, 90, 90, 120, 45, 0, 0])
    // Was die Zeile mitbringt, kommt trotzdem an.
    expect(stored?.pomodoro_work).toBe(45)
    expect(stored?.theme).toBe('dark')
  })
})

describe('Status', () => {
  it('meldet nach einem sauberen Lauf den Zeitpunkt des Abgleichs', async () => {
    const { db, sync } = await freshModules()
    await db.putRows('subjects', [subject()])

    await sync.syncNow()

    const status = sync.getStatus()
    expect(status.phase).toBe('idle')
    expect(status.email).toBe('leo@example.test')
    expect(status.pending).toBe(0)
    expect(status.lastSync).not.toBeNull()
  })
})

describe('Teilausfall', () => {
  it('schiebt die übrigen Tabellen hoch, wenn eine scheitert, und meldet den Fehler', async () => {
    const { db, sync } = await freshModules()
    await db.putRows('subjects', [subject()])
    await db.putRows('sessions', [session()])
    const { defaultSettings } = await import('../seed')
    // Selbst eingestellt, also hochzuladen — die reine Erstbelegung wäre es nicht.
    await db.putRows('settings', [{ ...defaultSettings(), updated_at: STAMP, dirty: 1 }])

    // So verhält sich Postgres, wenn eine Spalte fehlt.
    state.upsertError = (table) =>
      table === 'settings' ? 'column settings.daily_goals does not exist' : null

    await sync.syncNow()

    // Fächer und Einträge sind sauber durch — ihre Markierung ist weg.
    expect(await db.getDirty('subjects')).toHaveLength(0)
    expect(await db.getDirty('sessions')).toHaveLength(0)
    // Die Einstellungen bleiben markiert, damit sie es später nochmal versuchen.
    expect(await db.getDirty('settings')).toHaveLength(1)

    const status = sync.getStatus()
    expect(status.phase).toBe('error')
    expect(status.message).toContain('daily_goals')
    // Bei einer fehlenden Spalte steht in der Meldung, was zu tun ist.
    expect(status.message).toContain('schema.sql')
  })
})

describe('Erstbelegung eines leeren Geräts', () => {
  /**
   * Der Fall, der Leopold mehrfach die Wochentagsziele gekostet hat: nach
   * einer Neuinstallation ist die lokale Datenbank leer, die App legt ihre
   * Startwerte an — und schob sie früher als jüngste Fassung auf den Server,
   * wo sie die echten Ziele überschrieben.
   */
  it('lädt die Startwerte nicht hoch und übernimmt den Stand vom Server', async () => {
    const { db, sync } = await freshModules()
    const { defaultSettings, seedSubjects } = await import('../seed')
    await db.putRows('settings', [defaultSettings()])
    await db.putRows('subjects', seedSubjects())

    const goals = [240, 240, 240, 300, 120, 420, 180]
    state.remote['settings'] = [remoteSettings({ daily_goals: goals })]

    await sync.syncNow()

    // Nichts von der Erstbelegung geht nach oben.
    expect(state.upserts.map((call) => call.table)).toEqual([])

    // Und der echte Stand kommt herunter.
    const stored = await db.readAll()
    expect(stored.settings?.daily_goals).toEqual(goals)
    expect(stored.settings?.display_name).toBe('Leopold')
  })

  it('behält eine selbst gesetzte Einstellung gegen eine ältere Serverzeile', async () => {
    const { db, sync } = await freshModules()
    const { defaultSettings } = await import('../seed')
    const mine = [240, 240, 240, 300, 120, 420, 180]
    await db.putRows('settings', [
      { ...defaultSettings(), daily_goals: mine, updated_at: '2026-12-10T09:00:00.000Z', dirty: 1 },
    ])
    state.remote['settings'] = [remoteSettings({ updated_at: '2026-12-09T09:00:00.000Z' })]

    await sync.syncNow()

    expect((await db.readAll()).settings?.daily_goals).toEqual(mine)
  })
})
