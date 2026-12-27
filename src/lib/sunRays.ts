import { createTarget, drawInto, linkProgram, type Target } from './webgl'

/*
 * Sonnenstrahlen, wie sie in dunstiger Luft entstehen.
 *
 * Ein Strahl ist kein Ding, sondern eine Lücke: Wolken vor der Sonne werfen
 * lange Schatten durch die Luft, und was dazwischen hell bleibt, sehen wir
 * als Strahl. Hier steht die Sonne ein Stück über dem oberen Rand. Der Himmel
 * legt erst ab, wo Wolken sind, auch die über dem Fenster; dann wird von
 * jeder Stelle aus zur Sonne geschaut, wie viel Wolke im Weg ist.
 *
 * Darum laufen alle Strahlen auf die Sonne zu, sind verschieden breit und
 * wandern mit den Wolken, ohne dass sie jemand einzeln zeichnet.
 */

/** Wo die Sonne steht, als Anteil des Fensters; oben ist 1. */
export const SUN_AT = [0.8, 1.42] as const
/** So weit reicht die Ablage über das Fenster hinaus, damit die Sonne darin liegt. */
export const SUN_REACH = [1.3, 1.5] as const

const MAP_WIDTH = 384

const VERTEX = `
  attribute vec2 position;
  varying vec2 vUv;
  void main() {
    vUv = position * 0.5 + 0.5;
    gl_Position = vec4(position, 0.0, 1.0);
  }
`

const FRAGMENT = `
  precision highp float;
  uniform sampler2D u_clouds;
  uniform float u_aspect;
  varying vec2 vUv;
  void main() {
    vec2 sun = vec2(${(SUN_AT[0] / SUN_REACH[0]).toFixed(5)}, ${(SUN_AT[1] / SUN_REACH[1]).toFixed(5)});
    vec2 way = sun - vUv;
    float blocked = 0.0;
    for (int i = 0; i < 144; i++) {
      float t = (float(i) + 0.5) / 144.0;
      // Dicht an der Sonne überstrahlt sie jede Wolke.
      float w = 1.0 - smoothstep(0.86, 1.0, t);
      blocked += texture2D(u_clouds, vUv + way * t).r * w;
    }
    // Gezählt wird, durch wie viel Wolke das Licht musste, nicht der Anteil am
    // Weg: Ein Schatten reicht sonst nicht bis nach unten.
    float path = length(way * vec2(${(SUN_REACH[0]).toFixed(3)} * u_aspect, ${SUN_REACH[1].toFixed(3)}));
    float light = exp(-17.0 * blocked * path / 144.0);
    gl_FragColor = vec4(vec3(light), 1.0);
  }
`

export class SunRays {
  private clouds: Target
  private light: Target
  private aspect = 1

  private constructor(
    private gl: WebGLRenderingContext,
    private program: WebGLProgram,
  ) {
    this.clouds = createTarget(gl)
    this.light = createTarget(gl)
  }

  static create(gl: WebGLRenderingContext): SunRays | null {
    const program = linkProgram(gl, VERTEX, FRAGMENT, ['position'])
    return program ? new SunRays(gl, program) : null
  }

  /** Danach legt der Himmel ab, wo Wolken sind. */
  beginClouds(aspect: number): void {
    this.aspect = aspect
    const height = Math.round((MAP_WIDTH / aspect) * (SUN_REACH[1] / SUN_REACH[0]))
    drawInto(this.gl, this.clouds, MAP_WIDTH, Math.min(1024, Math.max(8, height)))
  }

  /** Rechnet aus, wo Licht durchkommt, und legt es auf den Platz `unit`. */
  cast(unit: number): void {
    const { gl, clouds } = this
    drawInto(gl, this.light, clouds.width, clouds.height)
    gl.useProgram(this.program)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, clouds.texture)
    gl.uniform1i(gl.getUniformLocation(this.program, 'u_clouds'), 0)
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_aspect'), this.aspect)
    gl.drawArrays(gl.TRIANGLES, 0, 6)
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, this.light.texture)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }

  dispose(): void {
    const gl = this.gl
    for (const target of [this.clouds, this.light]) {
      gl.deleteTexture(target.texture)
      gl.deleteFramebuffer(target.frame)
    }
    gl.deleteProgram(this.program)
  }
}
