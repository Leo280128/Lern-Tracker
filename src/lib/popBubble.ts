/*
 * Die Seifenblase, die beim Verwerfen des Timers platzt.
 *
 * Alles, was nur von der Zeit abhängt, steht hier als reine Funktion: die
 * Zeitleiste, wie weit der Riss gelaufen ist und wohin jeder Tropfen fliegt.
 * Der Shader und die Leinwand für die Tropfen holen sich diese Werte nur ab.
 *
 * Zahlen mit Einheit: Zeiten in Sekunden, Winkel im Bogenmaß. Orte liegen
 * im Quadrat der Leinwand von -1 bis 1, y nach oben.
 */

/** So lange schimmert die Blase, bevor sie reißt, in Millisekunden. */
export const POP_AT_MS = 420
/** So lange läuft das Ganze, bis die letzten Tröpfchen weg sind. */
export const POP_TOTAL_MS = 1500

/** Halbmesser der Blase im Quadrat der Leinwand. */
export const BUBBLE_R = 0.58

/**
 * Wie schnell der Riss über die Kugel läuft, in Bogenmaß je Sekunde. Echt ist
 * es rund tausendmal schneller; hier soll man ihn laufen sehen, in etwa
 * einem Fünftel Sekunde einmal um die ganze Blase.
 */
export const TEAR_SPEED = 15

/** Der Punkt, an dem sie reißt: oben rechts am Rand, als Einheitsvektor. */
export const TEAR_ORIGIN: [number, number, number] = (() => {
  const v: [number, number, number] = [0.72, 0.5, 0.48]
  const len = Math.hypot(...v)
  return [v[0] / len, v[1] / len, v[2] / len]
})()

const smooth = (edge0: number, edge1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/** Wie sichtbar die Haut schon ist: in den ersten Zehntelsekunden eingeblendet. */
export function filmFade(seconds: number): number {
  return smooth(0, 0.18, seconds)
}

/**
 * Wie weit der Riss schon gelaufen ist, als Winkel vom Rissbeginn aus.
 * Vor dem Platzen -1: dann ist noch alles Haut.
 */
export function tearAngle(sinceBurst: number): number {
  return sinceBurst < 0 ? -1 : sinceBurst * TEAR_SPEED
}

export interface Droplet {
  /** Zeit nach dem Platzen, zu der der Riss den Tropfen losreißt. */
  born: number
  x: number
  y: number
  vx: number
  vy: number
  /** Lebensdauer in Sekunden. */
  life: number
  /** Halbmesser in CSS-Pixeln. */
  size: number
}

/** Ein kleiner, fester Zufall, damit jede Blase gleich platzt und der Test sie prüfen kann. */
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
 * Der Sprühnebel. Jeder Tropfen sitzt an einem Punkt der Haut und wird in dem
 * Augenblick frei, in dem der Riss dort vorbeikommt. Er fliegt vom Rissbeginn
 * weg und von der Blasenmitte nach außen, bremst und sinkt.
 */
export function droplets(count = 150): Droplet[] {
  const random = seeded(7)
  const [ox, oy, oz] = TEAR_ORIGIN
  return Array.from({ length: count }, () => {
    const rho = Math.sqrt(random()) * 0.97
    const theta = random() * Math.PI * 2
    const qx = rho * Math.cos(theta)
    const qy = rho * Math.sin(theta)
    const qz = Math.sqrt(1 - rho * rho)
    const angle = Math.acos(Math.min(1, Math.max(-1, qx * ox + qy * oy + qz * oz)))
    const x = qx * BUBBLE_R
    const y = qy * BUBBLE_R
    // Weg vom Rissbeginn, in der Bildebene.
    const ax = x - ox * BUBBLE_R
    const ay = y - oy * BUBBLE_R
    const alen = Math.hypot(ax, ay) || 1
    const push = 0.55 + random() * 0.9
    const big = random() < 0.08
    return {
      born: angle / TEAR_SPEED + random() * 0.012,
      x,
      y,
      vx: ((ax / alen) * 0.45 + qx * 0.4 + (random() - 0.5) * 0.5) * push,
      vy: ((ay / alen) * 0.45 + qy * 0.4 + (random() - 0.5) * 0.5) * push,
      life: 0.3 + random() * 0.42,
      size: big ? 1.9 + random() * 0.8 : 0.7 + random() * random() * 1.3,
    }
  })
}

/** Luftwiderstand und Schwerkraft der Tröpfchen. */
const DRAG = 3.4
const GRAVITY = 0.42

export interface DropletPose {
  x: number
  y: number
  alpha: number
  size: number
}

/** Wo der Tropfen `sinceBurst` Sekunden nach dem Platzen ist; null, wenn es ihn nicht gibt. */
export function dropletPose(drop: Droplet, sinceBurst: number): DropletPose | null {
  const age = sinceBurst - drop.born
  if (age < 0 || age > drop.life) return null
  const travel = (1 - Math.exp(-DRAG * age)) / DRAG
  return {
    x: drop.x + drop.vx * travel,
    y: drop.y + drop.vy * travel - 0.5 * GRAVITY * age * age,
    alpha: Math.pow(1 - age / drop.life, 1.3) * Math.min(1, age / 0.02),
    size: drop.size * (1 - 0.35 * (age / drop.life)),
  }
}
