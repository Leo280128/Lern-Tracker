import { describe, expect, it } from 'vitest'
import { MAX_LOBES, MAX_RADIUS, RainSim, absorb, bodyRadius, makeDrop, mulberry32, terminalSpeed, type Drop } from './raindrops'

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

  it('lässt einen rutschenden Tropfen ohne Stoß auf seinem Weg, nur schwerer', () => {
    const big = drop(0, 0, 5, { v: 20 })
    absorb(big, drop(10, 10, 2), mulberry32(1))
    expect(big.x).toBe(0)
    expect(big.y).toBe(0)
    expect(big.v).toBe(20)
    expect(terminalSpeed(big.r, 2)).toBeGreaterThan(terminalSpeed(5, 2))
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

describe('Umriss', () => {
  it('lässt beim Zusammenfließen nichts springen', () => {
    const big = drop(0, 0, 4)
    const small = drop(6, 0, 3)
    absorb(big, small, mulberry32(1))
    // Körper und Buckel stehen auf der Scheibe noch, wo die beiden waren.
    expect(big.x + big.body.x).toBeCloseTo(0, 6)
    expect(big.x + big.lobes[0]!.x).toBeCloseTo(6, 6)
  })

  it('bleibt haftend unrund und wird in Fahrt glatt', () => {
    const sim = new RainSim(400, 4000, 2)
    const stuck = drop(100, 100, 2.6)
    absorb(stuck, drop(103, 100, 2), mulberry32(1))
    const runner = drop(300, 100, 7, { v: 50 })
    absorb(runner, drop(306, 100, 4), mulberry32(1))
    sim.drops.push(stuck, runner)
    run(sim, 1.5)
    expect(stuck.lobes).toHaveLength(1)
    expect(runner.lobes).toHaveLength(0)
  })

  it('zeigt nie mehr Buckel als vorgesehen', () => {
    const big = drop(0, 0, 4)
    for (let i = 0; i < 6; i++) absorb(big, drop(4, i, 2), mulberry32(i))
    expect(big.lobes.length).toBeLessThanOrEqual(MAX_LOBES)
  })

  it('zieht das Wasser der Buckel vom Körper ab', () => {
    const big = drop(0, 0, 4)
    expect(bodyRadius(big)).toBeCloseTo(4, 6)
    absorb(big, drop(6, 0, 3), mulberry32(1))
    expect(bodyRadius(big)).toBeLessThan(big.r)
  })
})

describe('Schwere', () => {
  it('kriecht erst und wird dann immer schneller', () => {
    const sim = new RainSim(400, 6000, 4)
    const runner = drop(200, 20, 7, { v: 3 })
    sim.drops.push(runner)
    const speeds: number[] = []
    // Etwas Regen auf seinem Weg, wie auf jeder nassen Scheibe.
    for (let y = 40; y < 900; y += 24) sim.drops.push(drop(200, y, 1.6))
    for (let i = 0; i < 6; i++) {
      run(sim, 0.25)
      speeds.push(runner.v)
    }
    expect(speeds[0]).toBeLessThan(55)
    for (let i = 1; i < speeds.length; i++) expect(speeds[i]).toBeGreaterThan(speeds[i - 1]!)
  })

  it('wird auch auf leerem Glas schneller und bleibt dann nicht plötzlich stehen', () => {
    const sim = new RainSim(400, 6000, 4)
    const runner = drop(200, 20, 7, { v: 3 })
    sim.drops.push(runner)
    const speeds: number[] = []
    for (let i = 0; i < 12; i++) {
      run(sim, 0.25)
      speeds.push(runner.v)
    }
    const top = speeds.indexOf(Math.max(...speeds))
    expect(top).toBeGreaterThanOrEqual(2)
    for (let i = 1; i <= top; i++) expect(speeds[i]).toBeGreaterThan(speeds[i - 1]!)
    // Er verliert Wasser und wird langsamer, aber allmählich.
    for (let i = top + 1; i < speeds.length; i++) {
      expect(speeds[i]).toBeGreaterThan(speeds[i - 1]! * 0.75)
    }
  })

  it('gewinnt aus einem alten Wasserfaden nicht mehr Wasser, als er gekostet hat', () => {
    const runner = drop(50, 50, 6, { v: 80 })
    const piece = drop(50, 60, 2, { film: true })
    absorb(runner, piece, mulberry32(1))
    expect(runner.r).toBeLessThan(Math.sqrt(36 + 4))
    expect(runner.r).toBeGreaterThan(6)
  })

  it('stockt unterwegs nicht: kein Bild ohne Bewegung, kein Sprung im Tempo', () => {
    const sim = new RainSim(400, 3000, 4)
    const runner = drop(200, 20, 7, { v: 3 })
    sim.drops.push(runner)
    for (let i = 0; i < 180; i++) {
      const { y, v } = runner
      sim.step(1 / 60, 0)
      expect(runner.y).toBeGreaterThan(y)
      expect(Math.abs(runner.v - v)).toBeLessThan(6)
    }
  })

  it('zieht schwere Tropfen schneller als leichte', () => {
    const sim = new RainSim(400, 6000, 4)
    const light = drop(100, 20, 4.5, { v: 3 })
    const heavy = drop(300, 20, 9, { v: 3 })
    sim.drops.push(light, heavy)
    run(sim, 1.5)
    expect(heavy.v).toBeGreaterThan(light.v)
    expect(heavy.y).toBeGreaterThan(light.y)
  })
})

describe('Wasser aufnehmen', () => {
  /** Tempo nach einer Sekunde Fahrt, mit oder ohne Beute auf dem Weg. */
  const speedAfter = (prey: number) => {
    const sim = new RainSim(400, 6000, 4)
    const runner = drop(200, 20, 6, { v: 3 })
    sim.drops.push(runner)
    for (let i = 0; i < prey; i++) sim.drops.push(drop(200, 40 + i * 14, 3))
    run(sim, 1.5)
    return { v: runner.v, r: runner.r }
  }

  it('macht ihn schneller, je mehr er verschluckt', () => {
    const none = speedAfter(0)
    const some = speedAfter(2)
    const many = speedAfter(5)
    expect(some.r).toBeGreaterThan(none.r)
    expect(many.r).toBeGreaterThan(some.r)
    expect(some.v).toBeGreaterThan(none.v * 1.1)
    expect(many.v).toBeGreaterThan(some.v * 1.1)
  })

  it('lässt das Endtempo etwa mit dem Quadrat der Größe wachsen', () => {
    expect(terminalSpeed(8, 0) / terminalSpeed(4, 0)).toBeCloseTo(4, 6)
    expect(terminalSpeed(3, 4)).toBeLessThan(0)
  })
})

describe('Größe', () => {
  it('bleibt auch nach langem Regen im Rahmen', () => {
    const sim = new RainSim(400, 440, 1)
    let biggest = 0
    for (let i = 0; i < 1800; i++) {
      sim.step(0.05, 1)
      for (const d of sim.drops) biggest = Math.max(biggest, d.r)
    }
    expect(biggest).toBeLessThanOrEqual(MAX_RADIUS)
    // Und die Scheibe läuft weder leer noch voll.
    expect(sim.drops.length).toBeGreaterThan(150)
    expect(sim.drops.length).toBeLessThan(2200)
  })
})

describe('Berührung', () => {
  it('lässt keine Tropfen übereinander liegen', () => {
    const sim = new RainSim(300, 300, 6)
    for (let i = 0; i < 600; i++) sim.step(1 / 30, 0.75)
    const still = sim.drops.filter((d) => d.v === 0)
    let overlaps = 0
    still.forEach((a, i) => {
      for (const b of still.slice(i + 1)) {
        if (Math.hypot(a.x - b.x, a.y - b.y) < (a.r + b.r) * 0.8) overlaps++
      }
    })
    expect(overlaps).toBeLessThanOrEqual(2)
  })
})
