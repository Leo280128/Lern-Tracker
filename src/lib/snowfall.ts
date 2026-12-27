import { mulberry32 } from './raindrops'

/*
 * Schneefall in einem echten Raum, in Metern und Sekunden.
 *
 * Eine Kamera schaut waagerecht hinaus. Vor ihr hängt ein Kegel voll Luft, in
 * dem die Flocken gleichmäßig verteilt sind; daraus folgt von selbst, dass
 * man fast nur ferne, winzige sieht und selten eine große vorbeizieht.
 *
 * Jede sinkt mit dem Tempo, das zu ihrer Größe passt, und wird dabei von der
 * Luft mitgenommen. Die Luft weht in Böen und dreht sich in Wirbeln von einem
 * bis sechs Metern: Benachbarte Flocken ziehen darum gemeinsam, entfernte
 * verschieden. Dazu trudelt jede ein wenig für sich.
 */

/** Höhe des Bildes in Metern, je Meter Abstand. Das sind gut 25 Grad. */
export const SPREAD = 0.45
export const NEAR = 0.8
export const FAR = 11
/** Darauf ist scharf gestellt. */
export const FOCUS = 6.5
/** Unschärfe als Teil der Bildhöhe, je Dioptrie neben dem Schärfepunkt. */
export const APERTURE = 0.014
/** So lange ist jedes Bild belichtet. */
export const SHUTTER = 1 / 150

/** Flocken im Kegel bei einem quadratischen Bild und dichtestem Schnee. */
const PER_ASPECT = 5600
const MAX_ASPECT = 2.6

/** Zahlen je Flocke für die Grafikkarte. */
export const SNOW_FLOATS = 8

/** Der Sinus als Tabelle: Er wird je Bild zehntausende Male gebraucht. */
const TABLE = 2048
const PER_TURN = TABLE / (2 * Math.PI)
const SINE = Float32Array.from({ length: TABLE }, (_, i) => Math.sin(i / PER_TURN))
const sine = (angle: number) => SINE[(angle * PER_TURN) & (TABLE - 1)]!

interface Eddy {
  kx: number
  ky: number
  kz: number
  /** Richtung mal Stärke, senkrecht zur Welle: So staut sich die Luft nirgends. */
  ax: number
  ay: number
  phase: number
  turn: number
}

/** Durchmesser in Metern: viele kleine, wenige große Klümpchen. */
export function flakeSize(random: () => number): number {
  return Math.min(0.018, 0.003 - 0.0032 * Math.log(1 - random() * 0.999))
}

/** Sinktempo in m/s. Größere sinken kaum schneller, denn sie sind lockerer. */
export function fallSpeed(size: number, density: number): number {
  return 0.86 * Math.pow(size / 0.005, 0.18) * density
}

/** Halbmesser des Unschärfekreises als Teil der Bildhöhe. */
export function blurAt(z: number): number {
  return APERTURE * Math.abs(1 / z - 1 / FOCUS)
}

export class SnowSim {
  /** Wie viele Flocken gerade im Bild sein können. */
  count = 0
  private aspect: number
  private x: Float32Array
  private y: Float32Array
  private z: Float32Array
  private size: Float32Array
  private seed: Float32Array
  /** Ab welcher Schneestärke diese Flocke da ist. */
  private rank: Float32Array
  private fall: Float32Array
  private flutter: Float32Array
  private rate: Float32Array
  private vx: Float32Array
  private vy: Float32Array
  /** Halbe Breite und Höhe des Kegels dort, wo die Flocke fällt, mit Rand. */
  private hw: Float32Array
  private hh: Float32Array
  private odd = 0
  private eddies: Eddy[] = []
  private time: number
  /** Wie weit der Wind die Wirbel schon getragen hat. */
  private drift = 0

  constructor(aspect: number, seed: number) {
    const random = mulberry32(seed)
    const n = Math.round(PER_ASPECT * MAX_ASPECT)
    const field = () => new Float32Array(n)
    this.x = field()
    this.y = field()
    this.z = field()
    this.size = field()
    this.seed = field()
    this.rank = field()
    this.fall = field()
    this.flutter = field()
    this.rate = field()
    this.vx = field()
    this.vy = field()
    this.hw = field()
    this.hh = field()
    this.aspect = Math.min(MAX_ASPECT, aspect)
    this.time = random() * 1000

    const near3 = NEAR ** 3
    for (let i = 0; i < n; i++) {
      // Gleich viele je Kubikmeter: Der Kegel wird mit z² breiter.
      const z = Math.cbrt(near3 + random() * (FAR ** 3 - near3))
      const size = flakeSize(random)
      this.z[i] = z
      this.size[i] = size
      this.seed[i] = random()
      this.rank[i] = random()
      this.fall[i] = fallSpeed(size, 0.78 + 0.4 * random())
      // Die meisten sinken ruhig, manche kreiseln deutlich.
      const lively = random()
      this.flutter[i] = 0.03 + 0.2 * lively * lively * lively
      this.rate[i] = 2.5 + 5 * random()
      this.hw[i] = this.halfWidth(z)
      this.hh[i] = this.halfHeight(z)
      this.x[i] = (random() * 2 - 1) * this.hw[i]!
      this.y[i] = (random() * 2 - 1) * this.hh[i]!
    }

    for (const [length, strength] of [
      [6.5, 0.2],
      [4.1, 0.18],
      [2.7, 0.15],
      [1.8, 0.12],
      [1.2, 0.09],
    ] as const) {
      const k = (2 * Math.PI) / length
      const round = random() * 2 * Math.PI
      const up = random() * 1.6 - 0.8
      const flat = Math.sqrt(1 - up * up)
      const kx = flat * Math.cos(round)
      const ky = up
      // In der Bildebene senkrecht zur Welle.
      const across = Math.hypot(kx, ky) || 1
      this.eddies.push({
        kx: kx * k,
        ky: ky * k,
        kz: flat * Math.sin(round) * k,
        ax: (-ky / across) * strength,
        ay: (kx / across) * strength,
        phase: random() * 2 * Math.PI,
        turn: (0.35 + 0.5 * random()) * (random() < 0.5 ? -1 : 1),
      })
    }
    this.resize(aspect)
    // Auch ein Standbild braucht Tempo für seine Schlieren.
    this.blow(0, 1)
  }

  /** Rand außerhalb des Bildes, damit niemand sieht, wie eine Flocke umzieht. */
  private margin(z: number): number {
    return SPREAD * z * (blurAt(z) + 0.012) + 0.03
  }

  private halfWidth(z: number): number {
    return (SPREAD * z * this.aspect) / 2 + this.margin(z)
  }

  private halfHeight(z: number): number {
    return (SPREAD * z) / 2 + this.margin(z)
  }

  resize(aspect: number): void {
    const next = Math.min(MAX_ASPECT, Math.max(0.2, aspect))
    if (next !== this.aspect) {
      const old = this.aspect
      this.aspect = next
      for (let i = 0; i < this.x.length; i++) {
        this.x[i]! *= next / old
        this.hw[i] = this.halfWidth(this.z[i]!)
      }
    }
    this.count = Math.round(PER_ASPECT * next)
  }

  /** Ein leichter Wind, der an- und abschwillt, in m/s nach rechts. */
  private wind(): number {
    const t = this.time
    return 0.15 + 0.11 * Math.sin(t * 0.21) + 0.07 * Math.sin(t * 0.47 + 1.3) + 0.03 * Math.sin(t * 1.13 + 4)
  }

  step(dt: number): void {
    this.time += dt
    this.drift += this.wind() * dt
    // Die Luft ändert sich langsam: Es reicht, je Bild jede zweite Flocke zu fragen.
    this.odd = 1 - this.odd
    this.blow(this.odd, 2)
    const { x, y, vx, vy, hw, hh, count } = this
    for (let i = 0; i < count; i++) {
      x[i] = wrap(x[i]! + vx[i]! * dt, hw[i]!)
      y[i] = wrap(y[i]! + vy[i]! * dt, hh[i]!)
    }
  }

  /** Setzt das Tempo jeder `stride`-ten Flocke, wie die Luft dort gerade weht. */
  private blow(from: number, stride: number): void {
    const { x, y, z, eddies, time: t, drift } = this
    const wind = this.wind()
    for (let i = from; i < this.count; i += stride) {
      const px = x[i]! - drift
      const py = y[i]!
      const pz = z[i]!
      const swing = this.rate[i]! * t + this.seed[i]! * 40
      let vx = wind + this.flutter[i]! * sine(swing)
      let vy = -this.fall[i]! + this.flutter[i]! * 0.35 * sine(swing * 2 + 1)
      for (let j = 0; j < eddies.length; j++) {
        const e = eddies[j]!
        const s = sine(e.kx * px + e.ky * py + e.kz * pz + e.phase + e.turn * t)
        vx += e.ax * s
        vy += e.ay * s
      }
      this.vx[i] = vx
      this.vy[i] = vy
    }
  }

  /**
   * Legt die Flocken für die Grafikkarte ab, von fern nach nah, und gibt ihre
   * Anzahl zurück. Bei schwächerem Schnee fehlen einzelne; niemals werden
   * alle blasser.
   */
  pack(out: Float32Array, snow: number): number {
    let at = 0
    for (const i of this.order()) {
      const here = Math.min(1, (snow - this.rank[i]!) * 12)
      if (here <= 0) continue
      out[at] = this.x[i]!
      out[at + 1] = this.y[i]!
      out[at + 2] = this.z[i]!
      out[at + 3] = this.size[i]!
      out[at + 4] = this.vx[i]!
      out[at + 5] = this.vy[i]!
      out[at + 6] = this.seed[i]!
      out[at + 7] = here
      at += SNOW_FLOATS
    }
    return at / SNOW_FLOATS
  }

  private sorted: Uint16Array | null = null
  /** Der Abstand ändert sich nie, also reicht einmal Sortieren je Anzahl. */
  private order(): Uint16Array {
    if (this.sorted?.length !== this.count) {
      this.sorted = Uint16Array.from({ length: this.count }, (_, i) => i).sort(
        (a, b) => this.z[b]! - this.z[a]!,
      )
    }
    return this.sorted!
  }
}

/** Wer auf einer Seite hinausfliegt, kommt auf der anderen wieder herein. */
export function wrap(value: number, half: number): number {
  if (value >= -half && value <= half) return value
  const width = 2 * half
  return value - width * Math.floor((value + half) / width)
}
