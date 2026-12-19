/*
 * Regentropfen auf einer Fensterscheibe, als kleine Simulation.
 *
 * Echte Tropfen sind kein Muster, sondern Körper, die einander beeinflussen:
 *
 *  - Sie haften. Unterhalb einer kritischen Größe hält die Rauigkeit der
 *    Scheibe (die Hysterese des Kontaktwinkels) einen Tropfen fest, egal wie
 *    schräg das Glas steht.
 *  - Mit dem Regen wachsen sie, und wenn zwei sich berühren, fließen sie
 *    zusammen: Die Flächen addieren sich. Der größere reißt dabei oft los.
 *  - Ab der kritischen Größe rutscht ein Tropfen in Rucken: Er löst sich,
 *    wird schneller, bleibt wieder hängen. Je größer, desto schneller und
 *    desto seltener bleibt er hängen.
 *  - Unterwegs frisst er jeden kleineren Tropfen, über den er läuft, und
 *    lässt hinten kleine, längliche Reste zurück, wo die Kontaktlinie
 *    abreißt. Dabei wird er selbst kleiner, bis er wieder unter die
 *    kritische Größe fällt und stehen bleibt.
 *  - Auf dem freigewischten Streifen setzt sich neuer Regen ab.
 *
 * Alles hier rechnet in Bildpunkten der Tropfenfläche (y wächst nach unten)
 * und in Sekunden. Mit einem festen Zufallsgenerator ist es wiederholbar,
 * also testbar.
 */

export interface Drop {
  x: number
  y: number
  /** Radius in Bildpunkten. */
  r: number
  /** Tempo nach unten in Bildpunkten pro Sekunde; 0 heißt: haftet. */
  v: number
  /** Seitlicher Drift, wenn er sich löst — der Weg knickt an Haftstellen. */
  vx: number
  /** Ab dieser Größe kann er sich lösen. Jede Stelle der Scheibe haftet anders. */
  rc: number
  /** Strecke seit dem letzten Rest, den er zurückgelassen hat. */
  shed: number
  /** Restlebensdauer; Tropfen ab einer gewissen Größe trocknen nicht mehr aus. */
  ttl: number
  /** Streckung nach unten: in Fahrt länglich, als Rest ein kurzer Strich. */
  sy: number
  age: number
  dead: boolean
}

/** Kritischer Radius: untere Grenze und Streuung. */
const RC_MIN = 4.4
const RC_SPAN = 2.2
/** Größer als das wird ein Tropfen nicht dargestellt. */
export const MAX_RADIUS = 13
/** Mehr Tropfen sind es nie; vor allem Mikrotröpfchen kosten Zeit. */
const MAX_DROPS = 2200
/** Ein Tropfen dieser Größe trocknet nicht mehr von selbst aus. */
const PERMANENT_FROM = 1.8
/** Zuwachs durch neuen Regen, in Bildpunkten² je Sekunde bei vollem Regen. */
const GROWTH = 0.55
/** Seitenmaß, auf das die Raten bezogen sind. */
const REF_AREA = 600 * 420

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function makeDrop(x: number, y: number, r: number, rand: () => number): Drop {
  return {
    x,
    y,
    r,
    v: 0,
    vx: 0,
    rc: RC_MIN + RC_SPAN * rand(),
    shed: 0,
    ttl: r >= PERMANENT_FROM ? Infinity : 10 + 22 * rand(),
    sy: 1,
    age: 0,
    dead: false,
  }
}

/**
 * Der größere Tropfen nimmt den kleineren auf. Die Fläche bleibt erhalten:
 * r² addiert sich. Ein Tropfen, der haftet, rückt zum Schwerpunkt; ein
 * rutschender behält seinen Weg und wird dabei sogar schneller.
 */
export function absorb(big: Drop, small: Drop, rand: () => number): void {
  const a = big.r * big.r
  const b = small.r * small.r
  const total = a + b
  if (big.v === 0) {
    big.x = (big.x * a + small.x * b) / total
    big.y = (big.y * a + small.y * b) / total
  }
  big.r = Math.sqrt(total)
  if (big.r >= PERMANENT_FROM) big.ttl = Infinity
  if (big.v > 0) {
    big.v += small.r * 0.6
  } else if (big.r >= big.rc && rand() < 0.65) {
    // Das zusätzliche Gewicht löst ihn von der Haftstelle.
    big.v = 10 + 6 * (big.r - big.rc) + 12 * rand()
    big.vx = (rand() - 0.5) * 12
  }
  small.dead = true
}

export class RainSim {
  drops: Drop[] = []
  private rand: () => number
  private carryMicro = 0
  private carryMedium = 0

  constructor(
    public width: number,
    public height: number,
    seed = 1,
  ) {
    this.rand = mulberry32(seed)
  }

  /** Passt die Fläche an und nimmt die Tropfen mit. */
  resize(width: number, height: number): void {
    if (width === this.width && height === this.height) return
    const sx = width / this.width
    const sy = height / this.height
    for (const drop of this.drops) {
      drop.x *= sx
      drop.y *= sy
    }
    this.width = width
    this.height = height
  }

  /** Lässt die Scheibe vorab nass werden, damit sie nicht leer anfängt. */
  warm(rain: number, seconds: number): void {
    for (let t = 0; t < seconds; t += 0.1) this.step(0.1, rain)
  }

  step(dtRaw: number, rainRaw: number): void {
    const dt = Math.min(Math.max(dtRaw, 0), 0.1)
    const rain = Math.min(Math.max(rainRaw, 0), 1)
    if (dt === 0) return
    const rand = this.rand
    const area = (this.width * this.height) / REF_AREA

    this.spawn(dt, rain, area)

    const fresh: Drop[] = []
    for (const drop of this.drops) {
      drop.age += dt

      if (Number.isFinite(drop.ttl)) {
        drop.ttl -= dt
        if (drop.ttl <= 0) {
          drop.dead = true
          continue
        }
        // Zum Schluss schrumpft er, statt plötzlich zu verschwinden.
        if (drop.ttl < 2.5) drop.r *= 1 - dt * 0.35
        if (drop.r < 0.3) {
          drop.dead = true
          continue
        }
      } else if (drop.v === 0 && rain > 0) {
        // Neuer Regen setzt sich auf haftenden Tropfen ab.
        drop.r = Math.sqrt(drop.r * drop.r + GROWTH * rain * dt)
      }

      if (drop.v > 0) {
        this.slide(drop, dt, fresh)
      } else if (drop.r >= drop.rc) {
        // Er haftet, aber schwer genug: Irgendwann reißt er los.
        const rate = Math.min(3, 0.18 + 0.4 * (drop.r - drop.rc))
        if (rand() < rate * dt) {
          drop.v = 12 + 8 * (drop.r - drop.rc) + 14 * rand()
          drop.vx = (rand() - 0.5) * 14
        }
      }

      drop.sy = drop.v > 0 ? 1 + Math.min(0.45, drop.v / 80) : drop.sy > 1.02 && drop.r < PERMANENT_FROM ? drop.sy : 1

      if (
        drop.y - drop.r > this.height + 4 ||
        drop.x < -12 ||
        drop.x > this.width + 12
      ) {
        drop.dead = true
      }
    }
    for (const drop of fresh) this.drops.push(drop)

    this.merge()
    this.drops = this.drops.filter((drop) => !drop.dead)
  }

  /** Neue Tropfen aus dem Regen: viel Winziges, wenig Mittelgroßes. */
  private spawn(dt: number, rain: number, area: number): void {
    if (rain <= 0) return
    const rand = this.rand
    this.carryMicro += 30 * rain * area * dt
    this.carryMedium += 1.7 * rain * area * dt
    while (this.carryMicro >= 1) {
      this.carryMicro -= 1
      if (this.drops.length >= MAX_DROPS) continue
      const r = 0.85 + 0.75 * Math.pow(rand(), 1.4)
      this.drops.push(makeDrop(rand() * this.width, rand() * this.height, r, rand))
    }
    while (this.carryMedium >= 1) {
      this.carryMedium -= 1
      const r = 1.9 + 1.5 * rand()
      this.drops.push(makeDrop(rand() * this.width, rand() * this.height, r, rand))
    }
  }

  /** Ein rutschender Tropfen: Tempo, Haften, Weg und die Reste hinter ihm. */
  private slide(drop: Drop, dt: number, fresh: Drop[]): void {
    const rand = this.rand

    // Je größer, desto schneller; das Tempo stellt sich mit Verzögerung ein.
    const target = 7 * drop.r
    drop.v += (target - drop.v) * (1 - Math.exp(-dt / 0.7))
    drop.vx *= Math.exp(-dt * 1.4)

    // Kleine Tropfen bleiben bald wieder hängen, große fast nie.
    const pin = 2.6 * Math.exp(-(drop.r - drop.rc) / 1.2)
    if (drop.r < drop.rc * 0.9 || rand() < pin * dt) {
      drop.v = 0
      drop.vx = 0
      drop.shed = 0
      // Wo er hängen bleibt, reißt die Kontaktlinie ab: ein größerer Rest.
      if (rand() < 0.6 && drop.r > 2) {
        const rt = 1.5 + 0.9 * rand()
        this.leave(drop, rt, 0.8, fresh, 30 + 20 * rand())
      }
      return
    }

    drop.y += drop.v * dt
    drop.x += drop.vx * dt
    drop.shed += drop.v * dt

    const spacing = 6 + 0.9 * drop.r
    while (drop.shed >= spacing) {
      drop.shed -= spacing
      const rt = 0.8 + 0.5 * rand() + 0.03 * drop.r
      this.leave(drop, rt, 0.9, fresh, 14 + 16 * rand())
    }
  }

  /** Lässt hinten einen Rest zurück und zieht dessen Wasser vom Tropfen ab. */
  private leave(drop: Drop, rt: number, behind: number, fresh: Drop[], ttl: number): void {
    const rand = this.rand
    const rest = makeDrop(
      drop.x + (rand() - 0.5) * drop.r * 0.7,
      drop.y - drop.r * behind - rand() * 2,
      rt,
      rand,
    )
    // Ein Strich, kein Punkt: Die Kontaktlinie reißt in Fahrtrichtung ab.
    rest.sy = 1.5 + 0.9 * rand()
    rest.ttl = rt >= PERMANENT_FROM ? ttl : Math.min(rest.ttl, ttl)
    fresh.push(rest)
    drop.r = Math.sqrt(Math.max(drop.r * drop.r - rt * rt, 0.25))
  }

  /** Berührt ein Tropfen einen anderen, fließen sie zusammen. */
  private merge(): void {
    const drops = this.drops
    const size = MAX_RADIUS * 2
    const cols = Math.max(1, Math.ceil(this.width / size))
    const rows = Math.max(1, Math.ceil(this.height / size))
    const cells: number[][] = Array.from({ length: cols * rows }, () => [])
    const cell = (value: number, count: number) =>
      Math.min(count - 1, Math.max(0, Math.floor(value / size)))

    drops.forEach((drop, index) => {
      if (drop.dead) return
      cells[cell(drop.y, rows) * cols + cell(drop.x, cols)]?.push(index)
    })

    for (let i = 0; i < drops.length; i++) {
      const a = drops[i]
      if (!a || a.dead) continue
      const cx = cell(a.x, cols)
      const cy = cell(a.y, rows)
      for (let gy = Math.max(0, cy - 1); gy <= Math.min(rows - 1, cy + 1); gy++) {
        for (let gx = Math.max(0, cx - 1); gx <= Math.min(cols - 1, cx + 1); gx++) {
          for (const j of cells[gy * cols + gx] ?? []) {
            const b = drops[j]
            if (!b || j === i || a.dead || b.dead) continue
            // Nur das Paar einmal, und der Größere frisst.
            if (a.r < b.r || (a.r === b.r && i > j)) continue
            const reach = a.r * 0.85 + b.r * 0.25
            if (Math.hypot(a.x - b.x, a.y - b.y) >= reach) continue
            const sweeping = a.v > 0
            // Winziges frisst kein Winziges: Das setzt nur sein Wachstum fort.
            if (!sweeping && a.r < 2) continue
            // Was er eben selbst zurückgelassen hat, nimmt er nicht wieder mit.
            if (sweeping && b.age < 0.35 && b.v === 0 && b.r < PERMANENT_FROM) continue
            absorb(a, b, this.rand)
          }
        }
      }
    }
  }
}
