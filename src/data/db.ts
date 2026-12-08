import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type {
  LocalSession,
  LocalSettings,
  LocalSubject,
  SyncTable,
} from './types'

const DB_NAME = 'lern-tracker'
/**
 * Version 2 entfernt den Prüfungs-Speicher. Bestehende Datenbanken müssen
 * ihn beim Öffnen loswerden, sonst bleibt er als Leiche liegen.
 */
const DB_VERSION = 2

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
        if (oldVersion >= 1) {
          // Bestehende Datenbank: nur noch aufräumen, nichts neu anlegen.
          // 'exams' steht nicht mehr im Schema-Typ, liegt in alten
          // Datenbanken aber noch da — daher die beiden Umgehungen.
          const names: DOMStringList = db.objectStoreNames
          if (names.contains('exams')) {
            db.deleteObjectStore('exams' as never)
          }
          return
        }

        const subjects = db.createObjectStore('subjects', { keyPath: 'id' })
        subjects.createIndex('by_dirty', 'dirty')

        const sessions = db.createObjectStore('sessions', { keyPath: 'id' })
        sessions.createIndex('by_dirty', 'dirty')
        sessions.createIndex('by_date', 'date')
        sessions.createIndex('by_subject', 'subject_id')

        const settings = db.createObjectStore('settings', { keyPath: 'id' })
        settings.createIndex('by_dirty', 'dirty')

        db.createObjectStore('meta', { keyPath: 'key' })
      },
    })
  }
  return dbPromise
}

export async function readAll(): Promise<{
  subjects: LocalSubject[]
  sessions: LocalSession[]
  settings: LocalSettings | undefined
}> {
  const db = await getDB()
  const [subjects, sessions, settingsRows] = await Promise.all([
    db.getAll('subjects'),
    db.getAll('sessions'),
    db.getAll('settings'),
  ])
  return { subjects, sessions, settings: settingsRows[0] }
}

/** Eine Zeile aus einer der synchronisierten Tabellen. */
export type AnyLocalRow = LocalSubject | LocalSession | LocalSettings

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
  const tx = db.transaction(['subjects', 'sessions', 'settings'], 'readwrite')
  await Promise.all([
    tx.objectStore('subjects').clear(),
    tx.objectStore('sessions').clear(),
    tx.objectStore('settings').clear(),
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
