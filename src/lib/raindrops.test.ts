import { describe, expect, it } from 'vitest'
import { RainSim, absorb, makeDrop, mulberry32, type Drop } from './raindrops'

/** Ein Tropfen an einer bestimmten Stelle, mit festem kritischem Radius. */
function drop(x: number, y: number, r: number, extra: Partial<Drop> = {}): Drop {
  return { ...makeDrop(x, y, r, mulberry32(7)), rc: 4, ...extra }
}

function run(sim: RainSim, seconds: number, rain = 0): void {
  for (let t = 0; t < seconds; t += 0.05) sim.step(0.05, rain)
}

describe('absorb', () => {
  it('lässt die Fläche erhalten: r² addiert sich', () => {
    const big = drop(10, 10, 4)
    const small = drop(11, 10, 3)
    absorb(big, small, mulberry32(1))
    expect(big.r).toBeCloseTo(5, 6)
    expect(small.dead).toBe(true)
  })

  it('rückt einen haftenden Tropfen zum Schwerpunkt', () => {
    const big = drop(0, 0, 4)
    const small = drop(10, 0, 3)
    absorb(big, small, mulberry32(1))
    // Gewichtet mit r²: (0·16 + 10·9) / 25
    expect(big.x).toBeCloseTo(3.6, 6)
  })

  it('lässt einen rutschenden Tropfen auf seinem Weg und macht ihn schneller', () => {
    const big = drop(0, 0, 5, { v: 20 })
    absorb(big, drop(10, 10, 2), mulberry32(1))
    expect(big.x).toBe(0)
    expect(big.y).toBe(0)
    expect(big.v).toBeGreaterThan(20)
  })

  it('löst einen haftenden Tropfen, der durch das Wasser schwer genug wird', () => {
    const big = drop(0, 0, 3.8, { rc: 4 })
    let released = 0
    for (let seed = 1; seed <= 40; seed++) {
      const copy = { ...big }
      absorb(copy, drop(0, 0, 1.5), mulberry32(seed))
      if (copy.v > 0) released++
    }
    expect(released).toBeGreaterThan(0)
    expect(released).toBeLessThan(40)
  })
})

describe('Haften', () => {
  it('hält einen Tropfen unter der kritischen Größe fest', () => {
    const sim = new RainSim(200, 200, 3)
    const small = drop(100, 50, 3)
    sim.drops.push(small)
    run(sim, 60)
    expect(small.y).toBe(50)
    expect(small.v).toBe(0)
  })

  it('lässt einen schweren Tropfen irgendwann losreißen', () => {
    const sim = new RainSim(200, 600, 3)
    const heavy = drop(100, 50, 6)
    sim.drops.push(heavy)
    run(sim, 30)
    expect(heavy.y).toBeGreaterThan(50)
  })

  it('wächst nur mit Regen', () => {
    const dry = new RainSim(200, 200, 3)
    const wet = new RainSim(200, 200, 3)
    const a = drop(100, 100, 2)
    const b = drop(100, 100, 2)
    dry.drops.push(a)
    wet.drops.push(b)
    run(dry, 10, 0)
    run(wet, 10, 1)
    expect(a.r).toBe(2)
    expect(b.r).toBeGreaterThan(2)
  })
})

describe('Rutschen', () => {
  it('frisst kleinere Tropfen, über die er läuft', () => {
    const sim = new RainSim(200, 600, 5)
    const runner = drop(100, 20, 8, { v: 40 })
    const prey = drop(100, 120, 2)
    sim.drops.push(runner, prey)
    run(sim, 6)
    expect(prey.dead || !sim.drops.includes(prey)).toBe(true)
  })

  it('verschont Tropfen neben seinem Weg', () => {
    const sim = new RainSim(200, 600, 5)
    const runner = drop(100, 20, 6, { v: 40 })
    const aside = drop(140, 120, 2)
    sim.drops.push(runner, aside)
    run(sim, 6)
    expect(sim.drops.includes(aside)).toBe(true)
  })

  it('lässt Reste zurück und wird dabei kleiner', () => {
    const sim = new RainSim(200, 900, 9)
    const runner = drop(100, 20, 7, { v: 50 })
    sim.drops.push(runner)
    run(sim, 3)
    expect(sim.drops.length).toBeGreaterThan(1)
    expect(runner.r).toBeLessThan(7)
    // Die Reste liegen hinter ihm, also oberhalb.
    const rests = sim.drops.filter((d) => d !== runner)
    expect(rests.every((d) => d.y <= runner.y + 1)).toBe(true)
  })

  it('bleibt hängen, wenn er unter die kritische Größe geschrumpft ist', () => {
    const sim = new RainSim(200, 5000, 11)
    const runner = drop(100, 20, 4.4, { v: 40 })
    sim.drops.push(runner)
    run(sim, 20)
    expect(runner.v).toBe(0)
  })

  it('verlässt die Scheibe unten und wird entfernt', () => {
    const sim = new RainSim(200, 100, 5)
    const runner = drop(100, 90, 9, { v: 60 })
    sim.drops.push(runner)
    run(sim, 5)
    expect(sim.drops.includes(runner)).toBe(false)
  })
})

describe('Regen', () => {
  it('lässt es ohne Regen nicht tropfen', () => {
    const sim = new RainSim(300, 300, 1)
    run(sim, 5, 0)
    expect(sim.drops.length).toBe(0)
  })

  it('füllt die Scheibe mit vielen kleinen und einigen größeren Tropfen', () => {
    const sim = new RainSim(600, 420, 1)
    sim.warm(1, 20)
    const micro = sim.drops.filter((d) => d.r < 1.8).length
    const larger = sim.drops.filter((d) => d.r >= 1.8).length
    expect(micro).toBeGreaterThan(50)
    expect(larger).toBeGreaterThan(3)
    expect(sim.drops.length).toBeLessThanOrEqual(2200)
  })

  it('ist mit gleichem Anfangswert wiederholbar', () => {
    const a = new RainSim(300, 300, 42)
    const b = new RainSim(300, 300, 42)
    a.warm(0.8, 8)
    b.warm(0.8, 8)
    expect(a.drops.map((d) => [d.x, d.y, d.r])).toEqual(b.drops.map((d) => [d.x, d.y, d.r]))
  })

  it('nimmt die Tropfen bei geänderter Größe mit', () => {
    const sim = new RainSim(100, 100, 1)
    const d = drop(50, 50, 2)
    sim.drops.push(d)
    sim.resize(200, 400)
    expect(d.x).toBe(100)
    expect(d.y).toBe(200)
  })
})
