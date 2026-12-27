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
 *  - Ab der kritischen Größe reißt er los und fällt an der Scheibe hinab:
 *    erst kriechend, dann immer schneller. Die Schwere zieht, Haftung und
 *    Zähigkeit bremsen. Wer unterwegs andere verschluckt, wird schwerer und
 *    damit schneller; wer Wasser verliert, läuft weich aus.
 *  - Unterwegs frisst er jeden kleineren Tropfen, über den er läuft, und
 *    lässt hinten kleine, längliche Reste zurück, wo die Kontaktlinie
 *    abreißt. Dabei wird er selbst kleiner, bis er wieder unter die
 *    kritische Größe fällt und stehen bleibt.
 *  - Auf dem freigewischten Streifen setzt sich neuer Regen ab.
 *  - Wo zwei zusammenfließen, bleibt die alte Form eine Weile stehen: Erst
 *    bildet sich ein Hals, dann zieht sich der Umriss zusammen. Haftet der
 *    Tropfen, bleibt er unrund; rutscht er, wird er glatt.
 *
 * Alles hier rechnet in Bildpunkten der Tropfenfläche (y wächst nach unten)
 * und in Sekunden. Mit einem festen Zufallsgenerator ist es wiederholbar,
 * also testbar.
 */

/** Ein aufgenommener Tropfen, dessen Umriss noch zu sehen ist. */
export interface Lobe {
  /** Lage gegen die Tropfenmitte. */
  x: number
  y: number
  /** Wohin er sich zurückzieht; die haftende Kontaktlinie gibt nicht ganz nach. */
  tx: number
  ty: number
  r: number
}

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
  /** Strecke, bis er den nächsten Rest zurücklässt. */
  shed: number
  /** So lange (Sekunden) gehört er noch zum Wasserfaden hinter einem Läufer. */
  thread: number
  /** Stück eines Fadens: flacher als ein Tropfen, also mit weniger Wasser. */
  film: boolean
  /** Restlebensdauer; Tropfen ab einer gewissen Größe trocknen nicht mehr aus. */
  ttl: number
  /** Streckung nach unten: in Fahrt länglich, als Rest ein kurzer Strich. */
  sy: number
  age: number
  dead: boolean
  /** Zufallszahl von 0 bis 1 für den Umriss: Kein Tropfen gleicht dem anderen. */
  seed: number
  /** Der eigene Körper gegen die Tropfenmitte, und was er verschluckt hat. */
  body: Lobe
  lobes: Lobe[]
}

/** Kritischer Radius: untere Grenze und Streuung. */
const RC_MIN = 4.3
const RC_SPAN = 1.7
/** Größer wird kein Tropfen; was darüber ist, fließt als Film ab. */
export const MAX_RADIUS = 8
/** Mehr Tropfen sind es nie, je Bezugsfläche und insgesamt. */
const MAX_DROPS_PER_AREA = 2200
const MAX_DROPS = 5000
/** Ein Tropfen dieser Größe trocknet nicht mehr von selbst aus. */
const PERMANENT_FROM = 1.8
/** Schwere entlang der Scheibe, in Bildpunkten je Sekunde². */
const GRAVITY = 210
/** Zähigkeit des Wassers am Glas, geteilt durch r² im Kräftegleichgewicht. */
const VISCOSITY = 42
/** Einmal in Fahrt, hält ihn erst eine deutlich kleinere Größe wieder fest. */
const SLIDE_HOLD = 0.62
/** Wie viel Wasser der Faden enthält, verglichen mit runden Tropfen. */
const THREAD = 0.3
/** Zuwachs durch neuen Regen, in Bildpunkten² je Sekunde bei vollem Regen. */
const GROWTH = 0.08
/** Seitenmaß, auf das die Raten bezogen sind. */
const REF_AREA = 600 * 420
/** So viele Buckel zeigt ein Tropfen höchstens neben seinem Körper. */
export const MAX_LOBES = 2
/** So viel vom Abstand bleibt, solange der Tropfen haftet. */
const LOBE_HOLD = 0.6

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
    thread: 0,
    film: false,
    ttl: r >= PERMANENT_FROM ? Infinity : 10 + 22 * rand(),
    sy: 1,
    age: 0,
    dead: false,
    seed: rand(),
    body: { x: 0, y: 0, tx: 0, ty: 0, r: r * 0.5 },
    lobes: [],
  }
}

/**
 * Der größere Tropfen nimmt den kleineren auf. Die Fläche bleibt erhalten:
 * r² addiert sich. Ein Tropfen, der haftet, rückt zum Schwerpunkt; ein
 * rutschender behält seinen Weg und wird danach durch sein Gewicht schneller.
 */
export function absorb(big: Drop, small: Drop, rand: () => number): void {
  const a = big.r * big.r
  // Ein Fadenstück gibt nur so viel Wasser her, wie es den Läufer gekostet hat.
  const b = small.r * small.r * (small.film && !big.film ? THREAD : 1)
  const total = a + b
  const oldX = big.x
  const oldY = big.y
  if (big.v === 0) {
    big.x = (big.x * a + small.x * b) / total
    big.y = (big.y * a + small.y * b) / total
  } else {
    // Die Oberflächenspannung zieht den Läufer zu dem Wasser hinüber, das er
    // aufnimmt: Darum laufen echte Tropfen nie schnurgerade.
    big.vx += ((small.x - big.x) * b * 5) / total
  }
  keepOutline(big, small, oldX - big.x, oldY - big.y)
  big.r = Math.min(MAX_RADIUS, Math.sqrt(total))
  if (big.r >= PERMANENT_FROM) big.ttl = Infinity
  // Ein rutschender wird nicht durch den Stoß schneller, sondern durch sein
  // Gewicht: siehe terminalSpeed.
  if (big.v === 0 && big.r >= big.rc && rand() < 0.65) {
    // Das zusätzliche Gewicht löst ihn von der Haftstelle.
    release(big, rand)
  }
  small.dead = true
}

/** Tempo, auf das sich ein Tropfen dieser Größe einpendelt; negativ: er hält an. */
export function terminalSpeed(r: number, hold: number): number {
  return (GRAVITY / VISCOSITY) * (r * r - hold * hold)
}

/**
 * Wie lang ein haftender Tropfen ist, verglichen mit seiner Breite. Winzige
 * sind rund; größere hängen fast alle länglich, manche liegen eher quer.
 */
export function stretchOf(seed: number, heavy: number): number {
  const h = (seed * 13.7) % 1
  return 1 + heavy * (0.85 * h * h + 0.28 * h - 0.12)
}

/** Er reißt los: zuerst kaum merklich, das Tempo kommt erst mit der Strecke. */
function release(drop: Drop, rand: () => number): void {
  drop.v = 3
  drop.vx = 0
  drop.shed = drop.r * (1.5 + rand())
}

/**
 * Beim Zusammenfließen springt nichts: Der Umriss beider Tropfen bleibt
 * zunächst, wo er war, und zieht sich erst danach zusammen.
 */
function keepOutline(big: Drop, small: Drop, dx: number, dy: number): void {
  for (const lobe of [big.body, ...big.lobes]) {
    lobe.x += dx
    lobe.y += dy
    lobe.tx = lobe.x * LOBE_HOLD
    lobe.ty = lobe.y * LOBE_HOLD
  }
  // Ein Krümel verändert die Form nicht.
  if (small.r < big.r * 0.25) return
  const x = small.x - big.x
  const y = small.y - big.y
  big.lobes.push({ x, y, tx: x * LOBE_HOLD, ty: y * LOBE_HOLD, r: small.r })
  if (big.lobes.length > MAX_LOBES) {
    big.lobes.sort((p, q) => q.r - p.r)
    big.lobes.length = MAX_LOBES
  }
}

/** Die Oberflächenspannung zieht den Umriss zusammen; in Fahrt ganz und schneller. */
function relax(drop: Drop, dt: number): void {
  const moving = drop.v > 0
  const pull = 1 - Math.exp(-dt / (moving ? 0.07 : 0.22))
  const ease = (lobe: Lobe) => {
    lobe.x += ((moving ? 0 : lobe.tx) - lobe.x) * pull
    lobe.y += ((moving ? 0 : lobe.ty) - lobe.y) * pull
  }
  ease(drop.body)
  drop.lobes.forEach(ease)
  drop.lobes = drop.lobes.filter((lobe) => Math.hypot(lobe.x, lobe.y) > drop.r * 0.06)
  // Neues Wasser verteilt sich, statt den Tropfen aufspringen zu lassen.
  drop.body.r += (bodyRadius(drop) - drop.body.r) * (1 - Math.exp(-dt / 0.09))
}

/**
 * Radius des eigenen Körpers ohne das Wasser, das noch in den Buckeln steckt.
 * Je weiter sie eingezogen sind, desto mehr davon gehört schon ihm.
 */
export function bodyRadius(drop: Drop): number {
  let area = drop.r * drop.r
  for (const lobe of drop.lobes) {
    area -= lobe.r * lobe.r * Math.min(1, Math.hypot(lobe.x, lobe.y) / drop.r)
  }
  return Math.sqrt(Math.max(area, drop.r * drop.r * 0.3))
}

export class RainSim {
  drops: Drop[] = []
  private rand: () => number
  private carryMicro = 0
  private carryMedium = 0
  private heads = new Int32Array(0)
  private nexts = new Int32Array(0)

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
          release(drop, rand)
        }
      }

      // In Fahrt zieht er sich lang. Haftend hängt jeder anders durch, die
      // größeren deutlich; ein zerrissener Faden zieht sich zu Perlen zusammen.
      const heavy = Math.min(1, Math.max(0, (drop.r - 1) / 2.6))
      const rest = drop.v > 0 ? 1.15 + 0.6 * Math.min(1, drop.v / 130) : stretchOf(drop.seed, heavy)
      let lag = drop.v > 0 ? 0.3 : 0.9
      if (drop.thread > 0) {
        // Der Faden reißt nicht überall zugleich.
        drop.thread -= dt
        lag = 1.5 + 5 * drop.seed
        drop.r *= 1 - 0.05 * dt
      }
      drop.sy += (rest - drop.sy) * (1 - Math.exp(-dt / lag))
      relax(drop, dt)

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
    const most = Math.min(MAX_DROPS, MAX_DROPS_PER_AREA * Math.max(1, area))
    this.carryMicro += 48 * rain * area * dt
    this.carryMedium += 20 * rain * area * dt
    while (this.carryMicro >= 1) {
      this.carryMicro -= 1
      if (this.drops.length >= most) continue
      const r = 0.45 + 1.15 * Math.pow(rand(), 2.2)
      this.drops.push(makeDrop(rand() * this.width, rand() * this.height, r, rand))
    }
    while (this.carryMedium >= 1) {
      this.carryMedium -= 1
      // Viele kleine, wenige große: So verteilt sich Regen wirklich.
      const r = 1 + 3.2 * Math.pow(rand(), 2.2)
      this.drops.push(makeDrop(rand() * this.width, rand() * this.height, r, rand))
    }
  }

  /** Ein rutschender Tropfen: Schwere, Weg und die Reste hinter ihm. */
  private slide(drop: Drop, dt: number, fresh: Drop[]): void {
    // Kräfte am Tropfen: Die Schwere wächst mit dem Volumen (r³), Haftung und
    // Reibung am Glas nur mit dem Umfang (r). Durch die Masse geteilt bleibt
    //   a = g · (1 − (r_h / r)²) − k · v / r².
    // Das Endtempo ist also g/k · (r² − r_h²): Jedes verschluckte Wasser macht
    // ihn schneller, jedes verlorene langsamer, bis er weich ausläuft.
    const r2 = drop.r * drop.r
    const hold = drop.rc * SLIDE_HOLD
    const limit = terminalSpeed(drop.r, hold)
    // Genau gelöst statt in Schritten, damit auch lange Bilder stabil bleiben.
    drop.v = limit + (drop.v - limit) * Math.exp((-VISCOSITY / r2) * dt)
    // Langsamer kriecht kein Tropfen: Dann hat ihn das Glas wieder.
    if (drop.v < 2 && limit < 2) {
      drop.v = 0
      drop.vx = 0
      return
    }

    // Der Weg schlängelt sich ein wenig, ohne Knicke.
    const sway = drop.v * 0.16 * Math.sin(drop.y * 0.021 + drop.seed * 40)
    drop.vx += (sway - drop.vx) * (1 - Math.exp(-dt / 0.35))

    drop.y += drop.v * dt
    drop.x += drop.vx * dt
    drop.shed -= drop.v * dt
    while (drop.shed <= 0) {
      drop.shed += this.leave(drop, -drop.shed, fresh)
    }
  }

  /**
   * Hinter ihm bleibt ein Wasserfaden, mal dicker, mal dünner. Er besteht aus
   * Stücken, die sich berühren; erst wenn sie sich zusammenziehen, reißt er
   * auf und wird zu Perlen. Sein Wasser fehlt dem Tropfen: Große ziehen
   * dickere Fäden und verlieren mehr, so pendelt sich ihre Größe ein. Zurück
   * kommt der Abstand bis zum nächsten Stück.
   */
  private leave(drop: Drop, behind: number, fresh: Drop[]): number {
    const rand = this.rand
    const quick = Math.min(1, drop.v / 90)
    // Der Faden schwankt langsam entlang des Weges, in Breite und Lage; manche
    // Läufer ziehen einen dicken hinter sich her, andere fast keinen.
    const far = drop.y + drop.seed * 900
    const swell = 0.5 + 0.28 * Math.sin(far * 0.11) + 0.22 * Math.sin(far * 0.043 + 2)
    const rich = 0.35 + 0.95 * ((drop.seed * 7.3) % 1)
    const r = Math.min(drop.r * (0.07 + rich * (0.05 + 0.19 * swell) + 0.03 * rand()), 2.4)
    const sy = 1.4 + (0.4 + 1.2 * rand()) * quick
    const rest = makeDrop(
      drop.x + r * (0.7 * Math.sin(far * 0.17 + 1) + 0.5 * (rand() - 0.5)),
      // Er beginnt noch unter dem Tropfen, damit keine Lücke klafft.
      drop.y - drop.r * 0.6 - r * sy - behind,
      r,
      rand,
    )
    rest.film = true
    rest.sy = sy
    rest.thread = 9
    rest.ttl = 9 + 20 * rand()
    fresh.push(rest)
    // Der Faden ist flacher als ein Tropfen gleicher Breite.
    drop.r = Math.sqrt(Math.max(drop.r * drop.r - THREAD * r * r, 0.25))
    const gap = rand() < 0.03 ? 6 + 16 * rand() : 0
    return 1.05 * r * sy + gap
  }

  /** Berührt ein Tropfen einen anderen, fließen sie zusammen. */
  private merge(): void {
    const drops = this.drops
    const size = 8
    const cols = Math.max(1, Math.ceil(this.width / size))
    const rows = Math.max(1, Math.ceil(this.height / size))
    if (this.heads.length !== cols * rows) this.heads = new Int32Array(cols * rows)
    if (this.nexts.length < drops.length) this.nexts = new Int32Array(drops.length * 2)
    const { heads, nexts } = this
    heads.fill(-1)
    const cell = (value: number, count: number) =>
      Math.min(count - 1, Math.max(0, Math.floor(value / size)))

    // Je Zelle eine Kette von Tropfen, ohne jedes Mal neue Listen anzulegen.
    for (let i = drops.length - 1; i >= 0; i--) {
      const drop = drops[i]!
      if (drop.dead) continue
      const at = cell(drop.y, rows) * cols + cell(drop.x, cols)
      nexts[i] = heads[at]!
      heads[at] = i
    }

    for (let i = 0; i < drops.length; i++) {
      const a = drops[i]
      if (!a || a.dead) continue
      // Er sucht nur so weit, wie ein kleinerer ihn überhaupt berühren kann;
      // die meisten sind winzig und schauen kaum über ihre Zelle hinaus.
      const across = a.r * 2.2
      const along = a.r * a.sy + Math.min(a.r * 4, 14)
      const right = cell(a.x + across, cols)
      const below = cell(a.y + along, rows)
      const left = cell(a.x - across, cols)
      for (let gy = cell(a.y - along, rows); gy <= below; gy++) {
        for (let gx = left; gx <= right; gx++) {
          for (let j = heads[gy * cols + gx]!; j >= 0; j = nexts[j]!) {
            const b = drops[j]
            if (!b || j === i || a.dead || b.dead) continue
            // Nur das Paar einmal, und der Größere frisst.
            if (a.r < b.r || (a.r === b.r && i > j)) continue
            // Berühren sich die Ränder, zieht es sie zusammen.
            const reach = a.r * 1.02 + b.r * 0.96
            // Gemessen am gezeichneten Umriss: In Fahrt sind sie länglich.
            const tall = (a.r * a.sy + b.r * b.sy) / (a.r + b.r)
            const dx = a.x - b.x
            const dy = (a.y - b.y) / tall
            if (dx * dx * tall + dy * dy >= reach * reach) continue
            const sweeping = a.v > 0
            // Der Faden hängt zusammen, ohne gleich wieder ein Tropfen zu werden.
            // Nach und nach ziehen einzelne Stücke ihre Nachbarn an sich: So
            // werden aus ihm ungleich große Perlen mit ungleichen Lücken.
            if (a.thread > 0 && b.thread > 0 && (a.seed > 0.7 || a.age < 0.5 + 5 * a.seed)) continue
            // Was er eben selbst zurückgelassen hat, nimmt er nicht wieder mit.
            if (sweeping && b.v === 0 && b.r < 2.6 && b.y < a.y - a.r * 0.4) continue
            absorb(a, b, this.rand)
          }
        }
      }
    }
  }
}
