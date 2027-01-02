import { useEffect, useRef } from 'react'
import { TitlebarTint } from '../lib/titlebar'
import { compileShader, hexToVec3, releaseContext } from '../lib/webgl'
import { approach, approachVec3, sameVec3 } from '../lib/ease'

/*
 * Gefaltete Glasscheiben als bewegter Hintergrund.
 *
 * Nach GradFlow (https://gradflow.meerbahadin.dev), angepasst: Die Werte
 * kommen aus den Einstellungen, die Schleife hält an, wenn das Bild
 * steht oder das Fenster im Hintergrund liegt, und über allem liegt
 * ohnehin Milchglas — ein Bild pro Sekunde weniger sieht hier niemand.
 */

export interface GlassFoldProps {
  /** Der Körper der Scheiben. */
  color1: string
  /** Der Grund. */
  color2: string
  /** Die beleuchteten Kanten. */
  color3: string
  /** Tempo. 0 friert das Bild ein. */
  speed: number
  /** Wie dicht die Falten liegen. */
  scale: number
  className?: string
}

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

  uniform float u_time;
  uniform vec3 u_color1;
  uniform vec3 u_color2;
  uniform vec3 u_color3;
  uniform float u_scale;
  uniform vec2 u_resolution;
  varying vec2 vUv;

  // Mittig gelegte Koordinaten, y in [-0.5, 0.5], x im Seitenverhältnis.
  vec2 centered(vec2 uv) {
    vec2 p = uv - 0.5;
    p.x *= u_resolution.x / max(u_resolution.y, 1.0);
    return p;
  }

  mat2 rot(float a) {
    float s = sin(a);
    float c = cos(a);
    return mat2(c, -s, s, c);
  }

  // Glasscheiben, übereinandergefaltet. Jede hat eine geknickte Kante,
  // die das Licht fängt und dahinter ausdünnt; die Scheiben werden
  // aufgehellt übereinandergelegt, Überlappungen werden also heller
  // statt dunkler.
  vec3 shade(vec2 uv, float time) {
    vec2 q = rot(0.6) * centered(uv) * 2.0 * u_scale;
    float t = time * 0.6;
    float pixel = 2.0 * u_scale / max(u_resolution.y, 1.0);

    vec3 color = mix(u_color2, u_color2 * 0.45, clamp(length(centered(uv)) * 1.3, 0.0, 1.0));

    // Unter der untersten Scheibe liegt nur der abgedunkelte Grund — unten
    // rechts ein schwarzes Loch. Darum gehen die Scheiben bis unter diese
    // Ecke weiter; wie viele das braucht, hängt an Fensterform und Dichte.
    float bottom = (rot(0.6) * centered(vec2(1.0, 0.0))).y * 2.0 * u_scale;
    float lowest = floor(bottom / 0.4 + 1.5);

    // Die Grenzen müssen fest sein; -12 reicht auch für dichte Falten im Breitbild.
    for (int i = -12; i < 6; i++) {
      float fi = float(i);
      if (fi < lowest) continue;
      float bend = mod(fi, 2.0) * 2.0 - 1.0;

      float crease = (fi - 2.5) * 0.4
                   + 0.26 * sin(q.x * (1.05 + 0.12 * fi) + fi * 1.9 + t * (0.25 + 0.05 * fi))
                   + 0.1 * bend * q.x * q.x;
      float s = q.y - crease;
      float pane = smoothstep(-pixel, pixel, s);
      float back = max(s, 0.0);

      // Dick an der Kante, klar weiter innen.
      float body = exp(-back * 1.7);
      float fresnel = exp(-back * 8.0);
      // Die Lichtkante und eine schwächere Linie dahinter: die Dicke des Glases.
      float rim = exp(-back * 80.0);
      float inner = exp(-pow((back - 0.045) / 0.014, 2.0));
      float bloom = exp(-abs(s) * 20.0);

      vec3 tint = mix(u_color1, u_color3, clamp(fresnel * 0.6 + 0.08 + 0.14 * sin(fi * 2.1 + q.x * 0.8 + t * 0.2), 0.0, 1.0));
      vec3 light = tint * pane * (body * 0.42 + fresnel * 0.4)
                 + u_color3 * (pane * (rim * 0.6 + inner * 0.12) + bloom * 0.1);

      color += light * (1.0 - color);
    }

    return clamp(color, 0.0, 1.0);
  }

  void main() {
    vec3 color = shade(vUv, u_time);
    gl_FragColor = vec4(color, 1.0);
  }
`

export function GlassFold({
  color1,
  color2,
  color3,
  speed,
  scale,
  className,
}: GlassFoldProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  // Die Schleife liest die Werte von hier, damit eine Änderung nie das
  // WebGL-Programm neu baut.
  const props = useRef({ color1, color2, color3, speed, scale })
  useEffect(() => {
    props.current = { color1, color2, color3, speed, scale }
  })
  /** Weckt die Schleife, wenn sie steht und sich etwas geändert hat. */
  const wake = useRef<(() => void) | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false })
    if (!gl) return

    const program = gl.createProgram()
    const vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX)
    const fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT)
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
      time: uniform('u_time'),
      color1: uniform('u_color1'),
      color2: uniform('u_color2'),
      color3: uniform('u_color3'),
      scale: uniform('u_scale'),
      resolution: uniform('u_resolution'),
    }

    // Auf dem iPad kostet jedes Pixel; das Bild ist weich und liegt unter
    // Milchglas, da reicht die halbe Auflösung.
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      const width = Math.max(1, Math.round(canvas.clientWidth * dpr))
      const height = Math.max(1, Math.round(canvas.clientHeight * dpr))
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
      }
      gl.viewport(0, 0, width, height)
    }

    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    /** Die Ziele, wie die Regler sie gerade setzen. */
    const target = () => {
      const p = props.current
      return {
        speed: p.speed,
        scale: p.scale,
        color1: hexToVec3(p.color1),
        color2: hexToVec3(p.color2),
        color3: hexToVec3(p.color3),
      }
    }
    /** Was gerade zu sehen ist. Es läuft den Zielen weich nach. */
    let shown = target()

    const settled = () => {
      const t = target()
      return (
        shown.speed === t.speed &&
        shown.scale === t.scale &&
        sameVec3(shown.color1, t.color1) &&
        sameVec3(shown.color2, t.color2) &&
        sameVec3(shown.color3, t.color3)
      )
    }

    const bar = new TitlebarTint(gl)
    let elapsed = 0
    let last: number | null = null
    let frame = 0
    let running = false

    const draw = (now: number) => {
      const dt = last === null ? 0 : Math.min((now - last) / 1000, 0.1)
      last = now
      const t = target()
      shown = still
        ? t
        : {
            speed: approach(shown.speed, t.speed, dt),
            scale: approach(shown.scale, t.scale, dt),
            color1: approachVec3(shown.color1, t.color1, dt),
            color2: approachVec3(shown.color2, t.color2, dt),
            color3: approachVec3(shown.color3, t.color3, dt),
          }
      // Das Tempo wird aufaddiert, damit eine Änderung das Muster nicht springen lässt.
      elapsed += dt * shown.speed

      resize()
      gl.uniform1f(u.time, elapsed)
      gl.uniform3fv(u.color1, shown.color1)
      gl.uniform3fv(u.color2, shown.color2)
      gl.uniform3fv(u.color3, shown.color3)
      gl.uniform1f(u.scale, shown.scale)
      gl.uniform2f(u.resolution, canvas.width, canvas.height)
      gl.drawArrays(gl.TRIANGLES, 0, 6)
      bar.follow(now, !settled(), frozen())
    }

    /**
     * Steht das Bild, läuft keine Schleife — ein Standbild kostet nichts.
     * Solange ein Übergang läuft, steht es noch nicht.
     */
    const frozen = () => still || document.hidden || (props.current.speed <= 0 && settled())

    const loop = (now: number) => {
      draw(now)
      if (frozen()) {
        running = false
        last = null
        return
      }
      frame = requestAnimationFrame(loop)
    }

    const start = () => {
      if (running) return
      running = true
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
      bar.release()
      gl.deleteBuffer(buffer)
      gl.deleteProgram(program)
      releaseContext(gl, canvas)
    }
  }, [])

  // Ein geänderter Regler muss das Standbild neu zeichnen lassen.
  useEffect(() => {
    wake.current?.()
  }, [color1, color2, color3, speed, scale])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={className}
      style={{ display: 'block', width: '100%', height: '100%' }}
    />
  )
}
