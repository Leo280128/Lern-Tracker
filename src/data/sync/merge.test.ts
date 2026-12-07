import { describe, expect, it } from 'vitest'
import { latestStamp, mergeRemote, normalizeTimestamps, type Local } from './merge'

interface Row {
  id: string
  updated_at: string
  minutes: number
}

const local_ = (id: string, updated_at: string, minutes: number, dirty: 0 | 1 = 0): Local<Row> => ({
  id,
  updated_at,
  minutes,
  dirty,
})

const remote = (id: string, updated_at: string, minutes: number): Row => ({ id, updated_at, minutes })

describe('mergeRemote', () => {
  it('übernimmt Zeilen, die es lokal noch nicht gibt', () => {
    const writes = mergeRemote<Row>([], [remote('a', '2026-12-07T10:00:00.000Z', 30)])
    expect(writes).toEqual([{ id: 'a', updated_at: '2026-12-07T10:00:00.000Z', minutes: 30, dirty: 0 }])
  })

  it('überschreibt, wenn der Server neuer ist', () => {
    const writes = mergeRemote<Row>(
      [local_('a', '2026-12-07T10:00:00.000Z', 30)],
      [remote('a', '2026-12-07T11:00:00.000Z', 45)],
    )
    expect(writes).toHaveLength(1)
    expect(writes[0]?.minutes).toBe(45)
    expect(writes[0]?.dirty).toBe(0)
  })

  it('behält die lokale Zeile, wenn sie neuer ist', () => {
    const writes = mergeRemote<Row>(
      [local_('a', '2026-12-07T12:00:00.000Z', 60, 1)],
      [remote('a', '2026-12-07T11:00:00.000Z', 45)],
    )
    expect(writes).toEqual([])
  })

  it('behält die lokale Zeile bei gleichem Zeitstempel', () => {
    const writes = mergeRemote<Row>(
      [local_('a', '2026-12-07T11:00:00.000Z', 60, 1)],
      [remote('a', '2026-12-07T11:00:00.000Z', 45)],
    )
    expect(writes).toEqual([])
  })

  it('verliert eine Änderung nicht, die während des Syncs entsteht', () => {
    // Gepusht wurde 10:00; währenddessen lokal auf 10:05 geändert.
    // Der Server antwortet mit dem alten Stand — der darf nicht gewinnen.
    const writes = mergeRemote<Row>(
      [local_('a', '2026-12-07T10:05:00.000Z', 90, 1)],
      [remote('a', '2026-12-07T10:00:00.000Z', 30)],
    )
    expect(writes).toEqual([])
  })

  it('verarbeitet mehrere Zeilen gemischt', () => {
    const writes = mergeRemote<Row>(
      [local_('a', '2026-12-07T10:00:00.000Z', 30), local_('b', '2026-12-07T12:00:00.000Z', 60, 1)],
      [
        remote('a', '2026-12-07T11:00:00.000Z', 45),
        remote('b', '2026-12-07T11:00:00.000Z', 15),
        remote('c', '2026-12-07T09:00:00.000Z', 20),
      ],
    )
    expect(writes.map((w) => w.id).sort()).toEqual(['a', 'c'])
  })

  it('behandelt Löschungen wie gewöhnliche Updates', () => {
    interface Deletable extends Row {
      deleted_at: string | null
    }
    const writes = mergeRemote<Deletable>(
      [{ id: 'a', updated_at: '2026-12-07T10:00:00.000Z', minutes: 30, deleted_at: null, dirty: 0 }],
      [{ id: 'a', updated_at: '2026-12-07T11:00:00.000Z', minutes: 30, deleted_at: '2026-12-07T11:00:00.000Z' }],
    )
    expect(writes[0]?.deleted_at).toBe('2026-12-07T11:00:00.000Z')
  })
})

describe('latestStamp', () => {
  it('findet den jüngsten Zeitstempel', () => {
    expect(
      latestStamp(
        [remote('a', '2026-12-07T10:00:00.000Z', 1), remote('b', '2026-12-07T12:00:00.000Z', 1)],
        '1970-01-01T00:00:00.000Z',
      ),
    ).toBe('2026-12-07T12:00:00.000Z')
  })

  it('behält den Ausgangswert, wenn nichts neuer ist', () => {
    expect(latestStamp([], '2026-12-07T10:00:00.000Z')).toBe('2026-12-07T10:00:00.000Z')
  })
})

describe('normalizeTimestamps', () => {
  it('bringt die Postgres-Schreibweise auf die des Clients', () => {
    const row = normalizeTimestamps({
      id: 'a',
      updated_at: '2026-12-07T10:00:00+00:00',
      created_at: '2026-12-07T09:00:00+00:00',
      deleted_at: null,
    })
    expect(row.updated_at).toBe('2026-12-07T10:00:00.000Z')
    expect(row.created_at).toBe('2026-12-07T09:00:00.000Z')
    expect(row.deleted_at).toBeNull()
  })

  it('rettet den Vergleich bei einem Zeitzonen-Versatz', () => {
    // 11:30 mit Versatz +01:00 ist 10:30 UTC und damit ÄLTER als die lokale
    // Zeile. Ohne Normalisierung sagt der Zeichenkettenvergleich das Gegenteil
    // und der Server würde eine neuere lokale Änderung überschreiben.
    const raw = '2026-12-07T11:30:00+01:00'
    const local = '2026-12-07T10:45:00.000Z'
    expect(raw > local).toBe(true)

    const normalized = normalizeTimestamps({ id: 'a', updated_at: raw }).updated_at as string
    expect(normalized).toBe('2026-12-07T10:30:00.000Z')
    expect(normalized > local).toBe(false)

    expect(mergeRemote<Row>([local_('a', local, 90, 1)], [{ id: 'a', updated_at: normalized, minutes: 30 }])).toEqual([])
  })

  it('lässt unbekannte Felder und kaputte Werte unangetastet', () => {
    const row = normalizeTimestamps({ id: 'a', updated_at: 'keine Zeit', minutes: 30 })
    expect(row.updated_at).toBe('keine Zeit')
    expect(row.minutes).toBe(30)
  })
})
