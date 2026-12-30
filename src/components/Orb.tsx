import { useEffect, useRef } from 'react'

/*
 * Der wabernde Ring hinter dem Timer.
 *
 * Die Vorlage kam als fertige Komponente mit ogl und Mikrofon. Hier steht
 * das WebGL zu Fuß, wie beim Hintergrund — eine Bibliothek für einen
 * einzigen Vollbild-Shader wäre im Bündel teurer als der Shader selbst.
 * Getrieben wird der Ring vom Timer statt von der Stimme: eine Lern-App,
 * die beim Start nach dem Mikrofon fragt, verliert mehr, als ein
 * mitatmender Ring gewinnt.
 *
 * Der Shader ist bis auf die Mikrofon-Werte unverändert übernommen. Dazu
 * kommt nur der Riss, mit dem der Ring beim Verwerfen platzt; solange `tear`
 * unter null liegt, rührt er das Bild nicht an.
 *
 * Läuft die Zeit, spannt sich im Ring eine hauchdünne Seifenhaut. Ihre
 * Farben sind gerechnet, nicht gemalt: Je nach Dicke löscht der Film andere
 * Wellenlängen aus. Sie liegt über der Uhr und bleibt so blass, dass man die
 * Zahlen ohne Mühe liest.
 */

import { ORB_BASE, glslVec3 } from '../lib/orbColors'
import {
  SPRAY_SCALE,
  TEAR_ORIGIN,
  droplets,
  dropletPose,
  tearRadius,
  type Droplet,
} from '../lib/ringPop'
import { systemPrefersDark } from '../lib/theme'

export interface OrbProps {
  /** Ob der Ring zu sehen ist. */
  active: boolean
  /** Ob er sich dreht. Steht die Zeit, steht auch er. */
  running?: boolean
  /** Farbdrehung in Grad; 0 ist das Violett-Türkis der Vorlage. */
  hue?: number
  /**
   * Wie sehr der Rand wellt, 0 bis 1. Bei 0 ist der Ring ein Kreis —
   * bewegt ist dann nur noch das Licht darin, nicht seine Form.
   */
  wave?: number
  /**
   * Wie stark das Bild zusätzlich verzogen wird, 0 bis 1. In der
   * Vorlage hing das an der Lautstärke; schon wenig davon macht den
   * Rand zackig.
   */
  wobble?: number
  /** Wird das wahr, platzt der Ring; danach bleibt er weg, bis es falsch wird. */
  popping?: boolean
  className?: string
}

/** Umdrehungen: Bogenmaß je Sekunde. */
const SPIN = 0.34
/** Dauer eines Atemzugs in Sekunden — wie beim pulsierenden Ring. */
const BREATH = 3.4
/** So lange braucht die Seifenhaut zum Ein- und Ausblenden, in Sekunden. */
const FILM_FADE = 1.6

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

  uniform float iTime;
  uniform vec3 iResolution;
  uniform float hue;
  uniform float hover;
  uniform float rot;
  uniform float wave;
  uniform float hoverIntensity;
  uniform float tear;
  uniform float film;
  uniform float dark;
  varying vec2 vUv;

  vec3 rgb2yiq(vec3 c) {
    float y = dot(c, vec3(0.299, 0.587, 0.114));
    float i = dot(c, vec3(0.596, -0.274, -0.322));
    float q = dot(c, vec3(0.211, -0.523, 0.312));
    return vec3(y, i, q);
  }

  vec3 yiq2rgb(vec3 c) {
    float r = c.x + 0.956 * c.y + 0.621 * c.z;
    float g = c.x - 0.272 * c.y - 0.647 * c.z;
    float b = c.x - 1.106 * c.y + 1.703 * c.z;
    return vec3(r, g, b);
  }

  vec3 adjustHue(vec3 color, float hueDeg) {
    float hueRad = hueDeg * 3.14159265 / 180.0;
    vec3 yiq = rgb2yiq(color);
    float cosA = cos(hueRad);
    float sinA = sin(hueRad);
    float i = yiq.y * cosA - yiq.z * sinA;
    float q = yiq.y * sinA + yiq.z * cosA;
    yiq.y = i;
    yiq.z = q;
    return yiq2rgb(yiq);
  }

  vec3 hash33(vec3 p3) {
    p3 = fract(p3 * vec3(0.1031, 0.11369, 0.13787));
    p3 += dot(p3, p3.yxz + 19.19);
    return -1.0 + 2.0 * fract(vec3(
      p3.x + p3.y,
      p3.x + p3.z,
      p3.y + p3.z
    ) * p3.zyx);
  }

  float snoise3(vec3 p) {
    const float K1 = 0.333333333;
    const float K2 = 0.166666667;
    vec3 i = floor(p + (p.x + p.y + p.z) * K1);
    vec3 d0 = p - (i - (i.x + i.y + i.z) * K2);
    vec3 e = step(vec3(0.0), d0 - d0.yzx);
    vec3 i1 = e * (1.0 - e.zxy);
    vec3 i2 = 1.0 - e.zxy * (1.0 - e);
    vec3 d1 = d0 - (i1 - K2);
    vec3 d2 = d0 - (i2 - K1);
    vec3 d3 = d0 - 0.5;
    vec4 h = max(0.6 - vec4(
      dot(d0, d0),
      dot(d1, d1),
      dot(d2, d2),
      dot(d3, d3)
    ), 0.0);
    vec4 n = h * h * h * h * vec4(
      dot(d0, hash33(i)),
      dot(d1, hash33(i + i1)),
      dot(d2, hash33(i + i2)),
      dot(d3, hash33(i + 1.0))
    );
    return dot(vec4(31.316), n);
  }

  vec4 extractAlpha(vec3 colorIn) {
    float a = max(max(colorIn.r, colorIn.g), colorIn.b);
    return vec4(colorIn.rgb / (a + 1e-5), a);
  }

  const vec3 baseColor1 = ${glslVec3(ORB_BASE.violet)};
  const vec3 baseColor2 = ${glslVec3(ORB_BASE.cyan)};
  const vec3 baseColor3 = ${glslVec3(ORB_BASE.deep)};
  const float innerRadius = 0.6;
  const float noiseScale = 0.65;

  float light1(float intensity, float attenuation, float dist) {
    return intensity / (1.0 + dist * attenuation);
  }

  float light2(float intensity, float attenuation, float dist) {
    return intensity / (1.0 + dist * dist * attenuation);
  }

  vec4 draw(vec2 uv) {
    vec3 color1 = adjustHue(baseColor1, hue);
    vec3 color2 = adjustHue(baseColor2, hue);
    vec3 color3 = adjustHue(baseColor3, hue);

    float ang = atan(uv.y, uv.x);
    float len = length(uv);
    float invLen = len > 0.0 ? 1.0 / len : 0.0;

    // Bei wave = 0 bleibt n0 bei 0.5 stehen: Radius und Saum hängen
    // dann an keiner Stelle vom Rauschen ab, und der Ring ist ein
    // Kreis. Die Vorlage schaltet das Rauschen immer auf.
    float n0 = mix(0.5, snoise3(vec3(uv * noiseScale, iTime * 0.5)) * 0.5 + 0.5, wave);
    float r0 = mix(mix(innerRadius, 1.0, 0.4), mix(innerRadius, 1.0, 0.6), n0);
    float d0 = distance(uv, (r0 * invLen) * uv);
    float v0 = light1(1.0, 10.0, d0);
    v0 *= smoothstep(r0 * 1.05, r0, len);
    float cl = cos(ang + iTime * 2.0) * 0.5 + 0.5;

    float a = iTime * -1.0;
    vec2 pos = vec2(cos(a), sin(a)) * r0;
    float d = distance(uv, pos);
    float v1 = light2(1.5, 5.0, d);
    v1 *= light1(1.0, 50.0, d0);

    float v2 = smoothstep(1.0, mix(innerRadius, 1.0, n0 * 0.5), len);
    float v3 = smoothstep(innerRadius, mix(innerRadius, 1.0, 0.5), len);

    vec3 col = mix(color1, color2, cl);
    col = mix(color3, col, v0);
    col = (col + v1) * v2 * v3;
    col = clamp(col, 0.0, 1.0);

    return extractAlpha(col);
  }

  vec4 mainImage(vec2 fragCoord) {
    vec2 center = iResolution.xy * 0.5;
    float size = min(iResolution.x, iResolution.y);
    vec2 uv = (fragCoord - center) / size * 2.0;

    float angle = rot;
    float s = sin(angle);
    float c = cos(angle);
    uv = vec2(c * uv.x - s * uv.y, s * uv.x + c * uv.y);

    uv.x += hover * hoverIntensity * 0.1 * sin(uv.y * 10.0 + iTime);
    uv.y += hover * hoverIntensity * 0.1 * sin(uv.x * 10.0 + iTime);

    return draw(uv);
  }

  // Die Seifenhaut im Ring, vormultipliziert. Auf dunklem Grund ist sie fast
  // nur zusätzliches Licht, sonst sähe sie aus wie eine trübe Scheibe; auf
  // hellem ginge Licht unter, dort tönt sie stattdessen.
  vec4 soapFilm(vec2 p) {
    vec2 q = p / 0.8;
    float rr = length(q);
    if (rr >= 1.0) return vec4(0.0);
    float z = sqrt(1.0 - rr * rr);
    float t = iTime;

    // Dicke in Nanometern: unten dicker, weil die Haut abläuft, dazu
    // weite, langsame Schlieren, die sich ineinander ziehen.
    vec2 w = q + 0.35 * vec2(
      snoise3(vec3(q * 0.6, t * 0.08)),
      snoise3(vec3(q * 0.6 + 7.3, t * 0.08))
    );
    float d = 330.0 - 80.0 * q.y
      + 75.0 * snoise3(vec3(w * 0.75 + vec2(0.0, -t * 0.03), t * 0.05))
      + 22.0 * snoise3(vec3(w.x * 0.9, w.y * 2.6, t * 0.07 + 3.0));

    float cosT = sqrt(1.0 - (rr * rr) / (1.33 * 1.33));
    vec3 phase = 4.0 * 3.14159265 * 1.33 * d * cosT / vec3(650.0, 532.0, 450.0);
    vec3 light = 0.5 - 0.5 * cos(phase);
    // Perlmutt statt Regenbogen: ein kühler Grundton, die Farben nur darin.
    light = light * vec3(0.75, 0.62, 0.72) + vec3(0.12, 0.16, 0.34);

    // In der Mitte fast durchsichtig, zum Rand hin spiegelt sie mehr.
    float a = 0.068 + 0.16 * pow(1.0 - z, 1.4);

    // Ein weicher Lichtbogen oben links, ein schwächerer gegenüber.
    vec2 dir = q / max(rr, 0.001);
    float arc = exp(-pow((rr - 0.8) / 0.06, 2.0));
    float side = dot(dir, vec2(-0.64, 0.768));
    float shine = arc * (0.08 * pow(max(side, 0.0), 10.0) + 0.03 * pow(max(-side, 0.0), 14.0));

    float soft = 1.0 - smoothstep(0.9, 1.0, rr);
    vec4 glow = vec4(light * a + shine, a * 0.12 + shine);
    vec4 wash = vec4(light * a * 1.1 + shine, a * 1.1 + shine);
    return mix(wash, glow, dark) * soft;
  }

  void main() {
    vec2 fragCoord = vUv * iResolution.xy;
    vec4 col = mainImage(fragCoord);

    // Die Haut liegt hinter dem Leuchten des Rings, der bleibt, wie er ist.
    vec4 skin = vec4(0.0);
    if (film > 0.0) skin = soapFilm(vUv * 2.0 - 1.0) * film * (1.0 - col.a);

    // Der Riss: ein wachsendes Loch mit unruhiger Kante. Auf der Kante
    // staut sich die Haut und leuchtet kurz heller, davor ist der Ring
    // noch genau so, wie er war.
    if (tear >= 0.0) {
      vec2 p = vUv * 2.0 - 1.0;
      float edge = distance(p, vec2(${TEAR_ORIGIN.map((v) => v.toFixed(4)).join(', ')})) - tear
        + snoise3(vec3(p * 3.5, 1.7)) * 0.06 + snoise3(vec3(p * 10.0, 4.2)) * 0.03;
      float rim = exp(-max(edge, 0.0) / 0.06);
      col.rgb = mix(col.rgb, vec3(1.0), rim * 0.4);
      float left = smoothstep(0.0, 0.03, edge);
      col.a = min(col.a * (1.0 + 1.5 * rim), 1.0) * left;
      skin *= (1.0 + 1.5 * rim) * left;
    }

    gl_FragColor = vec4(col.rgb * col.a, col.a) + skin;
  }
`

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  return shader
}

function isDark(): boolean {
  const choice = document.documentElement.getAttribute('data-theme')
  return choice ? choice === 'dark' : systemPrefersDark()
}

/** Ein Tropfen mit der Farbe, die der Ring an seiner Stelle hatte. */
interface ColoredDrop {
  drop: Droplet
  rgb: string
}

export function Orb({
  active,
  running = false,
  hue = 0,
  wave = 0,
  wobble = 0,
  popping = false,
  className,
}: OrbProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sprayRef = useRef<HTMLCanvasElement>(null)
  // Die Schleife liest die Werte von hier, damit ein Klick auf Pause nie
  // das WebGL-Programm neu baut.
  const props = useRef({ active, running, hue, wave, wobble, popping })
  props.current = { active, running, hue, wave, wobble, popping }
  /** Weckt die Schleife, wenn sie steht und sich etwas geändert hat. */
  const wake = useRef<(() => void) | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    // Der Ring liegt auf der Karte, also braucht die Fläche daneben
    // Durchblick. Vormultipliziert, weil der Shader so ausgibt.
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true })
    if (!gl) return

    const program = gl.createProgram()
    const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX)
    const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT)
    if (!program || !vertex || !fragment) return
    gl.attachShader(program, vertex)
    gl.attachShader(program, fragment)
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return
    gl.useProgram(program)

    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    )
    const position = gl.getAttribLocation(program, 'position')
    gl.enableVertexAttribArray(position)
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)

    const uniform = (name: string) => gl.getUniformLocation(program, name)
    const u = {
      time: uniform('iTime'),
      resolution: uniform('iResolution'),
      hue: uniform('hue'),
      hover: uniform('hover'),
      rot: uniform('rot'),
      wave: uniform('wave'),
      intensity: uniform('hoverIntensity'),
      tear: uniform('tear'),
      film: uniform('film'),
      dark: uniform('dark'),
    }
    gl.clearColor(0, 0, 0, 0)

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const width = Math.max(1, Math.round(canvas.clientWidth * dpr))
      const height = Math.max(1, Math.round(canvas.clientHeight * dpr))
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
      }
      gl.viewport(0, 0, width, height)
    }

    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    let elapsed = 0
    let turned = 0
    let last: number | null = null
    let frame = 0
    let looping = false

    /** Steht das Bild, läuft keine Schleife — ein Standbild kostet nichts. */
    const frozen = () => {
      const p = props.current
      return still || !p.active || !p.running || document.hidden
    }

    /** Wann der Ring aufgerissen ist, null solange er heil ist. */
    let popStart: number | null = null
    /** Wie weit die Seifenhaut eingeblendet ist, 0 bis 1. */
    let film = 0
    let drops: ColoredDrop[] = []

    /** Nur bei laufender Zeit; Pause und Ende blenden sie wieder aus. */
    const filmTarget = () => (props.current.active && props.current.running ? 1 : 0)

    /** Liest gleich nach dem Zeichnen ab, welche Farbe der Ring wo hat. */
    const colorDrops = (): ColoredDrop[] => {
      const { width, height } = canvas
      const pixels = new Uint8Array(width * height * 4)
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      return droplets().map((drop) => {
        const px = Math.min(width - 1, Math.max(0, Math.round((drop.x * 0.5 + 0.5) * width)))
        const py = Math.min(height - 1, Math.max(0, Math.round((drop.y * 0.5 + 0.5) * height)))
        const at = (py * width + px) * 4
        const alpha = Math.max(1, pixels[at + 3] ?? 0) / 255
        // Vormultipliziert zurückgerechnet und etwas aufgehellt: ein Tropfen glänzt.
        const channel = (i: number) =>
          Math.round(Math.min(255, (pixels[at + i] ?? 0) / alpha) * 0.72 + 255 * 0.28)
        return { drop, rgb: `${channel(0)}, ${channel(1)}, ${channel(2)}` }
      })
    }

    const drawSpray = (seconds: number) => {
      const spray = sprayRef.current
      const pen = spray?.getContext('2d')
      if (!spray || !pen) return
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const side = Math.max(1, Math.round(spray.clientWidth * dpr))
      if (spray.width !== side) spray.width = spray.height = side
      pen.clearRect(0, 0, side, side)
      for (const { drop, rgb } of drops) {
        const pose = dropletPose(drop, seconds)
        if (!pose) continue
        pen.beginPath()
        pen.arc(
          (pose.x / SPRAY_SCALE + 1) * 0.5 * side,
          (1 - pose.y / SPRAY_SCALE) * 0.5 * side,
          Math.max(0.5, pose.size * dpr),
          0,
          Math.PI * 2,
        )
        pen.fillStyle = `rgba(${rgb}, ${pose.alpha.toFixed(3)})`
        pen.fill()
      }
    }

    const draw = (now: number) => {
      const p = props.current
      // Zeit und Drehung laufen nur mit; in der Pause steht das Bild,
      // statt weiterzuwabern.
      const dt = last === null ? 0 : Math.min((now - last) / 1000, 0.1)
      if (!frozen()) {
        elapsed += dt
        turned += dt * SPIN
      }
      last = now

      // Im Platzen reißt die Haut mit dem Ring; danach fängt sie bei null an.
      if (popStart !== null && !p.popping) film = 0
      else if (!p.popping) {
        const step = still ? 1 : dt / FILM_FADE
        const target = filmTarget()
        film = target > film ? Math.min(target, film + step) : Math.max(target, film - step)
      }

      resize()
      // Statt der Lautstärke atmet er: ein langsamer Zyklus, ungleich zur
      // Drehung, damit sich beides nicht zu einem Takt verhakt.
      const breath = 0.5 + 0.5 * Math.sin((elapsed * Math.PI * 2) / BREATH)
      gl.uniform1f(u.time, elapsed)
      gl.uniform3f(u.resolution, canvas.width, canvas.height, canvas.width / canvas.height)
      gl.uniform1f(u.hue, p.hue)
      gl.uniform1f(u.hover, 1)
      gl.uniform1f(u.rot, turned)
      gl.uniform1f(u.wave, p.wave)
      gl.uniform1f(u.intensity, p.wobble * (0.55 + 0.45 * breath))
      gl.uniform1f(u.film, film * film * (3 - 2 * film))
      gl.uniform1f(u.dark, isDark() ? 1 : 0)
      const paint = (tear: number) => {
        gl.uniform1f(u.tear, tear)
        gl.clear(gl.COLOR_BUFFER_BIT)
        gl.drawArrays(gl.TRIANGLES, 0, 6)
      }
      if (!p.popping) {
        popStart = null
        paint(-1)
        return
      }
      if (popStart === null) {
        popStart = now
        paint(-1)
        drops = colorDrops()
      }
      const seconds = (now - popStart) / 1000
      paint(tearRadius(seconds))
      drawSpray(seconds)
    }

    const loop = (now: number) => {
      draw(now)
      const fading = film !== filmTarget() && !document.hidden
      if (frozen() && !fading && !props.current.popping) {
        looping = false
        last = null
        return
      }
      frame = requestAnimationFrame(loop)
    }

    const start = () => {
      if (looping) return
      looping = true
      frame = requestAnimationFrame(loop)
    }
    wake.current = start
    start()

    const onVisibility = () => {
      if (!document.hidden) start()
    }
    document.addEventListener('visibilitychange', onVisibility)

    // Ohne Schleife muss das Standbild bei jeder Größenänderung neu.
    const observer = new ResizeObserver(() => start())
    observer.observe(canvas)

    return () => {
      wake.current = null
      cancelAnimationFrame(frame)
      observer.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      gl.deleteBuffer(buffer)
      gl.deleteProgram(program)
    }
  }, [])

  // Start, Pause oder eine andere Farbe müssen das Standbild neu zeichnen.
  useEffect(() => {
    wake.current?.()
  }, [active, running, hue, wave, wobble, popping])

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className={className}
        style={{ display: 'block', width: '100%', height: '100%' }}
      />
      {popping ? (
        <canvas
          ref={sprayRef}
          aria-hidden="true"
          className="orb__spray"
          style={{ width: `${SPRAY_SCALE * 100}%` }}
        />
      ) : null}
    </>
  )
}
