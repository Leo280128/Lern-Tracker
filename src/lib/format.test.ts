import { describe, expect, it } from 'vitest'
import { formatClock, formatDelta, formatMinutes, formatStopwatch, parseDuration } from './format'

describe('formatMinutes', () => {
  it('schreibt Stunden und Minuten aus', () => {
    expect(formatMinutes(0)).toBe('0 min')
    expect(formatMinutes(45)).toBe('45 min')
    expect(formatMinutes(60)).toBe('1 h')
    expect(formatMinutes(105)).toBe('1 h 45 min')
    expect(formatMinutes(1440)).toBe('24 h')
  })

  it('erlaubt einen eigenen Nullwert', () => {
    expect(formatMinutes(0, '–')).toBe('–')
  })
})

describe('formatClock und formatStopwatch', () => {
  it('formatiert kompakt', () => {
    expect(formatClock(105)).toBe('1:45')
    expect(formatClock(5)).toBe('0:05')
    expect(formatStopwatch(3725)).toBe('01:02:05')
    expect(formatStopwatch(-10)).toBe('00:00:00')
  })
})

describe('formatDelta', () => {
  it('zeigt die Richtung der Veränderung', () => {
    expect(formatDelta(0)).toBe('±0')
    expect(formatDelta(35)).toBe('+35 min')
    expect(formatDelta(-70)).toBe('−1 h 10 min')
  })
})

describe('parseDuration', () => {
  it('nimmt reine Minuten', () => {
    expect(parseDuration('90')).toBe(90)
    expect(parseDuration('90 min')).toBe(90)
    expect(parseDuration('45m')).toBe(45)
  })

  it('nimmt Uhrzeit-Schreibweise', () => {
    expect(parseDuration('1:30')).toBe(90)
    expect(parseDuration('0:05')).toBe(5)
    expect(parseDuration('2:00')).toBe(120)
  })

  it('nimmt Stundenangaben mit Komma und Punkt', () => {
    expect(parseDuration('1,5h')).toBe(90)
    expect(parseDuration('1.5 h')).toBe(90)
    expect(parseDuration('2h15')).toBe(135)
    expect(parseDuration('2h15min')).toBe(135)
  })

  it('weist Unsinn ab', () => {
    expect(parseDuration('')).toBeNull()
    expect(parseDuration('abc')).toBeNull()
    expect(parseDuration('1:75')).toBeNull()
  })
})
