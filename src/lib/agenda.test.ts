import { describe, expect, it } from 'vitest'
import { cleanTime, dayHint, eventsByDay, monthGrid, sameMonth, timeLabel, upcoming } from './agenda'
import type { CalEvent, ISODate } from '../data/types'

function event(id: string, date: ISODate, start: string | null = null): CalEvent {
  return {
    id,
    title: id,
    date,
    start_time: start,
    end_time: null,
    kind: 'other',
    subject_id: null,
    location: '',
    note: '',
    source: 'local',
    external_id: null,
    external_calendar: null,
    created_at: '2026-12-01T10:00:00.000Z',
    updated_at: '2026-12-01T10:00:00.000Z',
    deleted_at: null,
  }
}

describe('Monatsraster', () => {
  it('beginnt am Montag und ist immer sechs Wochen lang', () => {
    const grid = monthGrid('2026-12-13')
    expect(grid).toHaveLength(42)
    // Der 1. Dezember 2026 ist ein Dienstag, die Zeile beginnt am 30.11.
    expect(grid[0]).toBe('2026-11-30')
    expect(grid[41]).toBe('2027-01-10')
  })

  it('erkennt Tage aus den Nachbarmonaten', () => {
    expect(sameMonth('2026-12-01', '2026-12-31')).toBe(true)
    expect(sameMonth('2026-11-30', '2026-12-01')).toBe(false)
  })
})

describe('Termine eines Tages', () => {
  it('stellt Ganztägiges nach oben und sortiert den Rest nach Uhrzeit', () => {
    const list = [
      event('mittag', '2026-12-13', '12:00'),
      event('ganztag', '2026-12-13'),
      event('früh', '2026-12-13', '08:30'),
    ]
    expect(eventsByDay(list).get('2026-12-13')?.map((e) => e.id)).toEqual([
      'ganztag',
      'früh',
      'mittag',
    ])
  })

  it('zeigt nur die nächsten Termine ab heute', () => {
    const list = [event('alt', '2026-12-01'), event('heute', '2026-12-13'), event('bald', '2026-12-20')]
    expect(upcoming(list, '2026-12-13', 5).map((e) => e.id)).toEqual(['heute', 'bald'])
  })
})

describe('Beschriftungen', () => {
  it('schreibt die Zeitspanne aus', () => {
    expect(timeLabel({ start_time: null, end_time: null })).toBe('Ganztägig')
    expect(timeLabel({ start_time: '14:00', end_time: null })).toBe('ab 14:00')
    expect(timeLabel({ start_time: '14:00', end_time: '15:30' })).toBe('14:00 – 15:30')
  })

  it('sagt heute, morgen und gestern', () => {
    expect(dayHint('2026-12-13', '2026-12-13')).toBe('Heute')
    expect(dayHint('2026-12-14', '2026-12-13')).toBe('Morgen')
    expect(dayHint('2026-12-12', '2026-12-13')).toBe('Gestern')
  })

  it('prüft Uhrzeiten aus dem Eingabefeld', () => {
    expect(cleanTime('9:05')).toBe('09:05')
    expect(cleanTime(' 14:00 ')).toBe('14:00')
    expect(cleanTime('24:00')).toBeNull()
    expect(cleanTime('')).toBeNull()
    expect(cleanTime('halb drei')).toBeNull()
  })
})
