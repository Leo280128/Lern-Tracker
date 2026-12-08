import type { Session } from '@supabase/supabase-js'
import { clearDirty, getDirty, getMeta, putRows, readAll, setMeta, type AnyLocalRow } from '../db'
import { normalizeSettings } from '../seed'
import { emitRemoteChange, onLocalChange } from '../bus'
import type { SyncTable } from '../types'
import { getClient } from './supabase'
import { latestStamp, mergeRemote, normalizeTimestamps, type Versioned } from './merge'

const TABLES: SyncTable[] = ['subjects', 'sessions', 'settings']
/** Worüber der Upsert eine vorhandene Zeile erkennt. */
const CONFLICT_TARGET: Record<SyncTable, string> = {
  subjects: 'id',
  sessions: 'id',
  settings: 'user_id',
}
const EPOCH = '1970-01-01T00:00:00.000Z'
const PULL_KEY = (table: SyncTable) => `pull:${table}`

export type SyncPhase = 'idle' | 'running' | 'offline' | 'error' | 'unconfigured' | 'signed-out'

export interface SyncStatus {
  phase: SyncPhase
  lastSync: string | null
  pending: number
  message: string | null
  email: string | null
}

let status: SyncStatus = {
  phase: 'unconfigured',
  lastSync: null,
  pending: 0,
  message: null,
  email: null,
}

const listeners = new Set<(s: SyncStatus) => void>()

export function onStatus(fn: (s: SyncStatus) => void): () => void {
  listeners.add(fn)
  fn(status)
  return () => listeners.delete(fn)
}

function update(patch: Partial<SyncStatus>): void {
  status = { ...status, ...patch }
  for (const fn of listeners) fn(status)
}

export function getStatus(): SyncStatus {
  return status
}

/** Zählt, was noch auf den Server wartet. */
async function countPending(): Promise<number> {
  const rows = await Promise.all(TABLES.map((table) => getDirty(table)))
  return rows.reduce((sum, list) => sum + list.length, 0)
}

function stripLocal(row: AnyLocalRow, userId: string): Record<string, unknown> {
  const { dirty: _dirty, ...rest } = row as AnyLocalRow & { dirty: 0 | 1 }
  return { ...rest, user_id: userId }
}

let running: Promise<void> | null = null

export async function syncNow(): Promise<void> {
  if (running) return running
  running = run().finally(() => {
    running = null
  })
  return running
}

async function run(): Promise<void> {
  const client = getClient()
  if (!client) {
    update({ phase: 'unconfigured', message: null, pending: await countPending() })
    return
  }

  const { data: auth } = await client.auth.getSession()
  const session: Session | null = auth.session
  if (!session) {
    update({ phase: 'signed-out', email: null, pending: await countPending() })
    return
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    update({ phase: 'offline', email: session.user.email ?? null, pending: await countPending() })
    return
  }

  update({ phase: 'running', message: null, email: session.user.email ?? null })

  try {
    let changed = false

    // Scheitert eine Tabelle, laufen die übrigen trotzdem weiter. Sonst legt
    // eine einzelne fehlende Spalte auf dem Server den gesamten Abgleich
    // still — auch für Einträge, mit denen sie nichts zu tun hat. Gemeldet
    // wird am Ende trotzdem, sonst bliebe der Fehler unbemerkt.
    const failures: string[] = []

    // 1. Lokale Änderungen hochschieben — damit der Pull sie schon kennt.
    for (const table of TABLES) {
      const dirty = await getDirty(table)
      if (dirty.length === 0) continue
      const payload = dirty.map((row) => stripLocal(row, session.user.id))
      const { error } = await client
        .from(table)
        .upsert(payload, { onConflict: CONFLICT_TARGET[table] })
      if (error) {
        failures.push(`${table}: ${error.message}`)
        continue
      }
      await clearDirty(
        table,
        dirty.map((row) => ({ id: row.id, updated_at: row.updated_at })),
      )
    }

    // 2. Alles holen, was seit dem letzten Pull neuer ist.
    const local = await readAll()
    const localByTable: Record<SyncTable, AnyLocalRow[]> = {
      subjects: local.subjects,
      sessions: local.sessions,
      settings: local.settings ? [local.settings] : [],
    }

    for (const table of TABLES) {
      const since = (await getMeta<string>(PULL_KEY(table))) ?? EPOCH
      const { data, error } = await client
        .from(table)
        .select('*')
        .gt('updated_at', since)
        .order('updated_at', { ascending: true })
      if (error) {
        failures.push(`${table}: ${error.message}`)
        continue
      }

      const remote = (data ?? [])
        .map(({ user_id: _userId, ...rest }) => normalizeTimestamps(rest))
        .filter((row): row is Record<string, unknown> & Versioned => typeof row.updated_at === 'string')
      if (remote.length === 0) continue

      const writes = mergeRemote(
        localByTable[table] as unknown as (Versioned & { dirty: 0 | 1 })[],
        remote,
      )
      // Eine Einstellungs-Zeile vom Server kann aus einer älteren App-Version
      // stammen; fehlende Felder kommen aus den Standardwerten.
      const prepared =
        table === 'settings'
          ? writes.map((row) => ({ ...normalizeSettings(row), dirty: 0 as const }))
          : writes

      if (prepared.length > 0) {
        await putRows(table, prepared as unknown as AnyLocalRow[])
        changed = true
      }
      await setMeta(PULL_KEY(table), latestStamp(remote, since))
    }

    if (changed) emitRemoteChange()
    if (failures.length > 0) throw new Error(failures.join(' · '))

    const stamp = new Date().toISOString()
    await setMeta('lastSync', stamp)
    update({ phase: 'idle', lastSync: stamp, pending: await countPending(), message: null })
  } catch (error) {
    update({
      phase: 'error',
      message: error instanceof Error ? error.message : 'Unbekannter Fehler',
      pending: await countPending(),
    })
  }
}

/** Nach einem Login einmal alles neu holen. */
export async function resetPullMarkers(): Promise<void> {
  for (const table of TABLES) await setMeta(PULL_KEY(table), EPOCH)
}

let started = false
let debounce: number | undefined

/** Hängt den Sync an die Lebenszyklus-Ereignisse der App. */
export function startSync(): () => void {
  if (started) return () => undefined
  started = true

  void (async () => {
    update({ lastSync: (await getMeta<string>('lastSync')) ?? null, pending: await countPending() })
    await syncNow()
  })()

  const unsubscribe = onLocalChange(() => {
    void countPending().then((pending) => update({ pending }))
    window.clearTimeout(debounce)
    debounce = window.setTimeout(() => void syncNow(), 2500)
  })

  const onOnline = () => void syncNow()
  const onVisible = () => {
    if (document.visibilityState === 'visible') void syncNow()
  }
  const interval = window.setInterval(() => void syncNow(), 60_000)

  window.addEventListener('online', onOnline)
  document.addEventListener('visibilitychange', onVisible)

  return () => {
    started = false
    unsubscribe()
    window.clearInterval(interval)
    window.clearTimeout(debounce)
    window.removeEventListener('online', onOnline)
    document.removeEventListener('visibilitychange', onVisible)
  }
}
