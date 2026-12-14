import { describe, expect, it } from 'vitest'
import { buildCurve, slopes } from './curve'

const BOX = { x0: 0, x1: 100, top: 0, bottom: 100 }

describe('slopes', () => {
  it('kippt am Wendepunkt auf null, damit die Kurve nicht überschwingt', () => {
    // Hoch, dann runter: Im Scheitel muss die Steigung null sein.
    expect(slopes([10, 0, 10], 1)[1]).toBe(0)
  })

  it('übernimmt an den Enden die Steigung des Nachbarstücks', () => {
    const m = slopes([0, 10, 20], 1)
    expect(m[0]).toBe(10)
    expect(m[2]).toBe(10)
  })
})

describe('buildCurve', () => {
  it('legt die Punkte auf ihre Höhe', () => {
    const curve = buildCurve([0, 50, 100], BOX)
    expect(curve.at(0)).toBeCloseTo(100)
    expect(curve.at(50)).toBeCloseTo(50)
    expect(curve.at(100)).toBeCloseTo(0)
  })

  it('misst von null, nicht vom kleinsten Wert', () => {
    // 60 ist die Hälfte von 120 und steht darum auf halber Höhe —
    // nicht am Boden, nur weil es der kleinste Tag ist.
    const curve = buildCurve([60, 120], BOX)
    expect(curve.at(0)).toBeCloseTo(50)
  })

  it('schwingt zwischen zwei gleichen Tagen nicht durch', () => {
    const curve = buildCurve([0, 0, 100], BOX)
    for (let x = 0; x <= 50; x++) expect(curve.at(x)).toBeLessThanOrEqual(100.001)
  })

  it('bleibt in der Fläche, auch wenn ein Tag herausragt', () => {
    const curve = buildCurve([10, 10, 100, 10, 10], BOX)
    for (let x = 0; x <= 100; x += 0.5) {
      expect(curve.at(x)).toBeGreaterThanOrEqual(-0.001)
      expect(curve.at(x)).toBeLessThanOrEqual(100.001)
    }
  })

  it('merkt sich den höchsten Punkt', () => {
    const curve = buildCurve([1, 9, 3], BOX)
    expect(curve.peakIndex).toBe(1)
    expect(curve.peakX).toBeCloseTo(50)
  })

  it('verträgt leere und einzelne Reihen', () => {
    expect(buildCurve([], BOX).path).toBe('')
    expect(buildCurve([5], BOX).path).toContain('M 0')
  })

  it('legt an einem Tag ohne Lernzeit alles auf den Boden', () => {
    const curve = buildCurve([0, 0, 0], BOX)
    expect(curve.at(50)).toBeCloseTo(100)
  })
})
