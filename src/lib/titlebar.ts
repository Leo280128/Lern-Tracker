/*
 * Die Titelleiste des Fensters, wenn die App im Dock liegt.
 *
 * Wegnehmen kann eine Seite sie nicht, aber ihre Farbe bestimmen. Damit sie
 * nicht als Balken über dem Himmel steht, nimmt sie die Farbe an, die das Bild
 * an seiner Oberkante gerade hat. In derselben Farbe läuft der Himmel oben aus
 * (`.barfade`), so bleibt keine Kante.
 */

type Rgb = [number, number, number]

/** Sekunden zwischen zwei Blicken auf das Bild: im Wechsel und in Ruhe. */
const LOOK_MOVING = 0.7
const LOOK_CALM = 12
/** So lange braucht die Leiste ungefähr, um einer neuen Farbe zu folgen. */
const FOLLOW_SECONDS = 0.8

let base = ''
let sampled: string | null = null

function publish(): void {
  const color = sampled ?? base
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    if (meta.getAttribute('content') !== color) meta.setAttribute('content', color)
  })
  document.documentElement.style.setProperty('--bar', color)
  document.documentElement.toggleAttribute('data-titlebar', hasTitlebar())
}

/** Die Farbe, die gilt, solange kein Bild läuft. */
export function setTitlebar(color: string): void {
  base = color
  publish()
}

/** Ein eigenes Fenster am Rechner? iPad und Telefon haben keine Titelleiste. */
export function hasTitlebar(): boolean {
  return navigator.maxTouchPoints === 0 && window.matchMedia('(display-mode: standalone)').matches
}

export function toHex(color: Rgb): string {
  return `#${color
    .map((v) => Math.min(255, Math.max(0, Math.round(v))).toString(16).padStart(2, '0'))
    .join('')}`
}

/** Mittlere Farbe einer Reihe von RGBA-Bildpunkten. */
export function meanColor(pixels: Uint8Array): Rgb {
  const sum: Rgb = [0, 0, 0]
  const count = Math.max(1, pixels.length / 4)
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    sum[0] += pixels[i]!
    sum[1] += pixels[i + 1]!
    sum[2] += pixels[i + 2]!
  }
  return [sum[0] / count, sum[1] / count, sum[2] / count]
}

/** Legt den Schleier, der über dem Bild liegt, auch auf die gemessene Farbe. */
function veiled(color: Rgb, canvas: HTMLCanvasElement): Rgb {
  const holder = canvas.parentElement
  if (!holder) return color
  const veil = getComputedStyle(holder, '::after')
  const parts = veil.backgroundColor.match(/^rgba?\(([^)]+)\)/)?.[1]?.split(/[\s,/]+/).map(Number)
  if (!parts || parts.length < 3) return color
  const cover = (Number(veil.opacity) || 0) * (parts[3] ?? 1)
  return color.map((v, i) => v + (parts[i]! - v) * cover) as Rgb
}

/** Liest die Oberkante eines Bildes und färbt die Titelleiste danach. */
export class TitlebarTint {
  private row = new Uint8Array(0)
  private goal: Rgb | null = null
  private now: Rgb | null = null
  private looked = -Infinity
  private last = 0
  private moved = true

  constructor(private gl: WebGLRenderingContext) {}

  /**
   * Direkt nach dem Zeichnen aufrufen, solange das Bild noch lesbar ist.
   * Gelesen wird selten, denn dabei wartet der Rechner auf die Grafikkarte.
   */
  follow(time: number, moving: boolean, still: boolean): void {
    if (!hasTitlebar()) {
      this.release()
      return
    }
    const wait = (moving ? LOOK_MOVING : LOOK_CALM) * 1000
    // Kommt ein Wechsel zur Ruhe, zählt sein letztes Bild.
    const arrived = this.moved && !moving
    this.moved = moving
    if (still || arrived || time - this.looked >= wait) {
      this.looked = time
      this.goal = this.look()
    }
    const goal = this.goal
    if (!goal) return
    const dt = Math.min((time - this.last) / 1000, 0.25)
    if (this.now && !still && dt < 0.1) return
    this.last = time
    const part = this.now && !still ? 1 - Math.exp((-3 * dt) / FOLLOW_SECONDS) : 1
    const from = this.now ?? goal
    this.now = from.map((v, i) => v + (goal[i]! - v) * part) as Rgb
    const next = toHex(this.now)
    if (next === sampled) return
    sampled = next
    publish()
  }

  /** Danach gilt wieder die feste Farbe. */
  release(): void {
    this.now = this.goal = null
    this.looked = -Infinity
    if (sampled === null) return
    sampled = null
    publish()
  }

  private look(): Rgb {
    const { gl } = this
    const width = gl.drawingBufferWidth
    if (this.row.length !== width * 4) this.row = new Uint8Array(width * 4)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.readPixels(0, gl.drawingBufferHeight - 1, width, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.row)
    return veiled(meanColor(this.row), gl.canvas as HTMLCanvasElement)
  }
}
