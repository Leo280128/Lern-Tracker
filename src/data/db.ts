import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type {
  LocalEvent,
  LocalSession,
  LocalSettings,
  LocalSubject,
  LocalTask,
  SyncTable,
} from './types'

const DB_NAME = 'lern-tracker'
/**
 * Version 2 entfernt den Prüfungs-Speicher. Bestehende Datenbanken müssen
 * ihn beim Öffnen loswerden, sonst bleibt er als Leiche liegen.
 * Version 3 legt die Aufgaben und die Termine an.
 */
const DB_VERSION = 3

/** Werte im `meta`-Store, die nur dieses Gerät betreffen. */
export interface MetaRecord {
  key: string
  value: unknown
}

interface LernTrackerDB extends DBSchema {
  subjects: {
    key: string
    value: LocalSubject
    indexes: { by_dirty: number }
  }
  sessions: {
    key: string
    value: LocalSession
    indexes: { by_dirty: number; by_date: string; by_subject: string }
  }
  settings: {
    key: string
    value: LocalSettings
    indexes: { by_dirty: number }
  }
  tasks: {
    key: string
    value: LocalTask
    indexes: { by_dirty: number; by_status: string }
  }
  events: {
    key: string
    value: LocalEvent
    indexes: { by_dirty: number; by_date: string }
  }
  meta: {
    key: string
    value: MetaRecord
  }
}

let dbPromise: Promise<IDBPDatabase<LernTrackerDB>> | null = null

export function getDB(): Promise<IDBPDatabase<LernTrackerDB>> {
  if (!dbPromise) {
    dbPromise = openDB<LernTrackerDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion) {
        const names: DOMStringList = db.objectStoreNames

        if (oldVersion < 1) {
          const subjects = db.createObjectStore('subjects', { keyPath: 'id' })
          subjects.createIndex('by_dirty', 'dirty')

          const sessions = db.createObjectStore('sessions', { keyPath: 'id' })
          sessions.createIndex('by_dirty', 'dirty')
          sessions.createIndex('by_date', 'date')
          sessions.createIndex('by_subject', 'subject_id')

          const settings = db.createObjectStore('settings', { keyPath: 'id' })
          settings.createIndex('by_dirty', 'dirty')

          db.createObjectStore('meta', { keyPath: 'key' })
        }

        // 'exams' steht nicht mehr im Schema-Typ, liegt in alten Datenbanken
        // aber noch da — daher die Umgehung.
        if (names.contains('exams')) {
          db.deleteObjectStore('exams' as never)
        }

        if (!names.contains('tasks')) {
          const tasks = db.createObjectStore('tasks', { keyPath: 'id' })
          tasks.createIndex('by_dirty', 'dirty')
          tasks.createIndex('by_status', 'status')
        }

        if (!names.contains('events')) {
          const events = db.createObjectStore('events', { keyPath: 'id' })
          events.createIndex('by_dirty', 'dirty')
          events.createIndex('by_date', 'date')
        }
      },
    })
  }
  return dbPromise
}

export async function readAll(): Promise<{
  subjects: LocalSubject[]
  sessions: LocalSession[]
  settings: LocalSettings | undefined
  tasks: LocalTask[]
  events: LocalEvent[]
}> {
  const db = await getDB()
  const [subjects, sessions, settingsRows, tasks, events] = await Promise.all([
    db.getAll('subjects'),
    db.getAll('sessions'),
    db.getAll('settings'),
    db.getAll('tasks'),
    db.getAll('events'),
  ])
  return { subjects, sessions, settings: settingsRows[0], tasks, events }
}

/** Eine Zeile aus einer der synchronisierten Tabellen. */
export type AnyLocalRow = LocalSubject | LocalSession | LocalSettings | LocalTask | LocalEvent

/**
 * idb kann den Store-Typ nicht mehr auflösen, sobald der Tabellenname erst zur
 * Laufzeit bekannt ist. Diese schmale Sicht auf die Datenbank ist die einzige
 * Stelle, an der wir das umgehen — die Aufrufer bleiben typisiert.
 */
interface LooseDB {
  getAllFromIndex(store: string, index: string, query: IDBValidKey): Promise<AnyLocalRow[]>
  get(store: string, key: string): Promise<AnyLocalRow | undefined>
  put(store: string, value: AnyLocalRow): Promise<unknown>
}

async function loose(): Promise<LooseDB> {
  return (await getDB()) as unknown as LooseDB
}

export async function putRows(table: SyncTable, rows: AnyLocalRow[]): Promise<void> {
  if (rows.length === 0) return
  const db = await loose()
  for (const row of rows) await db.put(table, row)
}

/** Alle Termine, so wie sie gerade gespeichert sind — gelöschte eingeschlossen. */
export async function readEvents(): Promise<LocalEvent[]> {
  const db = await getDB()
  return db.getAll('events')
}

export async function getDirty(table: SyncTable): Promise<AnyLocalRow[]> {
  const db = await loose()
  return db.getAllFromIndex(table, 'by_dirty', 1)
}

/**
 * Markiert gepushte Zeilen als sauber — aber nur, wenn sie zwischenzeitlich
 * nicht erneut bearbeitet wurden. Sonst ginge eine Änderung verloren, die
 * während des Pushs entstanden ist.
 */
export async function clearDirty(
  table: SyncTable,
  pushed: { id: string; updated_at: string }[],
): Promise<void> {
  if (pushed.length === 0) return
  const db = await loose()
  for (const { id, updated_at } of pushed) {
    const row = await db.get(table, id)
    if (row && row.dirty === 1 && row.updated_at === updated_at) {
      await db.put(table, { ...row, dirty: 0 })
    }
  }
}

export async function wipeData(): Promise<void> {
  const db = await getDB()
  const tx = db.transaction(['subjects', 'sessions', 'settings', 'tasks', 'events'], 'readwrite')
  await Promise.all([
    tx.objectStore('subjects').clear(),
    tx.objectStore('sessions').clear(),
    tx.objectStore('settings').clear(),
    tx.objectStore('tasks').clear(),
    tx.objectStore('events').clear(),
    tx.done,
  ])
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  const db = await getDB()
  const row = await db.get('meta', key)
  return row?.value as T | undefined
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  const db = await getDB()
  await db.put('meta', { key, value })
}
