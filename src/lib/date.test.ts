import { describe, expect, it } from 'vitest'
import {
  addDays,
  addMonths,
  diffDays,
  endOfMonth,
  endOfWeek,
  formatRelativeDay,
  isValidKey,
  isoWeek,
  rangeKeys,
  startOfMonth,
  startOfWeek,
  weekdayIndex,
  weekdayShort,
} from './date'

describe('Tagesschlüssel', () => {
  it('erkennt gültige und ungültige Schlüssel', () => {
    expect(isValidKey('2026-12-07')).toBe(true)
    expect(isValidKey('2026-02-30')).toBe(false)
    expect(isValidKey('07.12.2026')).toBe(false)
  })

  it('addiert Tage über Monats- und Jahresgrenzen', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31')
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01')
  })

  it('überlebt die Zeitumstellung', () => {
    // Sommerzeit beginnt in Deutschland am 29.03.2026, endet am 25.10.2026.
    expect(addDays('2026-03-28', 1)).toBe('2026-03-29')
    expect(addDays('2026-03-29', 1)).toBe('2026-03-30')
    expect(addDays('2026-10-24', 2)).toBe('2026-10-26')
    expect(diffDays('2026-03-01', '2026-04-01')).toBe(31)
    expect(diffDays('2026-10-01', '2026-11-01')).toBe(31)
  })

  it('rechnet Monate mit Klemmung auf das Monatsende', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28')
    expect(addMonths('2026-03-15', -1)).toBe('2026-02-15')
    expect(addMonths('2026-12-07', 1)).toBe('2027-01-07')
  })
})

describe('Wochen und Monate', () => {
  it('beginnt die Woche am Montag', () => {
    // 2026-12-07 ist ein Montag.
    expect(weekdayIndex('2026-12-07')).toBe(0)
    expect(weekdayShort('2026-12-07')).toBe('Mo')
    expect(startOfWeek('2026-12-07')).toBe('2026-12-07')
    expect(startOfWeek('2026-12-13')).toBe('2026-12-07')
    expect(endOfWeek('2026-12-07')).toBe('2026-12-13')
  })

  it('findet Monatsgrenzen inklusive Schaltjahr', () => {
    expect(startOfMonth('2026-12-07')).toBe('2026-12-01')
    expect(endOfMonth('2026-12-07')).toBe('2026-12-31')
    expect(endOfMonth('2026-02-10')).toBe('2026-02-28')
    expect(endOfMonth('2028-02-10')).toBe('2028-02-29')
  })

  it('zählt ISO-Kalenderwochen wie der Standard', () => {
    expect(isoWeek('2025-12-28')).toEqual({ year: 2025, week: 52 })
    expect(isoWeek('2025-12-29')).toEqual({ year: 2026, week: 1 })
    expect(isoWeek('2026-01-01')).toEqual({ year: 2026, week: 1 })
    expect(isoWeek('2026-01-05')).toEqual({ year: 2026, week: 2 })
    expect(isoWeek('2026-12-07')).toEqual({ year: 2026, week: 50 })
    expect(isoWeek('2026-12-31')).toEqual({ year: 2026, week: 53 })
    expect(isoWeek('2027-01-03')).toEqual({ year: 2026, week: 53 })
    expect(isoWeek('2024-12-30')).toEqual({ year: 2025, week: 1 })
  })
})

describe('rangeKeys', () => {
  it('liefert alle Tage einschließlich der Grenzen', () => {
    expect(rangeKeys('2026-12-07', '2026-12-09')).toEqual(['2026-12-07', '2026-12-08', '2026-12-09'])
    expect(rangeKeys('2026-12-07', '2026-12-07')).toEqual(['2026-12-07'])
    expect(rangeKeys('2026-12-09', '2026-12-07')).toEqual([])
    expect(rangeKeys('2026-01-01', '2026-12-31')).toHaveLength(365)
    expect(rangeKeys('2028-01-01', '2028-12-31')).toHaveLength(366)
  })
})

describe('formatRelativeDay', () => {
  it('benennt die Tage um heute herum', () => {
    expect(formatRelativeDay('2026-12-07', '2026-12-07')).toBe('Heute')
    expect(formatRelativeDay('2026-12-06', '2026-12-07')).toBe('Gestern')
    expect(formatRelativeDay('2026-12-08', '2026-12-07')).toBe('Morgen')
    expect(formatRelativeDay('2026-12-01', '2026-12-07')).toBe('1. Dez')
  })
})
