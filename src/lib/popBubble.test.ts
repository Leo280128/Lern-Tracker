import { describe, expect, it } from 'vitest'
import {
  BUBBLE_R,
  POP_AT_MS,
  POP_TOTAL_MS,
  TEAR_SPEED,
  droplets,
  dropletPose,
  filmFade,
  tearAngle,
} from './popBubble'

describe('Zeitleiste', () => {
  it('blendet die Haut in den ersten Zehntelsekunden ein', () => {
    expect(filmFade(0)).toBe(0)
    expect(filmFade(0.09)).toBeGreaterThan(0.3)
    expect(filmFade(0.3)).toBe(1)
  })

  it('lässt den Riss erst nach dem Platzen laufen', () => {
    expect(tearAngle(-0.2)).toBe(-1)
    expect(tearAngle(0)).toBe(0)
    expect(tearAngle(0.1)).toBeCloseTo(0.1 * TEAR_SPEED)
  })

  it('hat den Riss einmal um die ganze Kugel gebracht, bevor alles vorbei ist', () => {
    expect(tearAngle((POP_TOTAL_MS - POP_AT_MS) / 1000)).toBeGreaterThan(Math.PI)
  })
})

describe('droplets', () => {
  it('gibt jedes Mal dieselben Tropfen', () => {
    expect(droplets()).toEqual(droplets())
  })

  it('setzt jeden Tropfen auf die Haut der Blase', () => {
    for (const drop of droplets()) {
      expect(Math.hypot(drop.x, drop.y)).toBeLessThanOrEqual(BUBBLE_R)
    }
  })

  it('lässt keinen Tropfen vor dem Riss los und keinen über die Zeit hinaus leben', () => {
    const total = (POP_TOTAL_MS - POP_AT_MS) / 1000
    for (const drop of droplets()) {
      expect(drop.born).toBeGreaterThanOrEqual(0)
      expect(drop.born + drop.life).toBeLessThan(total)
    }
  })
})

describe('dropletPose', () => {
  const drop = droplets()[0]!

  it('gibt es erst, wenn der Riss vorbeikommt, und nur so lange es lebt', () => {
    expect(dropletPose(drop, drop.born - 0.01)).toBeNull()
    expect(dropletPose(drop, drop.born + drop.life + 0.01)).toBeNull()
    expect(dropletPose(drop, drop.born + 0.05)).not.toBeNull()
  })

  it('verblasst und sinkt dabei', () => {
    const early = dropletPose(drop, drop.born + 0.05)!
    const late = dropletPose(drop, drop.born + drop.life * 0.9)!
    expect(late.alpha).toBeLessThan(early.alpha)
    expect(late.size).toBeLessThan(early.size)
  })
})
