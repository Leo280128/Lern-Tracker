import { describe, expect, it } from 'vitest'
import { mulberry32 } from './raindrops'
import {
  FAR,
  FOCUS,
  NEAR,
  SNOW_FLOATS,
  SPREAD,
  SnowSim,
  blurAt,
  fallSpeed,
  flakeSize,
  wrap,
} from './snowfall'

/** Alle Flocken als Felder: x, y, z, Größe, vx, vy, Zufall, wie weit da. */
function flakes(sim: SnowSim, snow = 1): number[][] {
  const out = new Float32Array(sim.count * SNOW_FLOATS)
  const n = sim.pack(out, snow)
  return Array.from({ length: n }, (_, i) =>
    Array.from(out.subarray(i * SNOW_FLOATS, (i + 1) * SNOW_FLOATS)),
  )
}

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length

describe('Flocken', () => {
  it('sind wenige Millimeter groß, große sind selten', () => {
    const random = mulberry32(3)
    const sizes = Array.from({ length: 5000 }, () => flakeSize(random))
    expect(Math.min(...sizes)).toBeGreaterThan(0.002)
    expect(Math.max(...sizes)).toBeLessThan(0.02)
    expect(sizes.filter((s) => s > 0.012).length / sizes.length).toBeLessThan(0.1)
  })

  it('sinken mit etwa einem Meter in der Sekunde, große etwas schneller', () => {
    expect(fallSpeed(0.003, 1)).toBeGreaterThan(0.6)
    expect(fallSpeed(0.012, 1)).toBeLessThan(1.4)
    expect(fallSpeed(0.012, 1)).toBeGreaterThan(fallSpeed(0.003, 1))
  })

  it('sind am Schärfepunkt scharf und ganz nah am unschärfsten', () => {
    expect(blurAt(FOCUS)).toBe(0)
    expect(blurAt(NEAR)).toBeGreaterThan(3 * blurAt(FAR))
  })
})

describe('wrap', () => {
  it('lässt drinnen, was drinnen ist, und holt den Rest auf der anderen Seite herein', () => {
    expect(wrap(0.5, 1)).toBe(0.5)
    expect(wrap(-1.25, 1)).toBeCloseTo(0.75, 9)
    expect(wrap(1.25, 1)).toBeCloseTo(-0.75, 9)
    expect(Math.abs(wrap(37.3, 1))).toBeLessThanOrEqual(1)
  })
})

describe('SnowSim', () => {
  it('verteilt die Flocken gleichmäßig im Raum: viele ferne, wenige nahe', () => {
    const all = flakes(new SnowSim(1.6, 1))
    const near = all.filter((f) => f[2]! < 2).length
    expect(near).toBeGreaterThan(5)
    expect(near / all.length).toBeLessThan(0.02)
  })

  it('zeichnet von fern nach nah', () => {
    const depths = flakes(new SnowSim(1.2, 2)).map((f) => f[2]!)
    expect(depths.every((z, i) => i === 0 || z <= depths[i - 1]!)).toBe(true)
  })

  it('bleibt nach Minuten gleichmäßig gefüllt und im Kegel', () => {
    const sim = new SnowSim(1.6, 4)
    for (let i = 0; i < 1800; i++) sim.step(1 / 15)
    const all = flakes(sim)
    const upper = all.filter((f) => f[1]! > 0).length / all.length
    const left = all.filter((f) => f[0]! < 0).length / all.length
    expect(upper).toBeGreaterThan(0.44)
    expect(upper).toBeLessThan(0.56)
    expect(left).toBeGreaterThan(0.44)
    expect(left).toBeLessThan(0.56)
    for (const [x, y, z] of all) {
      expect(Math.abs(x!)).toBeLessThan(SPREAD * z! * 0.9 + 0.2)
      expect(Math.abs(y!)).toBeLessThan(SPREAD * z! * 0.6 + 0.2)
    }
  })

  it('fällt nach unten, Nachbarn ziehen gemeinsamer als entfernte', () => {
    const sim = new SnowSim(1.6, 5)
    for (let i = 0; i < 60; i++) sim.step(1 / 30)
    const all = flakes(sim)
    expect(mean(all.map((f) => f[5]!))).toBeLessThan(-0.5)
    const some = all.filter((_, i) => i % 6 === 0)
    const close: number[] = []
    const apart: number[] = []
    for (let i = 0; i < some.length; i++) {
      for (let j = i + 1; j < some.length; j++) {
        const [a, b] = [some[i]!, some[j]!]
        const d = Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!)
        if (d < 0.35) close.push(Math.abs(a[4]! - b[4]!))
        else if (d > 3) apart.push(Math.abs(a[4]! - b[4]!))
      }
    }
    expect(close.length).toBeGreaterThan(20)
    expect(mean(close)).toBeLessThan(0.75 * mean(apart))
  })

  it('zeigt bei schwächerem Schnee weniger Flocken und ohne Schnee keine', () => {
    const sim = new SnowSim(1.6, 6)
    const full = flakes(sim, 1).length
    const light = flakes(sim, 0.3).length
    expect(light / full).toBeGreaterThan(0.25)
    expect(light / full).toBeLessThan(0.36)
    expect(flakes(sim, 0)).toHaveLength(0)
  })

  it('macht bei einer neuen Fenstergröße weiter, ohne Lücken am Rand', () => {
    const sim = new SnowSim(0.7, 7)
    sim.resize(2)
    const all = flakes(sim)
    expect(all.length).toBe(sim.count)
    const edge = all.filter((f) => Math.abs(f[0]!) > SPREAD * f[2]! * 0.8).length
    expect(edge / all.length).toBeGreaterThan(0.12)
  })
})
