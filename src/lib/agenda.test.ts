import { describe, expect, it } from 'vitest'
import {
  cleanTime,
  dayHint,
  eventsByDay,
  layoutDay,
  minutesOfDay,
  monthGrid,
  monthsOfYear,
  sameMonth,
  timeLabel,
  upcoming,
  weekDays,
} from './agenda'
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

/** Ein Termin mit Beginn und Ende, für das Raster. */
function span(id: string, start: string, end: string | null): CalEvent {
  return { ...event(id, '2026-12-14', start), end_time: end }
}

describe('minutesOfDay', () => {
  it('rechnet die Uhrzeit in Minuten ab Mitternacht', () => {
    expect(minutesOfDay('00:00')).toBe(0)
    expect(minutesOfDay('07:50')).toBe(470)
    expect(minutesOfDay('23:59')).toBe(1439)
  })

  it('gibt null für ganztägig und für Unsinn', () => {
    expect(minutesOfDay(null)).toBeNull()
    expect(minutesOfDay('')).toBeNull()
    expect(minutesOfDay('24:00')).toBeNull()
    expect(minutesOfDay('12:60')).toBeNull()
    expect(minutesOfDay('mittags')).toBeNull()
  })
})

describe('layoutDay', () => {
  it('trennt Ganztägiges von allem mit Uhrzeit', () => {
    const plan = layoutDay([event('ferien', '2026-12-14'), span('schule', '07:50', '13:50')])
    expect(plan.allDay.map((e) => e.id)).toEqual(['ferien'])
    expect(plan.slots.map((s) => s.event.id)).toEqual(['schule'])
  })

  it('gibt einem Termin ohne Ende eine Stunde', () => {
    const plan = layoutDay([span('test', '08:00', null)])
    expect(plan.slots[0]?.from).toBe(480)
    expect(plan.slots[0]?.to).toBe(540)
  })

  it('lässt einen Termin über Mitternacht am Tagesende aufhören', () => {
    // 23:30 bis 00:30 — das Ende liegt vor dem Anfang.
    const plan = layoutDay([span('nacht', '23:30', '00:30')])
    expect(plan.slots[0]?.to).toBe(24 * 60)
  })

  it('stellt zwei überschneidende Termine nebeneinander', () => {
    const plan = layoutDay([span('a', '08:00', '10:00'), span('b', '09:00', '11:00')])
    expect(plan.slots.map((s) => [s.event.id, s.column, s.columns])).toEqual([
      ['a', 0, 2],
      ['b', 1, 2],
    ])
  })

  it('lässt Termine hintereinander dieselbe Spalte nehmen', () => {
    const plan = layoutDay([span('a', '08:00', '09:00'), span('b', '09:00', '10:00')])
    expect(plan.slots.every((s) => s.column === 0 && s.columns === 1)).toBe(true)
  })

  it('misst die Breite an der ganzen Kette, nicht am einzelnen Paar', () => {
    // b überschneidet a und c, a und c einander nicht. Nie stehen mehr
    // als zwei nebeneinander, also sind alle drei halb breit — auch c,
    // das für sich allein die ganze Breite bekäme. Sonst sprängen die
    // Kanten mitten in der Kette.
    const plan = layoutDay([
      span('a', '08:00', '09:00'),
      span('b', '08:30', '10:30'),
      span('c', '10:00', '11:00'),
    ])
    expect(plan.slots.map((s) => s.columns)).toEqual([2, 2, 2])
    expect(plan.slots.map((s) => [s.event.id, s.column])).toEqual([
      ['a', 0],
      ['b', 1],
      ['c', 0],
    ])
  })

  it('beginnt nach einer Lücke eine neue Gruppe', () => {
    const plan = layoutDay([
      span('a', '08:00', '09:00'),
      span('b', '08:30', '09:30'),
      span('c', '14:00', '15:00'),
    ])
    expect(plan.slots.map((s) => s.columns)).toEqual([2, 2, 1])
  })

  it('sortiert nach Beginn, dann nach Ende', () => {
    const plan = layoutDay([span('spaet', '10:00', '11:00'), span('frueh', '08:00', '12:00')])
    expect(plan.slots.map((s) => s.event.id)).toEqual(['frueh', 'spaet'])
  })
})

describe('weekDays', () => {
  it('gibt sieben Tage ab Montag', () => {
    // Der 16. Dezember 2026 ist ein Mittwoch.
    const days = weekDays('2026-12-16')
    expect(days).toHaveLength(7)
    expect(days[0]).toBe('2026-12-14')
    expect(days[6]).toBe('2026-12-20')
  })
})

describe('monthsOfYear', () => {
  it('gibt die zwölf Monatsersten', () => {
    const months = monthsOfYear(2026)
    expect(months).toHaveLength(12)
    expect(months[0]).toBe('2026-01-01')
    expect(months[11]).toBe('2026-12-01')
  })
})
