// Uhrzeiten werden in der Zeitzone des Geräts gelesen. Für die Tests wird sie
// festgenagelt, sonst hinge das Ergebnis am Rechner, auf dem sie laufen.
process.env.TZ = 'Europe/Berlin'

import { describe, expect, it } from 'vitest'
import { guessKind, mapGoogleEvent, planImport, stableEventId, type GoogleEvent } from './google'
import type { LocalEvent } from '../data/types'

const NOW = '2026-12-14T10:00:00.000Z'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

function mapped(event: GoogleEvent, calendar = 'privat@gmail.com'): LocalEvent {
  const row = mapGoogleEvent(event, calendar, NOW)
  if (!row) throw new Error('nicht übersetzt')
  return row
}

describe('stableEventId', () => {
  it('gibt für denselben Termin immer dieselbe ID', () => {
    expect(stableEventId('kalender', 'abc123')).toBe(stableEventId('kalender', 'abc123'))
  })

  it('hat die Form einer UUID, damit Postgres sie annimmt', () => {
    expect(stableEventId('kalender', 'abc123')).toMatch(UUID)
    expect(stableEventId('a', '')).toMatch(UUID)
  })

  it('trennt Termine und Kalender', () => {
    expect(stableEventId('a', 'x')).not.toBe(stableEventId('a', 'y'))
    expect(stableEventId('a', 'x')).not.toBe(stableEventId('b', 'x'))
  })
})

describe('guessKind', () => {
  it('erkennt Prüfungen', () => {
    expect(guessKind('Klausur Mathe')).toBe('exam')
    expect(guessKind('Deutsch Schulaufgabe')).toBe('exam')
    expect(guessKind('Prüfung Latein')).toBe('exam')
  })

  it('erkennt Abgaben', () => {
    expect(guessKind('Abgabe Referat')).toBe('deadline')
    expect(guessKind('Deadline Projekt')).toBe('deadline')
  })

  it('lässt alles andere offen', () => {
    expect(guessKind('Zahnarzt')).toBe('other')
    expect(guessKind('')).toBe('other')
  })
})

describe('mapGoogleEvent', () => {
  it('nimmt einen ganztägigen Termin an seinem ersten Tag', () => {
    const row = mapped({ id: 'g1', summary: 'Ferien', start: { date: '2026-12-21' }, end: { date: '2027-01-07' } })
    expect(row.date).toBe('2026-12-21')
    expect(row.start_time).toBeNull()
    expect(row.end_time).toBeNull()
    expect(row.source).toBe('google')
    expect(row.external_id).toBe('g1')
    expect(row.external_calendar).toBe('privat@gmail.com')
  })

  it('rechnet Uhrzeiten in die Zeitzone des Geräts', () => {
    const row = mapped({
      id: 'g2',
      summary: 'Klausur Mathe',
      start: { dateTime: '2026-12-15T07:30:00Z' },
      end: { dateTime: '2026-12-15T09:00:00Z' },
    })
    expect(row.date).toBe('2026-12-15')
    expect(row.start_time).toBe('08:30')
    expect(row.end_time).toBe('10:00')
    expect(row.kind).toBe('exam')
  })

  it('lässt die Endzeit weg, wenn der Termin über Mitternacht geht', () => {
    const row = mapped({
      id: 'g3',
      summary: 'Nachtschicht',
      start: { dateTime: '2026-12-15T22:00:00+01:00' },
      end: { dateTime: '2026-12-16T02:00:00+01:00' },
    })
    expect(row.date).toBe('2026-12-15')
    expect(row.start_time).toBe('22:00')
    expect(row.end_time).toBeNull()
  })

  it('merkt sich eine Absage als Löschung', () => {
    const row = mapped({ id: 'g4', status: 'cancelled', start: { date: '2026-12-20' } })
    expect(row.deleted_at).toBe(NOW)
  })

  it('gibt einem namenlosen Termin einen Platzhalter', () => {
    expect(mapped({ id: 'g5', start: { date: '2026-12-20' } }).title).toBe('(ohne Titel)')
  })

  it('übergeht Termine ohne Tag', () => {
    expect(mapGoogleEvent({ id: 'g6', summary: 'kaputt' }, 'k', NOW)).toBeNull()
    expect(mapGoogleEvent({ id: 'g7', start: { dateTime: 'morgen' } }, 'k', NOW)).toBeNull()
  })
})

/* ------------------------------------------------------------------ */

const CAL = 'privat@gmail.com'
const WINDOW = { from: '2026-12-01', to: '2027-06-01' }

function stored(patch: Partial<LocalEvent>): LocalEvent {
  return {
    id: stableEventId(CAL, 'g1'),
    title: 'Klausur Mathe',
    date: '2026-12-15',
    start_time: '08:30',
    end_time: '10:00',
    kind: 'other',
    subject_id: null,
    location: '',
    note: '',
    source: 'google',
    external_id: 'g1',
    external_calendar: CAL,
    created_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-01T00:00:00.000Z',
    deleted_at: null,
    dirty: 0,
    ...patch,
  }
}

const INCOMING: GoogleEvent = {
  id: 'g1',
  summary: 'Klausur Mathe',
  start: { dateTime: '2026-12-15T08:30:00+01:00' },
  end: { dateTime: '2026-12-15T10:00:00+01:00' },
}

describe('planImport', () => {
  const incoming = () => [mapped(INCOMING, CAL)]

  it('legt neue Termine an', () => {
    const plan = planImport([], incoming(), [CAL], WINDOW, NOW)
    expect(plan.added).toBe(1)
    expect(plan.rows).toHaveLength(1)
    expect(plan.rows[0]?.title).toBe('Klausur Mathe')
  })

  it('schreibt nichts, wenn sich nichts geändert hat', () => {
    const plan = planImport([stored({})], incoming(), [CAL], WINDOW, NOW)
    expect(plan).toEqual({ rows: [], added: 0, changed: 0, removed: 0 })
  })

  it('übernimmt eine verschobene Uhrzeit, behält aber Art und Fach', () => {
    const before = stored({ kind: 'exam', subject_id: 'mathe', start_time: '07:30' })
    const plan = planImport([before], incoming(), [CAL], WINDOW, NOW)
    expect(plan.changed).toBe(1)
    expect(plan.rows[0]?.start_time).toBe('08:30')
    expect(plan.rows[0]?.kind).toBe('exam')
    expect(plan.rows[0]?.subject_id).toBe('mathe')
    expect(plan.rows[0]?.created_at).toBe(before.created_at)
    expect(plan.rows[0]?.updated_at).toBe(NOW)
    expect(plan.rows[0]?.dirty).toBe(1)
  })

  it('lässt selbst eingetragene Termine in Ruhe', () => {
    const own = stored({ source: 'local', title: 'meine Klausur', start_time: '07:30' })
    const plan = planImport([own], incoming(), [CAL], WINDOW, NOW)
    expect(plan.rows).toHaveLength(0)
  })

  it('holt einen hier weggeworfenen Termin nicht zurück', () => {
    const gone = stored({ deleted_at: '2026-12-02T00:00:00.000Z' })
    const plan = planImport([gone], incoming(), [CAL], WINDOW, NOW)
    expect(plan.rows).toHaveLength(0)
  })

  it('legt einen schon abgesagten Termin gar nicht erst an', () => {
    const cancelled = [mapped({ ...INCOMING, status: 'cancelled' }, CAL)]
    const plan = planImport([], cancelled, [CAL], WINDOW, NOW)
    expect(plan.rows).toHaveLength(0)
    expect(plan.added).toBe(0)
  })

  it('löscht, was im Zeitfenster fehlt', () => {
    const plan = planImport([stored({})], [], [CAL], WINDOW, NOW)
    expect(plan.removed).toBe(1)
    expect(plan.rows[0]?.deleted_at).toBe(NOW)
  })

  it('rührt nichts außerhalb des Zeitfensters an', () => {
    const old = stored({ id: stableEventId(CAL, 'alt'), external_id: 'alt', date: '2025-05-05' })
    const plan = planImport([old], [], [CAL], WINDOW, NOW)
    expect(plan.rows).toHaveLength(0)
  })

  it('rührt Termine anderer Kalender nicht an', () => {
    const other = stored({ id: stableEventId('schule', 'x'), external_calendar: 'schule' })
    const plan = planImport([other], [], [CAL], WINDOW, NOW)
    expect(plan.rows).toHaveLength(0)
  })
})
