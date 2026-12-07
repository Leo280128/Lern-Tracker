export interface Versioned {
  id: string
  updated_at: string
}

export type Local<T> = T & { dirty: 0 | 1 }

/**
 * Entscheidet, welche vom Server geholten Zeilen lokal geschrieben werden.
 *
 * Regel ist Last-Write-Wins über `updated_at`. Eine lokal noch nicht gepushte
 * Zeile (`dirty`) wird nur überschrieben, wenn der Server echt neuer ist —
 * so kann eine Änderung, die während des Syncs entsteht, nicht verschwinden.
 */
export function mergeRemote<T extends Versioned>(
  local: Local<T>[],
  remote: T[],
): Local<T>[] {
  const byId = new Map(local.map((row) => [row.id, row]))
  const writes: Local<T>[] = []

  for (const row of remote) {
    const current = byId.get(row.id)
    if (!current) {
      writes.push({ ...row, dirty: 0 })
      continue
    }
    if (row.updated_at > current.updated_at) {
      writes.push({ ...row, dirty: 0 })
    }
    // Gleich alt oder lokal neuer: lokale Zeile behalten. Ist sie dirty,
    // holt der nächste Push sie nach.
  }

  return writes
}

/** Höchster Zeitstempel einer Serverantwort — Ausgangspunkt für den nächsten Pull. */
export function latestStamp(rows: Versioned[], fallback: string): string {
  let max = fallback
  for (const row of rows) {
    if (row.updated_at > max) max = row.updated_at
  }
  return max
}

const TIMESTAMP_FIELDS = ['created_at', 'updated_at', 'deleted_at'] as const

/**
 * Postgres liefert Zeitstempel als `2026-12-07T10:00:00+00:00`, der Client
 * schreibt `2026-12-07T10:00:00.000Z`. Beide meinen denselben Moment, aber als
 * Zeichenketten verglichen wäre die Serverfassung immer „älter“ — und damit
 * würde kein einziges Update vom Server je übernommen. Deshalb wird alles beim
 * Einlesen auf dieselbe Schreibweise gebracht.
 */
export function normalizeTimestamps<T extends Record<string, unknown>>(row: T): T {
  const out = { ...row }
  for (const field of TIMESTAMP_FIELDS) {
    const value = out[field]
    if (typeof value !== 'string') continue
    const parsed = new Date(value)
    if (!Number.isNaN(parsed.getTime())) {
      ;(out as Record<string, unknown>)[field] = parsed.toISOString()
    }
  }
  return out
}
