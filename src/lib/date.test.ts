import { describe, expect, it } from 'vitest'
import {
  addDays,
  addMonths,
  clockAt,
  dateHaystack,
  clockSpan,
  clockValue,
  diffDays,
  endOfMonth,
  endOfWeek,
  formatRelativeDay,
  isValidKey,
  isoWeek,
  rangeKeys,
  stampFrom,
  stampPlus,
  splitAtMidnight,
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

describe('Uhrzeiten', () => {
  it('liest die Ortszeit aus einem Zeitstempel', () => {
    const stamp = stampFrom('2026-12-10', '14:05')
    expect(stamp).not.toBeNull()
    expect(clockAt(stamp)).toBe('14:05')
    expect(clockValue(stamp)).toBe('14:05')
  })

  it('schweigt, wo nichts festgehalten wurde', () => {
    expect(clockAt(null)).toBeNull()
    expect(clockAt('kein Datum')).toBeNull()
    expect(clockValue(undefined)).toBe('')
    expect(stampFrom('2026-12-10', '25 Uhr')).toBeNull()
  })

  it('rechnet das Ende aus Beginn und Dauer', () => {
    const start = stampFrom('2026-12-10', '14:05') as string
    expect(clockSpan(start, stampPlus(start, 90))).toBe('14:05 – 15:35')
  })

  it('zeigt den Beginn allein, wenn das Ende fehlt', () => {
    const start = stampFrom('2026-12-10', '09:00') as string
    expect(clockSpan(start, null)).toBe('09:00')
    expect(clockSpan(null, null)).toBeNull()
  })
})

describe('dateHaystack', () => {
  const hay = dateHaystack('2026-12-10').toLowerCase()

  it('findet das Datum in den Schreibweisen, die jemand tippen würde', () => {
    for (const needle of [
      '10.12.',
      '10.12.2026',
      '10.12.26',
      '2026-12-10',
      'dezember',
      '10. dez',
      'donnerstag',
    ]) {
      expect(hay, needle).toContain(needle)
    }
  })

  it('verwechselt Tag und Monat nicht', () => {
    expect(dateHaystack('2026-01-02').toLowerCase()).toContain('2.1.2026')
    expect(dateHaystack('2026-01-02').toLowerCase()).toContain('02.01.2026')
    expect(dateHaystack('2026-01-02').toLowerCase()).not.toContain('1.2.2026')
  })
})

describe('splitAtMidnight', () => {
  it('lässt eine Session am selben Tag ganz', () => {
    const start = stampFrom('2026-12-10', '14:05') as string
    const parts = splitAtMidnight(start, 90)
    expect(parts).toHaveLength(1)
    expect(parts[0]).toMatchObject({ date: '2026-12-10', minutes: 90 })
  })

  it('teilt über Mitternacht auf zwei Tage', () => {
    const start = stampFrom('2026-12-10', '23:40') as string
    const parts = splitAtMidnight(start, 40)
    expect(parts.map((p) => [p.date, p.minutes])).toEqual([
      ['2026-12-10', 20],
      ['2026-12-11', 20],
    ])
    expect(clockSpan(parts[0]!.started_at, parts[0]!.ended_at)).toBe('23:40 – 00:00')
    expect(clockSpan(parts[1]!.started_at, parts[1]!.ended_at)).toBe('00:00 – 00:20')
  })

  it('endet genau um Mitternacht ohne leeres Stück', () => {
    const start = stampFrom('2026-12-10', '23:30') as string
    expect(splitAtMidnight(start, 30)).toHaveLength(1)
  })

  it('verteilt eine sehr lange Session auf drei Tage', () => {
    const start = stampFrom('2026-12-10', '23:00') as string
    const parts = splitAtMidnight(start, 60 + 24 * 60 + 30)
    expect(parts.map((p) => [p.date, p.minutes])).toEqual([
      ['2026-12-10', 60],
      ['2026-12-11', 24 * 60],
      ['2026-12-12', 30],
    ])
  })

  it('gibt bei Dauer 0 oder ungültigem Beginn nichts zurück', () => {
    expect(splitAtMidnight('kein Datum', 20)).toEqual([])
    expect(splitAtMidnight(stampFrom('2026-12-10', '10:00') as string, 0)).toEqual([])
  })
})
