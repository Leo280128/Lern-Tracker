import { describe, expect, it } from 'vitest'
import {
  POP_TOTAL_MS,
  RING_R,
  SPRAY_SCALE,
  TEAR_ORIGIN,
  TORN_MS,
  droplets,
  dropletPose,
  tearRadius,
} from './ringPop'

describe('Riss', () => {
  it('beginnt auf dem Ring und wächst erst mit der Zeit', () => {
    expect(Math.hypot(...TEAR_ORIGIN)).toBeCloseTo(RING_R)
    expect(tearRadius(-0.1)).toBe(0)
    expect(tearRadius(0.1)).toBeGreaterThan(tearRadius(0.05))
  })

  it('hat nach TORN_MS den ganzen Ring erfasst, auch gegenüber', () => {
    // Äußerster Rand (1) plus Spielraum für die unruhige Kante des Risses.
    expect(tearRadius(TORN_MS / 1000)).toBeGreaterThan(RING_R + 1 + 0.1)
  })
})

describe('droplets', () => {
  it('sitzen auf dem Ring, nicht in seiner Mitte', () => {
    for (const drop of droplets()) {
      expect(Math.abs(Math.hypot(drop.x, drop.y) - RING_R)).toBeLessThanOrEqual(0.14)
    }
  })

  it('kommen erst mit dem Riss frei und sind am Ende alle weg', () => {
    for (const drop of droplets()) {
      const away = Math.hypot(drop.x - TEAR_ORIGIN[0], drop.y - TEAR_ORIGIN[1])
      expect(tearRadius(drop.born)).toBeCloseTo(away)
      expect((drop.born + drop.life) * 1000).toBeLessThan(POP_TOTAL_MS)
    }
  })

  it('bleiben auf ihrer Leinwand', () => {
    for (const drop of droplets()) {
      const last = dropletPose(drop, drop.born + drop.life * 0.99)!
      expect(Math.max(Math.abs(last.x), Math.abs(last.y))).toBeLessThan(SPRAY_SCALE)
    }
  })

  it('gibt es nur, solange sie leben, und sie verblassen', () => {
    const drop = droplets()[0]!
    expect(dropletPose(drop, drop.born - 0.01)).toBeNull()
    expect(dropletPose(drop, drop.born + drop.life + 0.01)).toBeNull()
    const early = dropletPose(drop, drop.born + 0.02)!
    const late = dropletPose(drop, drop.born + drop.life * 0.9)!
    expect(late.alpha).toBeLessThan(early.alpha)
  })
})
