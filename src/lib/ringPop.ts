/*
 * Wie der Ring der Stoppuhr beim Verwerfen platzt.
 *
 * Es kommt nichts dazu: Der Ring selbst ist die Blase. An einer Stelle reißt
 * er auf, der Riss läuft über ihn hinweg, und was er losreißt, fliegt als
 * feine Tröpfchen in den Farben des Rings davon. Hier steht, was nur von der
 * Zeit abhängt; gezeichnet wird in `Orb`.
 *
 * Zeiten in Sekunden. Orte im Quadrat des Rings von -1 bis 1, y nach oben.
 */

/** Auf diesem Halbmesser leuchtet der Ring am hellsten (siehe Shader in `Orb`). */
export const RING_R = 0.8

/** Hier reißt er: oben rechts auf dem Ring. */
export const TEAR_ORIGIN: [number, number] = [RING_R * Math.cos(0.72), RING_R * Math.sin(0.72)]

/**
 * Wie schnell das Loch wächst, in Ringeinheiten je Sekunde. Eine echte
 * Seifenhaut reißt mit gleichbleibender Geschwindigkeit, nur viel schneller;
 * hier soll man den Riss gerade noch laufen sehen.
 */
export const TEAR_SPEED = 7.4

/** Danach ist vom Ring nichts mehr übrig, in Millisekunden. */
export const TORN_MS = 265
/** Danach ist auch der letzte Tropfen weg. */
export const POP_TOTAL_MS = 1050

/** Die Tröpfchen fliegen über den Ring hinaus: So viel größer ist ihre Leinwand. */
export const SPRAY_SCALE = 1.7

/** Halbmesser des Lochs, `seconds` nach dem Aufreißen. */
export function tearRadius(seconds: number): number {
  return Math.max(0, seconds) * TEAR_SPEED
}

export interface Droplet {
  /** Zeit, zu der der Riss den Tropfen losreißt. */
  born: number
  x: number
  y: number
  vx: number
  vy: number
  /** Lebensdauer. */
  life: number
  /** Halbmesser in CSS-Pixeln. */
  size: number
}

/** Ein kleiner, fester Zufall, damit der Test die Tropfen prüfen kann. */
function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Der Sprühnebel. Jeder Tropfen sitzt auf dem Ring und kommt frei, wenn der
 * Riss dort vorbeiläuft. Er fliegt vom Riss weg und nach außen.
 */
export function droplets(count = 420): Droplet[] {
  const random = seeded(11)
  const [ox, oy] = TEAR_ORIGIN
  return Array.from({ length: count }, () => {
    const angle = random() * Math.PI * 2
    // Zwei Zufälle zusammen häufen sich in der Mitte: am hellen Saum.
    const radius = RING_R + (random() + random() - 1) * 0.14
    const qx = Math.cos(angle)
    const qy = Math.sin(angle)
    const x = qx * radius
    const y = qy * radius
    const away = Math.hypot(x - ox, y - oy)
    const push = 0.35 + random() * random() * 1.5
    const big = random() < 0.07
    return {
      born: away / TEAR_SPEED,
      x,
      y,
      vx: (((x - ox) / (away || 1)) * 0.6 + qx * 0.75 + (random() - 0.5) * 0.7) * push,
      vy: (((y - oy) / (away || 1)) * 0.6 + qy * 0.75 + (random() - 0.5) * 0.7) * push,
      life: 0.3 + random() * 0.45,
      size: big ? 1.7 + random() * 0.8 : 0.55 + random() * random() * 1.1,
    }
  })
}

/** Luftwiderstand und Schwerkraft der Tröpfchen. */
const DRAG = 3.4
const GRAVITY = 0.7

export interface DropletPose {
  x: number
  y: number
  alpha: number
  size: number
}

/** Wo der Tropfen `seconds` nach dem Aufreißen ist; null, wenn es ihn nicht gibt. */
export function dropletPose(drop: Droplet, seconds: number): DropletPose | null {
  const age = seconds - drop.born
  if (age < 0 || age > drop.life) return null
  const travel = (1 - Math.exp(-DRAG * age)) / DRAG
  return {
    x: drop.x + drop.vx * travel,
    y: drop.y + drop.vy * travel - 0.5 * GRAVITY * age * age,
    alpha: Math.pow(1 - age / drop.life, 1.2),
    size: drop.size * (1 - 0.35 * (age / drop.life)),
  }
}
