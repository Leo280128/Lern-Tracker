import { compileShader } from './webgl'
import { RainSim, type Drop } from './raindrops'

/*
 * Die nasse Fensterscheibe vor dem Himmel.
 *
 * Man steht drinnen vor der trockenen Seite und schaut hinaus; aller Regen
 * sitzt außen, auf der abgewandten Seite. Darum gibt es keine Glanzlichter
 * und keine Schatten von Tropfen, die sich einem entgegenwölben, sondern nur
 * Licht, das von draußen hindurchkommt. In drei Schichten:
 *
 *  1. Der Himmel, einmal gerechnet und als Bild abgelegt.
 *  2. Die Scheibe: klares Glas. Das Auge ist auf das Glas scharf gestellt,
 *     die Landschaft dahinter liegt außerhalb der Schärfe.
 *  3. Die Tropfen, jeder als Körper aus Wasser. Für jeden Bildpunkt wird der
 *     Blick an der gewölbten Oberfläche nach dem Brechungsgesetz geknickt.
 *     Daraus folgt der Rest von selbst: Die Welt steht im Tropfen auf dem
 *     Kopf. Nahe am Horizont ist er oben dunkel vom Boden und unten hell vom
 *     Himmel; hoch oben im Fenster sieht er nur Himmel und bleibt blass.
 *
 * Weil der Himmel nur noch einmal und in kleiner Auflösung gerechnet wird,
 * kostet das trotz doppelter Schärfe nicht mehr als vorher.
 */

/** Ein Bildpunkt der Simulation sind zwei auf dem Schirm. */
const SIM_SCALE = 0.5
/** Eine unscharfe Landschaft braucht kaum Bildpunkte. */
const BLUR_WIDTH = 240
/** Was die Tropfen sehen: waagerecht fast eins, senkrecht mit klarem Horizont. */
const ENV_WIDTH = 6
const ENV_HEIGHT = 48
/** Je Tropfen: Lage, Form und zwei Buckel, zu vier Zahlen. */
const FLOATS = 16
/** So lange war die Scheibe schon nass, wenn man hinsieht. */
const WARM_SECONDS = 70
/** Das Vorwässern darf je Bild so viele Millisekunden kosten. */
const WARM_BUDGET = 9

const QUAD_VERTEX = `
  attribute vec2 position;
  varying vec2 vUv;
  void main() {
    vUv = position * 0.5 + 0.5;
    gl_Position = vec4(position, 0.0, 1.0);
  }
`

const BLUR_FRAGMENT = `
  precision highp float;
  uniform sampler2D u_image;
  uniform vec2 u_step;
  varying vec2 vUv;
  void main() {
    vec3 sum = vec3(0.0);
    float total = 0.0;
    for (int i = -6; i <= 6; i++) {
      float x = float(i);
      float w = exp(-x * x / 14.0);
      sum += texture2D(u_image, vUv + u_step * x * 1.5).rgb * w;
      total += w;
    }
    gl_FragColor = vec4(sum / total, 1.0);
  }
`

const GLASS_FRAGMENT = `
  precision highp float;
  uniform sampler2D u_sky;
  uniform sampler2D u_blur;
  uniform float u_wet;
  varying vec2 vUv;
  void main() {
    vec3 color = mix(texture2D(u_sky, vUv).rgb, texture2D(u_blur, vUv).rgb, u_wet);
    gl_FragColor = vec4(color, 1.0);
  }
`

const DROP_VERTEX = `
  attribute vec2 position;
  attribute vec4 a_place;
  attribute vec4 a_shape;
  attribute vec4 a_lobe1;
  attribute vec4 a_lobe2;
  uniform vec2 u_sim;
  varying vec2 vP;
  varying vec2 vUv;
  varying vec4 vShape;
  varying vec4 vLobe1;
  varying vec4 vLobe2;
  varying float vBody;
  void main() {
    // y zeigt hier nach oben, in der Simulation nach unten.
    vP = position * a_place.w * vec2(1.0, a_shape.y);
    vec2 at = (vec2(a_place.x, u_sim.y - a_place.y) + vP) / u_sim;
    vUv = at;
    vShape = a_shape;
    vLobe1 = a_lobe1;
    vLobe2 = a_lobe2;
    vBody = a_place.z;
    gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0);
  }
`

const DROP_FRAGMENT = `
  precision highp float;
  uniform sampler2D u_env;
  uniform vec3 u_glow;
  uniform float u_pixels;
  uniform float u_wet;
  uniform float u_aspect;
  varying vec2 vP;
  varying vec2 vUv;
  // Zufall, Streckung, Fahrt (0 bis 1), Radius
  varying vec4 vShape;
  varying vec4 vLobe1;
  varying vec4 vLobe2;
  varying float vBody;

  // Zwei Körper, die ineinander übergehen: Dazwischen entsteht ein Hals.
  float join(float a, float b) {
    float k = 0.6;
    float h = max(k - abs(a - b), 0.0) / k;
    return max(a, b) + h * h * k * 0.25;
  }

  // Der Tropfen als Feld: 1 in der Mitte, 0 am Umriss, darunter außen.
  float field(vec2 p) {
    float R = vShape.w;
    // Länger heißt auch schmaler, das Wasser bleibt dasselbe.
    p *= vec2(sqrt(vShape.y), 1.0 / vShape.y);
    // Buckel liegen, wo der verschluckte Tropfen lag; verformt wird nur der Körper.
    vec2 whole = p;
    p -= vec2(vLobe1.w, vLobe2.w);

    // Die Kontaktlinie hängt an der Rauigkeit des Glases. Ein haftender
    // Tropfen ist darum schief, gebogen, oben schmaler, mit ungleichem Rand;
    // winzige und laufende zieht die Oberflächenspannung glatt.
    float s = vShape.x * 6.2832;
    float stuck = smoothstep(0.9, 3.6, R) * (1.0 - min(1.0, vShape.z * 5.0));
    float lean = 0.42 * sin(s * 3.0) * stuck;
    p = vec2(cos(lean) * p.x - sin(lean) * p.y, sin(lean) * p.x + cos(lean) * p.y);
    p.x += 0.3 * sin(s * 9.0) * stuck * (p.y * p.y / R - 0.35 * R);
    // Lange Tropfen enden rund, nicht spitz; ein Läufer weniger, sonst wird
    // er unten platt.
    float along = p.y * p.y / (R * R);
    p.x /= 1.0 + (1.0 - 0.6 * vShape.z) * min(1.0, vShape.y - 1.0) * along / (1.0 + along);
    // Ein Läufer ist vorn dick und läuft oben in seinen Faden aus.
    float up = smoothstep(-0.2, 1.25, p.y / R);
    p.x /= 1.0 - 0.5 * vShape.z * up * up;
    p.x += 0.16 * R * vShape.z * sin(vP.y / R * 1.3 + s * 5.0) * up;
    p.x /= 1.0 - (0.08 * vShape.z + 0.34 * stuck * (0.5 + 0.5 * sin(s * 7.0)))
      * smoothstep(-0.9, 1.3, p.y / R);

    vec2 q = p / vBody;
    float d2 = dot(q, q);
    vec2 u = q * min(1.0, 1.15 / sqrt(d2 + 0.0001));
    vec2 u2 = vec2(u.x * u.x - u.y * u.y, 2.0 * u.x * u.y);
    vec2 u3 = vec2(u2.x * u.x - u2.y * u.y, u2.x * u.y + u2.y * u.x);
    vec2 u5 = vec2(u3.x * u2.x - u3.y * u2.y, u3.x * u2.y + u3.y * u2.x);
    float m = 1.0 + stuck * (
      0.06 * dot(u2, vec2(cos(s * 5.0), sin(s * 5.0)))
      + 0.05 * dot(u3, vec2(cos(s * 11.0), sin(s * 11.0)))
      + 0.014 * dot(u5, vec2(cos(s * 17.0), sin(s * 17.0))));
    float f = 1.0 - d2 / (m * m);
    if (vLobe1.z > 0.0) {
      vec2 a = whole - vLobe1.xy;
      f = join(f, (1.0 - dot(a, a) / (vLobe1.z * vLobe1.z)) * vLobe1.z / vBody);
    }
    if (vLobe2.z > 0.0) {
      vec2 b = whole - vLobe2.xy;
      f = join(f, (1.0 - dot(b, b) / (vLobe2.z * vLobe2.z)) * vLobe2.z / vBody);
    }
    return f;
  }

  // Die Welt draußen, auch dort, wo das Fenster sie nicht zeigt. In einem
  // Tropfen erkennt man keine Wolken mehr, nur noch: unten Land, oben Himmel.
  vec3 world(vec2 at) {
    vec3 color = texture2D(u_env, vec2(at.x, clamp(at.y, 0.03, 0.97))).rgb;
    // Ein bedeckter Himmel ist im Zenit am hellsten, darum leuchten Tropfen
    // unten; vor den Füßen wird der Boden dunkler.
    color *= 1.0 + 0.32 * smoothstep(0.25, 1.2, at.y);
    return color * mix(1.0, 0.36, smoothstep(0.13, -0.12, at.y));
  }

  void main() {
    float R = vShape.w;
    float e = 0.05 * vBody;
    float f = field(vP);
    vec2 grad = vec2(field(vP + vec2(e, 0.0)) - f, field(vP + vec2(0.0, e)) - f) / e;
    float steep = max(length(grad), 0.5 / vBody);
    // Abstand zum Umriss, positiv innen.
    float edge = f / steep;
    float cover = clamp(edge * u_pixels + 0.5, 0.0, 1.0);

    if (cover <= 0.0) {
      gl_FragColor = vec4(0.0);
      return;
    }

    // Die Oberfläche als Höhe h = H · (1 − (1 − f)^k) über dem Glas. Wasser
    // steht am Rand mit gut 40 Grad; die schmale Seite gibt die Höhe vor,
    // lange Tropfen sind darum in der Mitte flach. Große drückt ihr Gewicht
    // platt (k), und unten staut es sich etwas steiler.
    float k = mix(1.12, mix(1.7, 1.22, min(1.0, vShape.z * 3.0)), smoothstep(1.5, 6.0, R));
    float H = vBody / sqrt(vShape.y) * 0.92 / (2.0 * k);
    vec2 slope = -grad * H * k * pow(clamp(1.0 - f, 0.001, 1.0), k - 1.0);
    float rise = length(slope);
    slope *= (1.0 - 0.14 * slope.y / (rise + 0.2)) / sqrt(1.0 + rise * rise * 0.35);
    vec3 n = normalize(vec3(slope, 1.0));
    vec2 tilt = n.xy;
    float sinA = length(tilt);
    float cosA = n.z;

    // Der Tropfen ist ein Fischauge um die Stelle, an der er sitzt.
    vec2 eye = vUv;
    vec2 wide = vec2(1.5 / u_aspect, 2.2);

    // Aus Wasser in Luft: Der Blick knickt vom Lot weg. Ab 48,6 Grad kommt
    // nichts mehr hindurch.
    float sinT = 1.333 * sinA;
    float pass = 0.0;
    vec3 seen = vec3(0.0);
    if (sinT < 1.0) {
      float cosT = sqrt(1.0 - sinT * sinT);
      float rs = (1.333 * cosA - cosT) / (1.333 * cosA + cosT);
      float rp = (cosA - 1.333 * cosT) / (cosA + 1.333 * cosT);
      pass = 1.0 - 0.5 * (rs * rs + rp * rp);
      vec3 ray = refract(vec3(0.0, 0.0, 1.0), -n, 1.333);
      vec2 bend = ray.xy * wide;
      // Blau wird stärker gebrochen als Rot.
      seen.r = world(eye + bend * 0.982).r;
      seen.g = world(eye + bend).g;
      seen.b = world(eye + bend * 1.022).b;
      // Die hellste Stelle der Wolkendecke, dort, wo die Sonne steht.
      vec2 toSun = (ray.xy - vec2(0.1, 0.3)) * vec2(1.0, 1.5);
      seen += u_glow * exp(-dot(toSun, toSun) * 60.0);
    }
    // Totalreflexion: Das Licht prallt innen ab und kommt von der anderen
    // Seite des Tropfens, geschwächt. Unten ist das ein Rest Himmel, oben
    // der Boden; darum ist der Rand nie überall gleich dunkel.
    vec3 inner = world(eye - tilt * wide * vec2(1.0, 0.9)) * 0.55;
    vec3 color = mix(inner, seen, pass);

    float a = cover * u_wet;
    gl_FragColor = vec4(min(color, 1.0) * a, a);
  }
`

function link(
  gl: WebGLRenderingContext,
  vertexSource: string,
  fragmentSource: string,
  attributes: string[],
): WebGLProgram | null {
  const program = gl.createProgram()
  const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexSource)
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource)
  if (!program || !vertex || !fragment) return null
  gl.attachShader(program, vertex)
  gl.attachShader(program, fragment)
  attributes.forEach((name, index) => gl.bindAttribLocation(program, index, name))
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    if (!gl.isContextLost()) console.warn('Regenscheibe:', gl.getProgramInfoLog(program))
    return null
  }
  return program
}

interface Target {
  texture: WebGLTexture | null
  frame: WebGLFramebuffer | null
  width: number
  height: number
}

/** Schreibt einen Tropfen in das Feld für die Grafikkarte. */
export function packDrop(out: Float32Array, at: number, drop: Drop): void {
  const [a, b] = drop.lobes
  const body = drop.body.r
  let reach = Math.hypot(drop.body.x, drop.body.y) + body
  for (const lobe of drop.lobes) reach = Math.max(reach, Math.hypot(lobe.x, lobe.y) + lobe.r)
  // Der Shader streckt den ganzen Umriss; die Lagen sind es schon.
  const flat = -1 / drop.sy
  const wide = Math.sqrt(drop.sy)
  out[at] = drop.x
  out[at + 1] = drop.y
  out[at + 2] = body
  // Luft für den unregelmäßigen Umriss und die weiche Kante.
  out[at + 3] = reach * 1.45 + 0.6
  out[at + 4] = drop.seed
  out[at + 5] = drop.sy
  out[at + 6] = Math.min(1, drop.v / 110)
  out[at + 7] = drop.r
  out[at + 8] = a ? a.x * wide : 0
  out[at + 9] = a ? a.y * flat : 0
  out[at + 10] = a ? a.r : 0
  out[at + 11] = drop.body.x * wide
  out[at + 12] = b ? b.x * wide : 0
  out[at + 13] = b ? b.y * flat : 0
  out[at + 14] = b ? b.r : 0
  out[at + 15] = drop.body.y * flat
}

export interface GlassLook {
  /** Wie nass es ist, 0 bis 1; blendet die ganze Scheibe ein und aus. */
  wet: number
  /** Licht der hellsten Stelle am Himmel. */
  glow: [number, number, number]
}

export class RainGlass {
  private sim: RainSim | null = null
  private warmed = 0
  private data = new Float32Array(0)
  private sky: Target
  private blurA: Target
  private blurB: Target
  private env: Target
  private instances: WebGLBuffer | null

  private constructor(
    private gl: WebGLRenderingContext,
    private quad: WebGLBuffer,
    private ext: ANGLE_instanced_arrays,
    private blurProgram: WebGLProgram,
    private glassProgram: WebGLProgram,
    private dropProgram: WebGLProgram,
  ) {
    this.sky = this.target()
    this.blurA = this.target()
    this.blurB = this.target()
    this.env = this.target()
    this.instances = gl.createBuffer()
  }

  /** `quad` hält zwei Dreiecke von -1 bis 1. Ohne Unterstützung: null. */
  static create(gl: WebGLRenderingContext, quad: WebGLBuffer): RainGlass | null {
    const ext = gl.getExtension('ANGLE_instanced_arrays')
    if (!ext) return null
    const blur = link(gl, QUAD_VERTEX, BLUR_FRAGMENT, ['position'])
    const glass = link(gl, QUAD_VERTEX, GLASS_FRAGMENT, ['position'])
    const drops = link(gl, DROP_VERTEX, DROP_FRAGMENT, [
      'position',
      'a_place',
      'a_shape',
      'a_lobe1',
      'a_lobe2',
    ])
    if (!blur || !glass || !drops) return null
    return new RainGlass(gl, quad, ext, blur, glass, drops)
  }

  private texture(): WebGLTexture | null {
    const gl = this.gl
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    return texture
  }

  private target(): Target {
    return { texture: this.texture(), frame: this.gl.createFramebuffer(), width: 0, height: 0 }
  }

  private into(target: Target, width: number, height: number): void {
    const gl = this.gl
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame)
    if (target.width !== width || target.height !== height) {
      target.width = width
      target.height = height
      gl.bindTexture(gl.TEXTURE_2D, target.texture)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        target.texture,
        0,
      )
    }
    gl.viewport(0, 0, width, height)
  }

  /** Danach zeichnet der Himmel in seine Ablage statt auf den Schirm. */
  beginSky(width: number, height: number): void {
    this.into(this.sky, width, height)
  }

  /**
   * Lässt es regnen. Maße in CSS-Bildpunkten.
   *
   * Eine neue Scheibe wird erst vorgewässert, mit der Stärke `target`, auf die
   * der Regen zuläuft. Das verteilt sich über mehrere Bilder, damit nichts
   * hakt; `atOnce` erledigt es sofort, für ein Standbild. Zurück kommt, ob
   * die Scheibe nass genug ist, um sie zu zeigen.
   */
  step(
    dt: number,
    rain: number,
    width: number,
    height: number,
    target: number,
    atOnce: boolean,
  ): boolean {
    const w = Math.max(8, Math.round(width * SIM_SCALE))
    const h = Math.max(8, Math.round(height * SIM_SCALE))
    if (!this.sim) {
      this.sim = new RainSim(w, h, Math.floor(Math.random() * 1e9))
      this.warmed = 0
    }
    this.sim.resize(w, h)
    if (this.warmed < WARM_SECONDS) {
      const begin = performance.now()
      // Kommen die Bilder selten, darf jedes mehr tun.
      const budget = Math.max(WARM_BUDGET, dt * 300)
      while (this.warmed < WARM_SECONDS && (atOnce || performance.now() - begin < budget)) {
        this.sim.step(0.1, target)
        this.warmed += 0.1
      }
      return this.warmed >= WARM_SECONDS
    }
    this.sim.step(dt, rain)
    return true
  }

  /** Ohne Regen beginnt die nächste Scheibe frisch. */
  dry(): void {
    this.sim = null
  }

  private use(program: WebGLProgram, textures: [string, WebGLTexture | null][]) {
    const gl = this.gl
    gl.useProgram(program)
    textures.forEach(([name, texture], unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit)
      gl.bindTexture(gl.TEXTURE_2D, texture)
      gl.uniform1i(gl.getUniformLocation(program, name), unit)
    })
    gl.activeTexture(gl.TEXTURE0)
    return (name: string) => gl.getUniformLocation(program, name)
  }

  /** Zeichnet Scheibe und Tropfen über den abgelegten Himmel auf den Schirm. */
  render(width: number, height: number, look: GlassLook): void {
    const { gl, sim, ext } = this
    if (!sim) return
    gl.activeTexture(gl.TEXTURE0)

    // Die Landschaft außerhalb der Schärfe: waagerecht und senkrecht verwischt.
    const bw = BLUR_WIDTH
    const bh = Math.max(8, Math.round((bw * height) / width))
    this.into(this.blurA, bw, bh)
    let at = this.use(this.blurProgram, [['u_image', this.sky.texture]])
    gl.uniform2f(at('u_step'), 1 / bw, 0)
    gl.drawArrays(gl.TRIANGLES, 0, 6)
    this.into(this.blurB, bw, bh)
    at = this.use(this.blurProgram, [['u_image', this.blurA.texture]])
    gl.uniform2f(at('u_step'), 0, 1 / bh)
    gl.drawArrays(gl.TRIANGLES, 0, 6)
    this.into(this.env, ENV_WIDTH, ENV_HEIGHT)
    at = this.use(this.blurProgram, [['u_image', this.blurB.texture]])
    gl.uniform2f(at('u_step'), 0.08, 0)
    gl.drawArrays(gl.TRIANGLES, 0, 6)

    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, width, height)

    at = this.use(this.glassProgram, [
      ['u_sky', this.sky.texture],
      ['u_blur', this.blurB.texture],
    ])
    gl.uniform1f(at('u_wet'), look.wet)
    gl.drawArrays(gl.TRIANGLES, 0, 6)

    // Kleine zuerst, damit ein größerer Tropfen über ihnen liegt.
    const drops = sim.drops.slice().sort((a, b) => a.r - b.r)
    if (drops.length === 0) return
    if (this.data.length < drops.length * FLOATS) {
      this.data = new Float32Array(Math.ceil(drops.length * 1.3) * FLOATS)
    }
    drops.forEach((drop, index) => packDrop(this.data, index * FLOATS, drop))

    at = this.use(this.dropProgram, [['u_env', this.env.texture]])
    gl.uniform2f(at('u_sim'), sim.width, sim.height)
    gl.uniform1f(at('u_pixels'), width / sim.width)
    gl.uniform1f(at('u_aspect'), width / height)
    gl.uniform3fv(at('u_glow'), look.glow)
    gl.uniform1f(at('u_wet'), look.wet)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances)
    gl.bufferData(
      gl.ARRAY_BUFFER,
      this.data.subarray(0, drops.length * FLOATS),
      gl.DYNAMIC_DRAW,
    )
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(1 + i)
      gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, FLOATS * 4, i * 16)
      ext.vertexAttribDivisorANGLE(1 + i, 1)
    }
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    ext.drawArraysInstancedANGLE(gl.TRIANGLES, 0, 6, drops.length)
    gl.disable(gl.BLEND)
    for (let i = 0; i < 4; i++) {
      ext.vertexAttribDivisorANGLE(1 + i, 0)
      gl.disableVertexAttribArray(1 + i)
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad)
  }

  dispose(): void {
    const gl = this.gl
    for (const target of [this.sky, this.blurA, this.blurB, this.env]) {
      gl.deleteTexture(target.texture)
      gl.deleteFramebuffer(target.frame)
    }
    gl.deleteBuffer(this.instances)
    gl.deleteProgram(this.blurProgram)
    gl.deleteProgram(this.glassProgram)
    gl.deleteProgram(this.dropProgram)
  }
}
