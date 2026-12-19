import { describe, expect, it, vi } from 'vitest'
import { ORB_BASE, ORB_HUE, glslVec3, orbPalette, shiftHue } from './orbColors'
import { FLASH_SECONDS, flashLevels, flashScreen, onScreenFlash } from './screenFlash'

describe('flashLevels', () => {
  it('beginnt unsichtbar in der Ecke', () => {
    const start = flashLevels(0)
    expect(start.front).toBe(0)
    expect(start.fill).toBe(0)
    expect(start.edge).toBeCloseTo(0, 6)
  })

  it('erreicht in kurzer Zeit den ganzen Bildschirm', () => {
    expect(flashLevels(0.6).front).toBeGreaterThan(1)
  })

  it('wächst nie rückwärts: der Schein läuft nur nach außen', () => {
    let last = -1
    for (let t = 0; t <= FLASH_SECONDS; t += 0.05) {
      const { front } = flashLevels(t)
      expect(front).toBeGreaterThanOrEqual(last)
      last = front
    }
  })

  it('füllt zuerst die Fläche und lässt dann nur den Rand leuchten', () => {
    const early = flashLevels(0.35)
    const late = flashLevels(1.3)
    expect(early.fill).toBeGreaterThan(0.5)
    expect(late.fill).toBe(0)
    expect(late.edge).toBeGreaterThan(0.1)
  })

  it('ist nach der Dauer ganz verschwunden', () => {
    const end = flashLevels(FLASH_SECONDS)
    expect(end.fill).toBe(0)
    expect(end.edge).toBeCloseTo(0, 6)
  })

  it('steigt und fällt je Kurve nur einmal, ohne Flackern', () => {
    for (const key of ['fill', 'edge'] as const) {
      let peaks = 0
      let previous = 0
      let rising = true
      for (let t = 0; t <= FLASH_SECONDS; t += 0.02) {
        const value = flashLevels(t)[key]
        if (rising && value < previous - 1e-9) {
          peaks++
          rising = false
        } else if (!rising && value > previous + 1e-9) {
          peaks += 10
        }
        previous = value
      }
      expect(peaks).toBe(1)
    }
  })

  it('bleibt in 0 bis 1', () => {
    for (let t = -1; t <= 4; t += 0.1) {
      const { fill, edge } = flashLevels(t)
      expect(fill).toBeGreaterThanOrEqual(0)
      expect(fill).toBeLessThanOrEqual(1)
      expect(edge).toBeGreaterThanOrEqual(0)
      expect(edge).toBeLessThanOrEqual(1)
    }
  })
})

describe('flashScreen', () => {
  it('meldet den Blitz an alle, die zuhören', () => {
    // Die Tests laufen in Node; ein EventTarget genügt als Fenster.
    vi.stubGlobal('window', new EventTarget())
    const listener = vi.fn()
    const stop = onScreenFlash(listener)
    flashScreen()
    flashScreen()
    expect(listener).toHaveBeenCalledTimes(2)
    stop()
    flashScreen()
    expect(listener).toHaveBeenCalledTimes(2)
    vi.unstubAllGlobals()
  })
})

describe('orbPalette', () => {
  it('lässt die Farben bei 0 Grad so, wie sie sind', () => {
    const [r, g, b] = shiftHue(ORB_BASE.violet, 0)
    expect(r).toBeCloseTo(ORB_BASE.violet[0], 2)
    expect(g).toBeCloseTo(ORB_BASE.violet[1], 2)
    expect(b).toBeCloseTo(ORB_BASE.violet[2], 2)
  })

  it('dreht das Violett des Rings um -42 Grad ins Magenta', () => {
    expect(ORB_HUE).toBe(-42)
    const { violet } = orbPalette()
    expect(violet[0]).toBeGreaterThan(violet[1])
    expect(violet[0]).toBeGreaterThan(0.7)
    expect(violet[2]).toBeGreaterThan(0.5)
  })

  it('bleibt in 0 bis 1 und schreibt GLSL', () => {
    for (const color of Object.values(orbPalette())) {
      for (const channel of color) {
        expect(channel).toBeGreaterThanOrEqual(0)
        expect(channel).toBeLessThanOrEqual(1)
      }
    }
    expect(glslVec3([0.5, 0.25, 1])).toBe('vec3(0.500000, 0.250000, 1.000000)')
  })
})
