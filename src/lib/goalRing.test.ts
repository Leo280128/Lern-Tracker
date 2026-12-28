import { describe, expect, it } from 'vitest'
import { goalLight, hourMarks } from './goalRing'

describe('goalLight', () => {
  it('ist ohne Zeit und ohne Ziel dunkel', () => {
    expect(goalLight(0, 180).filled).toBe(0)
    expect(goalLight(50, 0)).toEqual({ filled: 0, head: 0, over: false, live: 0 })
  })

  it('füllt sich bis zum Ziel', () => {
    expect(goalLight(45, 180)).toEqual({ filled: 0.25, head: 0.25, over: false, live: 0 })
    expect(goalLight(180, 180)).toEqual({ filled: 1, head: 1, over: false, live: 0 })
  })

  it('läuft über das Ziel hinaus in die nächste Runde', () => {
    const light = goalLight(225, 180)
    expect(light.filled).toBe(1)
    expect(light.over).toBe(true)
    expect(light.head).toBeCloseTo(0.25)
  })

  it('kennt den Anteil der laufenden Stoppuhr, höchstens das Gefüllte', () => {
    expect(goalLight(90, 180, 45).live).toBe(0.25)
    expect(goalLight(30, 180, 60).live).toBeCloseTo(1 / 6)
    expect(goalLight(500, 180, 400).live).toBe(1)
  })
})

describe('hourMarks', () => {
  it('setzt eine Marke je volle Stunde vor dem Ziel', () => {
    expect(hourMarks(180)).toEqual([1 / 3, 2 / 3])
    expect(hourMarks(90)).toEqual([2 / 3])
    expect(hourMarks(45)).toEqual([])
    expect(hourMarks(0)).toEqual([])
  })
})
