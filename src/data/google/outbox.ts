import { enqueue as add, type OutboxEntry, type OutboxOp } from '../../lib/google'

/**
 * Das Postfach: Termine, die noch nach Google müssen.
 *
 * Warum überhaupt eins — die App ist offline-first. Ein Termin wird zuerst
 * hier gespeichert, immer und sofort; der Weg nach Google kann scheitern,
 * weil das Token abgelaufen ist, die Bahn durch einen Tunnel fährt oder das
 * iPad gerade kein Netz hat. Ohne Postfach wäre er dann für Google verloren.
 *
 * Es liegt im `localStorage` und gehört dem Gerät: Was dieses Gerät angefasst
 * hat, schiebt auch dieses Gerät hinüber.
 */
const STORAGE_KEY = 'lern-tracker:google-outbox'

export function readOutbox(): OutboxEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as OutboxEntry[]
    if (!Array.isArray(parsed)) return []
    return parsed.filter((entry) => typeof entry?.id === 'string' && typeof entry?.op === 'string')
  } catch {
    return []
  }
}

function write(entries: OutboxEntry[]): void {
  try {
    if (entries.length === 0) localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(entries))
  } catch {
    // Ohne Speicher bleibt der Termin lokal. Besser als gar kein Termin.
  }
}

/** Trägt einen Auftrag ein und faltet ihn mit einem wartenden zusammen. */
export function remember(id: string, op: OutboxOp): void {
  write(add(readOutbox(), id, op))
}

/** Streicht einen erledigten Auftrag. */
export function forget(id: string): void {
  write(readOutbox().filter((entry) => entry.id !== id))
}

export function clearOutbox(): void {
  write([])
}
