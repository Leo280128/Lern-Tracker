import type { Session } from '@supabase/supabase-js'
import { clearDirty, getDirty, getMeta, putRows, readAll, setMeta, type AnyLocalRow } from '../db'
import { normalizeSettings } from '../seed'
import { EPOCH, nowStamp } from '../ids'
import { emitRemoteChange, onLocalChange } from '../bus'
import type { LocalSettings, SyncTable } from '../types'
import { getClient } from './supabase'
import { latestStamp, mergeRemote, normalizeTimestamps, type Versioned } from './merge'

const TABLES: SyncTable[] = ['subjects', 'sessions', 'settings', 'tasks', 'events']
/** Worüber der Upsert eine vorhandene Zeile erkennt. */
const CONFLICT_TARGET: Record<SyncTable, string> = {
  subjects: 'id',
  sessions: 'id',
  settings: 'user_id',
  tasks: 'id',
  events: 'id',
}

/** Abgleich-Takt, je nachdem ob das Fenster vorn ist. */
const VISIBLE_SYNC_MS = 20_000
const HIDDEN_SYNC_MS = 120_000
const PULL_KEY = (table: SyncTable) => `pull:${table}`

/**
 * Wie weit hinter den eigenen Stand jede Abfrage zurückgreift.
 *
 * Der Zeitstempel einer Zeile kommt von der Uhr des Geräts, das sie
 * geschrieben hat, und wird gesetzt, bevor sie auf dem Server landet. Zwei
 * Geräte schreiben damit nicht in derselben Reihenfolge, in der ihre Zeilen
 * sichtbar werden: eine Zeile mit 12:00:05 kann nach einer mit 12:00:06
 * ankommen. Wer dann nur noch „alles nach 12:00:06“ holt, läuft an ihr für
 * immer vorbei — genau so verschwindet ein Eintrag, der auf dem einen Gerät
 * steht und auf dem anderen nie auftaucht. Deshalb überlappt jede Abfrage.
 * Doppelt geholte Zeilen kosten nichts: gleich alte werden nicht geschrieben.
 */
const PULL_OVERLAP_MS = 10 * 60_000

/**
 * Tabellen, die seit dem Start noch keinen vollständigen Abgleich hatten.
 *
 * Einmal pro Start wird alles geholt statt nur das Neue. Das ist bei diesem
 * Datenbestand eine Abfrage von wenigen Kilobyte und holt alles zurück, was
 * ein Gerät je übersprungen hat — auch das, was vor der Überlappung durchs
 * Raster gefallen ist.
 */
const needFullPull = new Set<SyncTable>(TABLES)

/** Startpunkt der nächsten Abfrage: der eigene Stand, ein Stück zurückgesetzt. */
function pullFrom(table: SyncTable, marker: string): string {
  if (needFullPull.has(table)) return EPOCH
  const parsed = Date.parse(marker)
  if (Number.isNaN(parsed)) return EPOCH
  return new Date(parsed - PULL_OVERLAP_MS).toISOString()
}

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
      tasks: local.tasks,
      events: local.events,
    }

    for (const table of TABLES) {
      const marker = (await getMeta<string>(PULL_KEY(table))) ?? EPOCH
      const { data, error } = await client
        .from(table)
        .select('*')
        .gt('updated_at', pullFrom(table, marker))
        .order('updated_at', { ascending: true })
      if (error) {
        failures.push(`${table}: ${error.message}`)
        continue
      }
      needFullPull.delete(table)

      const remote = (data ?? [])
        .map(({ user_id: _userId, ...rest }) => normalizeTimestamps(rest))
        .filter((row): row is Record<string, unknown> & Versioned => typeof row.updated_at === 'string')
      if (remote.length === 0) continue

      const writes = mergeRemote(
        localByTable[table] as unknown as (Versioned & { dirty: 0 | 1 })[],
        remote,
      )
      // Eine Einstellungs-Zeile vom Server kann aus einer älteren App-Version
      // oder aus einer Datenbank mit fehlenden Spalten stammen. Was sie nicht
      // mitbringt, behält den lokalen Wert — sonst stünde nach jedem Abgleich
      // wieder das Standard-Tagesziel da statt des selbst gesetzten.
      const prepared =
        table === 'settings'
          ? writes.map((row) => mergeSettingsRow(row, local.settings))
          : writes

      if (prepared.length > 0) {
        await putRows(table, prepared as unknown as AnyLocalRow[])
        changed = true
      }
      // Der eigene Stand ist der Rückfallwert, nicht der überlappte
      // Startpunkt — sonst liefe der Merker bei jeder Abfrage zurück.
      await setMeta(PULL_KEY(table), latestStamp(remote, marker))
    }

    if (changed) emitRemoteChange()
    if (failures.length > 0) throw new Error(describeFailures(failures))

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

/**
 * Eine fehlende Spalte ist der einzige Fehler, bei dem nicht die App etwas
 * falsch macht, sondern die Datenbank hinterherhängt. Dann steht hier, was zu
 * tun ist — sonst bliebe es bei einer Meldung, die niemand deuten kann.
 */
const MISSING_COLUMN = /could not find the '[a-z_]+' column|column [^ ]+ does not exist/i

/** Felder, die eine Einstellungs-Zeile vom Server mitbringen sollte. */
const SETTINGS_FIELDS = ['daily_goals', 'timer'] as const

/**
 * Mischt eine Einstellungs-Zeile vom Server mit dem lokalen Stand.
 *
 * Fehlt der Zeile eine Spalte, die diese App kennt, kann sie den Wert gar
 * nicht ausdrücken — dann bleibt der lokale stehen. Die gemischte Zeile ist
 * damit die neueste Fassung und bekommt einen eigenen Zeitstempel: ohne den
 * holt sie das zweite Gerät nie ab, weil es den alten schon gesehen hat.
 */
function mergeSettingsRow(remote: object, local: LocalSettings | undefined): LocalSettings {
  const merged = normalizeSettings(remote, local)
  const incomplete = SETTINGS_FIELDS.some((field) => !(field in remote))
  if (!incomplete || !local) return { ...merged, dirty: local?.dirty ?? 0 }
  return { ...merged, updated_at: nowStamp(), dirty: 1 }
}

function describeFailures(failures: string[]): string {
  const text = failures.join(' · ')
  if (!MISSING_COLUMN.test(text)) return text
  return `${text} — Die Tabellen in Supabase sind älter als die App. Führe supabase/schema.sql im SQL-Editor des Projekts aus, danach läuft der Abgleich von selbst weiter.`
}

/** Nach einem Login einmal alles neu holen. */
export async function resetPullMarkers(): Promise<void> {
  for (const table of TABLES) {
    needFullPull.add(table)
    await setMeta(PULL_KEY(table), EPOCH)
  }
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

  // Sichtbar wird häufiger abgeglichen. Ein Timer, der auf dem anderen Gerät
  // läuft, soll hier nicht eine Minute hinterherhängen; im Hintergrund reicht
  // der seltene Takt, weil die Rückkehr ohnehin sofort abgleicht.
  let lastTick = Date.now()
  const interval = window.setInterval(() => {
    const due = document.visibilityState === 'visible' ? VISIBLE_SYNC_MS : HIDDEN_SYNC_MS
    if (Date.now() - lastTick < due) return
    lastTick = Date.now()
    void syncNow()
  }, 5_000)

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
