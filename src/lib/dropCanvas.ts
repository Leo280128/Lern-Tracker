import { MAX_RADIUS, type Drop } from './raindrops'

/*
 * Zeichnet die Tropfen der Simulation als Höhenkarte: schwarz ist die
 * trockene Scheibe, hell ist dicke Flüssigkeit. Der Shader liest die Höhe
 * und ihr Gefälle und macht daraus Brechung, Rand und Glanz.
 *
 * Jeder Tropfen ist eine Kalotte, so hoch wie breit (proportional zum
 * Radius). Damit hängt das Gefälle nur von der Form ab und nicht von der
 * Größe, und der Shader braucht den Radius nicht zu kennen.
 */

/** Höhe je Radius. Der Shader teilt das Gefälle wieder durch denselben Wert. */
export const DROP_K = 1 / 14
/** Wie flach die Kalotte ausläuft; kleiner heißt rundlicher. */
const PROFILE = 0.62
/** Radien der vorgezeichneten Tropfen wachsen in diesen Stufen. */
const STEP = 1.15
const R_MIN = 0.5

const bucketOf = (r: number) =>
  Math.max(0, Math.round(Math.log(Math.max(r, R_MIN) / R_MIN) / Math.log(STEP)))
const radiusOf = (bucket: number) => R_MIN * Math.pow(STEP, bucket)

/** Ein Tropfen als Bild: Höhe in Grau, Rand weich über die Deckkraft. */
function makeSprite(radius: number): HTMLCanvasElement {
  const pad = 2
  const size = Math.ceil(radius * 2) + pad * 2
  const sprite = document.createElement('canvas')
  sprite.width = size
  sprite.height = size
  const ctx = sprite.getContext('2d')
  if (!ctx) return sprite
  const image = ctx.createImageData(size, size)
  const centre = size / 2
  const amp = DROP_K * radius * 255
  // 3×3 Messpunkte je Bildpunkt, sonst sind die kleinen Tropfen eckig.
  const SUB = 3
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let height = 0
      let cover = 0
      for (let sy = 0; sy < SUB; sy++) {
        for (let sx = 0; sx < SUB; sx++) {
          const dx = px + (sx + 0.5) / SUB - centre
          const dy = py + (sy + 0.5) / SUB - centre
          const rho2 = (dx * dx + dy * dy) / (radius * radius)
          if (rho2 < 1) {
            height += Math.pow(1 - rho2, PROFILE)
            cover += 1
          }
        }
      }
      const n = SUB * SUB
      const at = (py * size + px) * 4
      const value = cover > 0 ? (height / cover) * amp : 0
      image.data[at] = value
      // Die Größe steckt im grünen Kanal, über den ganzen Tropfen gleich: Der
      // Shader beleuchtet kleine Tropfen dezenter als große.
      image.data[at + 1] = cover > 0 ? amp : 0
      image.data[at + 2] = value
      image.data[at + 3] = Math.round((cover / n) * 255)
    }
  }
  ctx.putImageData(image, 0, 0)
  return sprite
}

export class DropCanvas {
  readonly canvas = document.createElement('canvas')
  private ctx: CanvasRenderingContext2D | null
  private sprites: (HTMLCanvasElement | undefined)[] = []

  constructor() {
    this.ctx = this.canvas.getContext('2d', { alpha: false })
  }

  resize(width: number, height: number): void {
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width
      this.canvas.height = height
    }
  }

  private sprite(bucket: number): HTMLCanvasElement {
    return (this.sprites[bucket] ??= makeSprite(radiusOf(bucket)))
  }

  /** Kleine zuerst, damit ein größerer Tropfen über ihnen liegt. */
  render(drops: readonly Drop[]): void {
    const ctx = this.ctx
    if (!ctx) return
    ctx.globalCompositeOperation = 'source-over'
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height)
    ctx.imageSmoothingEnabled = true

    for (let pass = 0; pass < 2; pass++) {
      for (const drop of drops) {
        if (drop.dead || drop.r < 0.3) continue
        if ((drop.r < 2) !== (pass === 0)) continue
        const r = Math.min(drop.r, MAX_RADIUS)
        const bucket = bucketOf(r)
        const sprite = this.sprite(bucket)
        const scale = r / radiusOf(bucket)
        const w = sprite.width * scale
        const h = sprite.height * scale * drop.sy
        ctx.drawImage(sprite, drop.x - w / 2, drop.y - h / 2, w, h)
      }
    }
  }
}
