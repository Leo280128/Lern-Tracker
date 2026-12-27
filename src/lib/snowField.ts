import { createTarget, drawInto, linkProgram, type Target } from './webgl'
import { APERTURE, FOCUS, SHUTTER, SNOW_FLOATS, SPREAD, SnowSim } from './snowfall'

/*
 * Zeichnet den Schnee aus `snowfall` so, wie eine Kamera ihn sähe.
 *
 * Eine Flocke ist kein Stern und kein Kreis, sondern ein lockeres Klümpchen
 * aus Kristallen, die zu klein sind, um sie zu sehen. Hier sind es acht
 * Bäusche, die sich durchdringen und mit der Flocke im Raum drehen; wo sie
 * sich überlagern, ist sie dicht, am Rand scheint der Himmel durch.
 *
 * Jeder Bausch ist eine Glockenkurve. Damit lassen sich Unschärfe und
 * Bewegung während der Belichtung ausrechnen, statt sie aus vielen Bildern
 * zu mischen: Die Kurve wird breiter und im selben Maß blasser. Eine nahe
 * Flocke ist darum groß und kaum zu sehen, eine ferne ein feiner Punkt.
 */

const BLIT_VERTEX = `
  attribute vec2 position;
  varying vec2 vUv;
  void main() {
    vUv = position * 0.5 + 0.5;
    gl_Position = vec4(position, 0.0, 1.0);
  }
`

const BLIT_FRAGMENT = `
  precision mediump float;
  uniform sampler2D u_sky;
  varying vec2 vUv;
  void main() {
    gl_FragColor = vec4(texture2D(u_sky, vUv).rgb, 1.0);
  }
`

const FLAKE_VERTEX = `
  precision highp float;
  attribute vec2 position;
  // Ort in Metern und Durchmesser
  attribute vec4 a_place;
  // Tempo, Zufall, wie weit sie schon da ist
  attribute vec4 a_move;
  uniform vec2 u_size;
  uniform float u_time;
  // Tempo der Zeit: Langsame Flocken ziehen auch kürzere Schlieren
  uniform float u_pace;
  // Bildpunkte je CSS-Bildpunkt
  uniform float u_dpr;
  // Längs der Bewegung und quer dazu, in Bildpunkten; dazu die Dichte
  varying vec3 vP;
  varying vec4 vA;
  varying vec4 vB;
  varying vec4 vC;
  varying vec4 vD;
  // Radius, Unschärfe, halber Weg während der Belichtung, Deckkraft
  varying vec4 vLook;
  // Richtung nach oben im gedrehten Bild, Abstand, Helligkeit
  varying vec4 vLight;

  float rand(float n) {
    return fract(sin(n * 127.1 + a_move.z * 311.7) * 43758.5453);
  }

  mat3 turn;
  mat2 along;

  // Ein Bausch irgendwo im Klümpchen, mit ihm gedreht.
  vec2 puff(float n, float reach) {
    vec3 at = vec3(rand(n), rand(n + 0.31), rand(n + 0.67)) * 2.0 - 1.0;
    at *= reach / max(1.0, length(at));
    // Klümpchen sind eher flach als rund.
    at.z *= 0.45;
    return along * (turn * at).xy;
  }

  void main() {
    float z = a_place.z;
    float perMeter = u_size.y / (${SPREAD.toFixed(3)} * z);
    float r = 0.5 * a_place.w * perMeter;
    float blur = ${APERTURE.toFixed(5)} * u_size.y * abs(1.0 / z - ${(1 / FOCUS).toFixed(5)});
    vec2 path = a_move.xy * ${SHUTTER.toFixed(5)} * u_pace * perMeter;
    float way = length(path);
    vec2 dir = way > 0.001 ? path / way : vec2(0.0, 1.0);
    along = mat2(dir.x, -dir.y, dir.y, dir.x);

    // Das Klümpchen taumelt um eine schräge Achse.
    float spin = u_time * mix(0.6, 3.2, rand(20.0)) * (rand(21.0) < 0.5 ? -1.0 : 1.0) + 6.28 * rand(22.0);
    float nod = u_time * mix(0.3, 1.7, rand(23.0)) + 6.28 * rand(24.0);
    float cs = cos(spin), ss = sin(spin), cn = cos(nod), sn = sin(nod);
    turn = mat3(cs, ss, 0.0, -ss * cn, cs * cn, sn, ss * sn, -cs * sn, cn);

    vA = vec4(puff(1.0, 0.3), puff(2.0, 0.6)) * r;
    vB = vec4(puff(3.0, 0.7), puff(4.0, 0.8)) * r;
    vC = vec4(puff(5.0, 0.9), puff(6.0, 0.95)) * r;
    vD = vec4(puff(7.0, 1.0), puff(8.0, 1.05)) * r;

    float reach = r * 1.7 + blur * 1.25 + 1.5 * u_dpr;
    vP.xy = position * vec2(reach + 0.5 * way, reach);
    // Große Klümpchen sind locker: Stellenweise scheint der Himmel durch.
    vP.z = mix(2.6, 1.5, smoothstep(3.0, 7.0, r / u_dpr));
    vec2 offset = dir * vP.x + vec2(-dir.y, dir.x) * vP.y;
    vLook = vec4(r, blur, 0.5 * way, a_move.w);
    vLight = vec4(dir.y, dir.x, z, rand(30.0));
    vec2 at = a_place.xy * perMeter + offset;
    gl_Position = vec4(at * 2.0 / u_size, 0.0, 1.0);
  }
`

const FLAKE_FRAGMENT = `
  precision highp float;
  uniform vec3 u_flake;
  uniform vec3 u_haze;
  varying vec3 vP;
  varying vec4 vA;
  varying vec4 vB;
  varying vec4 vC;
  varying vec4 vD;
  varying vec4 vLook;
  varying vec4 vLight;

  float erf(float x) {
    return sign(x) * sqrt(1.0 - exp(-1.2732 * x * x));
  }

  // Ein Bausch, über die Linse und über die Belichtung verschmiert. Was er
  // an Fläche gewinnt, verliert er an Dichte.
  float puff(vec2 at, float size, float extra) {
    float own = size * size * vLook.x * vLook.x;
    float spread = own + extra;
    vec2 d = vP.xy - at;
    float root = sqrt(2.0 * spread);
    float h = max(vLook.z, 0.1 * root);
    float smear = 0.8862 * root * (erf((d.x + h) / root) - erf((d.x - h) / root)) / (2.0 * h);
    return own / spread * exp(-d.y * d.y / (2.0 * spread)) * smear;
  }

  void main() {
    float r = vLook.x;
    float c = vLook.y;
    float extra = 0.25 * c * c + 0.22;
    float dense = 1.5 * puff(vA.xy, 0.34, extra)
      + 1.2 * puff(vA.zw, 0.26, extra)
      + 1.1 * puff(vB.xy, 0.22, extra)
      + 1.0 * puff(vB.zw, 0.2, extra)
      + 0.9 * puff(vC.xy, 0.17, extra)
      + 0.8 * puff(vC.zw, 0.15, extra)
      + 0.7 * puff(vD.xy, 0.12, extra)
      + 0.6 * puff(vD.zw, 0.1, extra);
    float alpha = 1.0 - exp(-vP.z * dense);

    // Weit außerhalb der Schärfe zeichnet die Linse eine gleichmäßige Scheibe.
    float lens = smoothstep(1.0, 2.2, c / r);
    if (lens > 0.0) {
      float away = length(vec2(max(0.0, abs(vP.x) - vLook.z), vP.y));
      float soft = 0.55 * r + 0.12 * c + 0.7;
      float disc = 1.0 - smoothstep(c - soft, c + soft, away);
      float share = 0.5 * r * r / (c * c + 1.3 * c * vLook.z);
      alpha = mix(alpha, disc * min(0.9, 1.6 * share), lens);
    }

    // Das Licht kommt vom ganzen Himmel, etwas mehr von oben.
    float up = dot(vP.xy, vLight.xy) / (r + c + vLook.z);
    float lit = 0.93 + 0.07 * clamp(up, -1.0, 1.0) - 0.1 * vLight.w;
    // Je weiter weg, desto mehr Schneeluft liegt davor.
    vec3 color = mix(u_haze, u_flake * lit, exp(-vLight.z / 22.0));
    alpha *= vLook.w;
    gl_FragColor = vec4(color * alpha, alpha);
  }
`

export interface SnowLook {
  /** Farbe einer Flocke im Licht dieses Himmels. */
  flake: [number, number, number]
  /** Farbe der Luft dahinter. */
  haze: [number, number, number]
}

export class SnowField {
  private sim: SnowSim | null = null
  private time = 0
  private pace = 1
  private snow = 0
  private data = new Float32Array(0)
  private sky: Target
  private instances: WebGLBuffer | null

  private constructor(
    private gl: WebGLRenderingContext,
    private quad: WebGLBuffer,
    private ext: ANGLE_instanced_arrays,
    private blit: WebGLProgram,
    private flakes: WebGLProgram,
  ) {
    this.sky = createTarget(gl)
    this.instances = gl.createBuffer()
  }

  /** `quad` hält zwei Dreiecke von -1 bis 1. Ohne Unterstützung: null. */
  static create(gl: WebGLRenderingContext, quad: WebGLBuffer): SnowField | null {
    const ext = gl.getExtension('ANGLE_instanced_arrays')
    if (!ext) return null
    const blit = linkProgram(gl, BLIT_VERTEX, BLIT_FRAGMENT, ['position'])
    const flakes = linkProgram(gl, FLAKE_VERTEX, FLAKE_FRAGMENT, ['position', 'a_place', 'a_move'])
    if (!blit || !flakes) return null
    return new SnowField(gl, quad, ext, blit, flakes)
  }

  /** Danach zeichnet der Himmel in seine Ablage statt auf den Schirm. */
  beginSky(width: number, height: number): void {
    drawInto(this.gl, this.sky, width, height)
  }

  /** Bringt den abgelegten Himmel auf den Schirm. Er ist weich, das darf klein sein. */
  showSky(width: number, height: number): void {
    const gl = this.gl
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, width, height)
    gl.useProgram(this.blit)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.sky.texture)
    gl.uniform1i(gl.getUniformLocation(this.blit, 'u_sky'), 0)
    gl.drawArrays(gl.TRIANGLES, 0, 6)
  }

  /** `pace` ist das Tempo der Zeit: 1 wie in echt, darunter eine Zeitlupe. */
  step(dt: number, snow: number, aspect: number, pace: number): void {
    if (!this.sim) this.sim = new SnowSim(aspect, Math.floor(Math.random() * 1e9))
    this.sim.resize(aspect)
    this.sim.step(dt * pace)
    this.time += dt * pace
    this.pace = pace
    this.snow = snow
  }

  /** Nach dem Schnee beginnt der nächste frisch. */
  clear(): void {
    this.sim = null
    this.time = 0
  }

  /** Zeichnet die Flocken über das, was gerade das Ziel ist. */
  render(width: number, height: number, dpr: number, look: SnowLook): void {
    const { gl, ext, sim } = this
    if (!sim) return
    if (this.data.length < sim.count * SNOW_FLOATS) {
      this.data = new Float32Array(sim.count * SNOW_FLOATS)
    }
    const count = sim.pack(this.data, this.snow)
    if (count === 0) return
    gl.useProgram(this.flakes)
    const at = (name: string) => gl.getUniformLocation(this.flakes, name)
    gl.uniform2f(at('u_size'), width, height)
    gl.uniform1f(at('u_time'), this.time)
    gl.uniform1f(at('u_pace'), this.pace)
    gl.uniform1f(at('u_dpr'), dpr)
    gl.uniform3fv(at('u_flake'), look.flake)
    gl.uniform3fv(at('u_haze'), look.haze)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances)
    gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, count * SNOW_FLOATS), gl.DYNAMIC_DRAW)
    for (let i = 0; i < 2; i++) {
      gl.enableVertexAttribArray(1 + i)
      gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, SNOW_FLOATS * 4, i * 16)
      ext.vertexAttribDivisorANGLE(1 + i, 1)
    }
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    ext.drawArraysInstancedANGLE(gl.TRIANGLES, 0, 6, count)
    gl.disable(gl.BLEND)
    for (let i = 0; i < 2; i++) {
      ext.vertexAttribDivisorANGLE(1 + i, 0)
      gl.disableVertexAttribArray(1 + i)
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad)
  }

  dispose(): void {
    const gl = this.gl
    gl.deleteTexture(this.sky.texture)
    gl.deleteFramebuffer(this.sky.frame)
    gl.deleteBuffer(this.instances)
    gl.deleteProgram(this.blit)
    gl.deleteProgram(this.flakes)
  }
}
