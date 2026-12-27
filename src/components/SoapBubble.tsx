import { useEffect, useRef } from 'react'
import {
  BUBBLE_R,
  POP_AT_MS,
  POP_TOTAL_MS,
  TEAR_ORIGIN,
  droplets,
  dropletPose,
  filmFade,
  tearAngle,
} from '../lib/popBubble'
import { systemPrefersDark } from '../lib/theme'

/*
 * Eine Seifenblase, die platzt: beim Verwerfen des Timers.
 *
 * Der Film wird nicht gemalt, sondern gerechnet. Je Bildpunkt kennt der
 * Shader die Kugel (Normale, Blickwinkel), eine Filmdicke aus Verlauf und
 * wanderndem Rauschen und daraus je Farbkanal die Dünnschicht-Interferenz,
 * `0,5 − 0,5·cos(4π·n·d·cosθ / λ)`. Das gibt von selbst die Bänder aus
 * Magenta, Grün, Gold und Blau, die zum Rand hin kräftiger werden, weil der
 * Film dort mehr spiegelt (Fresnel). Dazu der Fensterreflex.
 *
 * Beim Platzen läuft ein Riss von einem Punkt aus über die Kugel; davor ist
 * Haut, dahinter nichts, auf der Kante ein heller Wulst. Die Tröpfchen, die
 * er losreißt, sind eine eigene 2D-Leinwand darüber: ein paar Hundert
 * Kreise im Shader wären auf dem iPad zu teuer.
 */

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

  uniform vec2 uRes;
  uniform float uT;
  uniform float uFade;
  uniform float uTear;
  uniform float uDark;
  uniform vec3 uOrigin;
  varying vec2 vUv;

  const float R = ${BUBBLE_R.toFixed(3)};
  const float PI = 3.14159265;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    vec2 q = p / R;
    float r2 = dot(q, q);
    float rr = sqrt(r2);
    float aa = 3.0 / (uRes.y * R);
    float inside = 1.0 - smoothstep(1.0 - aa, 1.0, rr);
    if (inside <= 0.0) {
      gl_FragColor = vec4(0.0);
      return;
    }

    float z = sqrt(max(1.0 - r2, 0.0));
    vec3 n = vec3(q, z);

    // Der Riss: Winkel auf der Kugel vom Rissbeginn aus. Wo der Winkel
    // kleiner ist als der Rissradius, ist die Haut weg.
    float ang = acos(clamp(dot(n, uOrigin), -1.0, 1.0));
    float wob = (vnoise(q * 7.0 + 3.0) - 0.5) * 0.05 + (vnoise(q * 21.0) - 0.5) * 0.016;
    float edge = ang - uTear + wob;
    float torn = step(0.0, uTear);
    float film = mix(1.0, smoothstep(0.0, 0.014, edge), torn);

    // Filmdicke in Nanometern: unten dicker (die Haut läuft ab), dazu
    // wandernde Wirbel. Vor dem Riss staut sie sich an der Kante.
    float s1 = sin(q.x * 3.1 + uT * 0.9 + 1.8 * sin(q.y * 2.2 - uT * 0.6));
    float s2 = sin(q.y * 3.7 - uT * 0.7 + 1.5 * sin(q.x * 2.9 + uT * 0.5));
    float n1 = vnoise(q * 2.6 + vec2(uT * 0.25, -uT * 0.18));
    float d = 430.0 + 210.0 * (0.5 - 0.5 * n.y) + 70.0 * s1 * s2 + 100.0 * (n1 - 0.5);
    d += torn * 260.0 * exp(-max(edge, 0.0) / 0.07);

    float sinI = sqrt(max(1.0 - z * z, 0.0));
    float cosT = sqrt(1.0 - (sinI * sinI) / (1.33 * 1.33));
    vec3 lambda = vec3(650.0, 532.0, 450.0);
    vec3 phase = 4.0 * PI * 1.33 * d * cosT / lambda;
    vec3 I = 0.5 - 0.5 * cos(phase);
    float lum = dot(I, vec3(0.3, 0.59, 0.11));
    I = clamp(mix(vec3(lum), I, 1.3), 0.0, 1.0);

    // Je flacher man draufschaut, desto mehr spiegelt der Film.
    float fres = pow(1.0 - z, 3.0);
    float refl = 0.035 + 0.965 * fres;
    float peak = max(max(I.r, I.g), max(I.b, 0.001));
    vec3 hue = I / peak;
    float a = clamp(refl * (0.3 + 0.7 * peak) * mix(0.8, 0.9, uDark), 0.0, 1.0);
    hue = mix(hue, vec3(1.0), 0.16);
    hue = mix(hue * 0.72, hue, uDark);
    a = mix(a * 1.05, a, uDark);

    // Fensterreflex oben links: ein Rechteck mit Sprossen, das der Rundung
    // der Blase folgt, und ein blasser Gegenreflex unten rechts.
    vec2 c = normalize(vec2(-0.62, 0.78)) * 0.64;
    vec2 er = normalize(c);
    vec2 et = vec2(-er.y, er.x);
    vec2 dq = q - c;
    float wa = dot(dq, et);
    float wb = dot(dq, er) + wa * wa / (2.0 * length(c));
    vec2 bd = abs(vec2(wa, wb)) - vec2(0.17, 0.07);
    float dbox = length(max(bd, 0.0)) + min(max(bd.x, bd.y), 0.0) - 0.03;
    float win = 1.0 - smoothstep(-0.012, 0.016, dbox);
    float bars = max(1.0 - smoothstep(0.004, 0.016, abs(wa)), 1.0 - smoothstep(0.004, 0.016, abs(wb)));
    win *= (1.0 - 0.5 * bars) * (0.78 + 0.22 * smoothstep(-0.12, 0.12, wb));
    vec2 c2 = normalize(vec2(0.6, -0.8)) * 0.8;
    vec2 d2 = q - c2;
    float sp2 = (1.0 - smoothstep(0.0, 0.2, length(vec2(dot(d2, normalize(c2)) * 1.0, dot(d2, vec2(-c2.y, c2.x) / length(c2)) * 0.32)))) * 0.45;
    float lit = pow(max(dot(normalize(vec2(-0.6, 0.75)), q / max(rr, 0.001)), 0.0), 5.0);
    float rimGlint = lit * smoothstep(0.9, 0.995, rr) * 0.4;
    float spec = clamp(win * 0.95 + sp2 * 0.5 + rimGlint, 0.0, 1.0);

    float aF = a * film;
    float sp = spec * film;
    vec3 col = mix(hue, vec3(1.0), sp);
    float A = max(aF, sp * 0.96);

    // Der Wulst auf der Kante des Risses: dicker Film, hell, leicht farbig.
    float ridge = torn * exp(-(edge * edge) / (0.017 * 0.017));
    vec3 ridgeCol = mix(mix(vec3(0.3, 0.36, 0.5), vec3(1.0), uDark), hue, 0.3);
    col = mix(col, ridgeCol, ridge);
    A = max(A, ridge * 0.9);

    A *= inside * uFade;
    gl_FragColor = vec4(col * A, A);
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

/**
 * Spielt die Seifenblase einmal ab und meldet sich dann. Sitzt an derselben
 * Stelle wie der Ring und ist größer als er, weil die Tröpfchen Platz
 * brauchen. Der GL-Kontext wird beim Abbau freigegeben: Safari auf dem iPad
 * verwirft nach rund 16 Kontexten die ältesten, und das wären dann Ring oder
 * Hintergrund.
 */
export function SoapBubble({ onDone }: { onDone: () => void }) {
  const holder = useRef<HTMLSpanElement>(null)
  const dropRef = useRef<HTMLCanvasElement>(null)
  const done = useRef(onDone)
  done.current = onDone

  useEffect(() => {
    const box = holder.current
    const sprayCanvas = dropRef.current
    if (!box || !sprayCanvas) return
    // Die GL-Leinwand entsteht hier und nicht im JSX: Ein verworfener
    // Kontext lässt sich auf demselben Element nicht neu holen, und React
    // führt den Effekt im Entwicklungsbetrieb zweimal aus.
    const canvas = document.createElement('canvas')
    box.insertBefore(canvas, sprayCanvas)
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true })
    const spray = sprayCanvas.getContext('2d')
    if (!gl || !spray) {
      canvas.remove()
      done.current()
      return
    }

    const program = gl.createProgram()
    const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX)
    const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT)
    if (!program || !vertex || !fragment) {
      done.current()
      return
    }
    gl.attachShader(program, vertex)
    gl.attachShader(program, fragment)
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      done.current()
      return
    }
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
      res: uniform('uRes'),
      time: uniform('uT'),
      fade: uniform('uFade'),
      tear: uniform('uTear'),
      dark: uniform('uDark'),
      origin: uniform('uOrigin'),
    }
    gl.clearColor(0, 0, 0, 0)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const width = Math.max(1, Math.round(canvas.clientWidth * dpr))
    const height = Math.max(1, Math.round(canvas.clientHeight * dpr))
    canvas.width = sprayCanvas.width = width
    canvas.height = sprayCanvas.height = height
    gl.viewport(0, 0, width, height)

    const dark = isDark()
    const drops = droplets()
    const burstSeconds = POP_AT_MS / 1000

    const render = (seconds: number) => {
      const sinceBurst = seconds - burstSeconds

      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform2f(u.res, width, height)
      gl.uniform1f(u.time, seconds)
      gl.uniform1f(u.fade, filmFade(seconds))
      gl.uniform1f(u.tear, tearAngle(sinceBurst))
      gl.uniform1f(u.dark, dark ? 1 : 0)
      gl.uniform3f(u.origin, ...TEAR_ORIGIN)
      gl.drawArrays(gl.TRIANGLES, 0, 6)

      spray.clearRect(0, 0, width, height)
      if (sinceBurst < 0) return
      // Auf dunklem Grund weißlich, auf hellem bläulich-grau, sonst sieht man sie nicht.
      const [r, g, b] = dark ? [236, 243, 255] : [72, 92, 140]
      for (const drop of drops) {
        const pose = dropletPose(drop, sinceBurst)
        if (!pose) continue
        const cx = (pose.x * 0.5 + 0.5) * width
        const cy = (0.5 - pose.y * 0.5) * height
        spray.beginPath()
        spray.arc(cx, cy, Math.max(0.5, pose.size * dpr), 0, Math.PI * 2)
        spray.fillStyle = `rgba(${r}, ${g}, ${b}, ${(pose.alpha * (dark ? 0.85 : 0.7)).toFixed(3)})`
        spray.fill()
      }
    }

    let frame = 0
    let start: number | null = null
    const loop = (now: number) => {
      start ??= now
      const elapsed = now - start
      render(elapsed / 1000)
      if (elapsed >= POP_TOTAL_MS) {
        done.current()
        return
      }
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)

    return () => {
      cancelAnimationFrame(frame)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
      canvas.remove()
    }
  }, [])

  return (
    <span className="softbubble" aria-hidden="true" ref={holder}>
      <canvas ref={dropRef} />
    </span>
  )
}
