import { useEffect, useRef } from 'react'
import { compileShader, hexToVec3, releaseContext } from '../lib/webgl'

/*
 * Wolken, die über einen blauen Himmel ziehen — der zweite bewegte
 * Hintergrund neben den Glasscheiben.
 *
 * Zwei Lagen: hinten kleine, blasse Wolken, die langsam treiben, vorn
 * große, die schneller ziehen und von oben rechts Licht bekommen. Die
 * feineren Lagen des Rauschens treiben ein wenig anders als die groben,
 * darum ändern die Wolken beim Ziehen langsam ihre Form.
 *
 * Die Schleife ist dieselbe wie bei den Scheiben: Sie steht, wenn das Bild
 * steht oder das Fenster im Hintergrund liegt. Weil Wolken weich sind und
 * langsam ziehen, rechnet sie mit weniger Pixeln und höchstens 30 Bildern
 * in der Sekunde — das sieht niemand, aber der Akku merkt es.
 */

export interface CloudSkyProps {
  /** Nachthimmel statt Taghimmel. */
  dark: boolean
  /** Tempo des Windes. 0 friert das Bild ein. */
  speed: number
  /** Wie groß die Wolken sind. Größer heißt größer. */
  scale: number
  /** Filmkorn. */
  noise: number
  className?: string
}

/**
 * Die Farben des Himmels. Fest, nicht einstellbar: „blauer Himmel“ ist
 * hier die Sache selbst. Nachts ein tiefes Blau mit gedämpften Wolken —
 * ein heller Taghimmel unter heller Schrift wäre nicht zu lesen.
 */
const SKY = {
  light: {
    zenith: '#3b87dc',
    horizon: '#9ccbf4',
    sun: '#fff3d4',
    cloud: '#ffffff',
    shade: '#aebfd8',
  },
  dark: {
    zenith: '#07142f',
    horizon: '#1a3463',
    sun: '#5674ad',
    cloud: '#8196bd',
    shade: '#2a3c60',
  },
} as const

/** Wolken sind weich: weniger als ein Pixel je Bildpunkt reicht. */
const DENSITY = 0.75
/** Höchstens so viele Bilder in der Sekunde. */
const FPS = 30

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
  uniform vec2 u_resolution;
  uniform vec3 u_zenith;
  uniform vec3 u_horizon;
  uniform vec3 u_sun;
  uniform vec3 u_cloud;
  uniform vec3 u_shade;
  uniform float u_scale;
  uniform float u_noise;
  varying vec2 vUv;

  // Zufall ohne Sinus — der läuft auf manchen Grafikchips bei großen
  // Zahlen aus dem Ruder, und die Zeit wird mit jeder Minute größer.
  float hash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }

  // Jede Lage feiner und ein Stück gedreht, damit kein Raster durchscheint.
  const mat2 TURN = mat2(1.6, 1.2, -1.2, 1.6);

  // Fünf Lagen Rauschen. Die feineren treiben etwas schneller und schräg
  // zum Wind — daran sieht man, dass die Wolken sich verformen.
  float fbm(vec2 p, float t) {
    float sum = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 5; i++) {
      float fi = float(i);
      sum += amp * noise(p + t * vec2(0.035 * fi, 0.02 * fi));
      p = TURN * p;
      amp *= 0.5;
    }
    return sum;
  }

  float grain(vec2 st) {
    return fract(sin(dot(st, vec2(12.9898, 78.233))) * 43758.5453);
  }

  void main() {
    float aspect = u_resolution.x / max(u_resolution.y, 1.0);
    vec2 p = vUv - 0.5;
    p.x *= aspect;
    float t = u_time;

    // Der Himmel: oben tief, zum Horizont heller, oben rechts ein Hauch Sonne.
    vec3 color = mix(u_horizon, u_zenith, smoothstep(0.0, 1.0, vUv.y));
    vec2 sunAt = vec2(aspect * 0.38, 0.46);
    color += u_sun * exp(-length(p - sunAt) * 2.4) * 0.32;

    float size = 2.4 / u_scale;

    // Hinten: klein, blass, langsam.
    vec2 far = p * size * 1.8 + vec2(17.3 - t * 0.05, 5.9);
    float back = smoothstep(0.54, 0.7, fbm(far, t));
    color = mix(color, mix(color, u_cloud, 0.7), back * 0.6);

    // Vorn: groß und schneller.
    vec2 near = p * size + vec2(-t * 0.085, 0.0);
    float body = fbm(near, t);
    float mask = smoothstep(0.5, 0.64, body);

    if (mask > 0.001) {
      // Licht von oben rechts: Nimmt die Wolke zur Sonne hin ab, liegt
      // hier ihre beleuchtete Seite; nimmt sie zu, ist es die Unterseite.
      float toward = fbm(near + vec2(0.07, 0.1), t);
      float lit = clamp(0.55 + (body - toward) * 6.0, 0.0, 1.0);
      float thick = smoothstep(0.56, 0.8, body);
      vec3 cloud = mix(u_shade, u_cloud, clamp(lit * 0.75 + (1.0 - thick) * 0.45, 0.0, 1.0));
      color = mix(color, cloud, mask);
    }

    if (u_noise > 0.001) {
      float g = grain(vUv * 200.0 + t * 0.1);
      color *= 1.0 - u_noise * 0.4 + u_noise * g * 0.4;
    }
    gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
  }
`

export function CloudSky({ dark, speed, scale, noise, className }: CloudSkyProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  // Die Schleife liest die Werte von hier, damit eine Änderung nie das
  // WebGL-Programm neu baut.
  const props = useRef({ dark, speed, scale, noise })
  props.current = { dark, speed, scale, noise }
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
      resolution: uniform('u_resolution'),
      zenith: uniform('u_zenith'),
      horizon: uniform('u_horizon'),
      sun: uniform('u_sun'),
      cloud: uniform('u_cloud'),
      shade: uniform('u_shade'),
      scale: uniform('u_scale'),
      noise: uniform('u_noise'),
    }

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1) * DENSITY
      const width = Math.max(1, Math.round(canvas.clientWidth * dpr))
      const height = Math.max(1, Math.round(canvas.clientHeight * dpr))
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
      }
      gl.viewport(0, 0, width, height)
    }

    let elapsed = 0
    let last: number | null = null
    let frame = 0
    let running = false

    const draw = (now: number) => {
      const p = props.current
      // Das Tempo wird aufaddiert, damit eine Änderung die Wolken nicht springen lässt.
      if (last !== null) elapsed += Math.min((now - last) / 1000, 0.1) * p.speed
      last = now

      const sky = p.dark ? SKY.dark : SKY.light
      resize()
      gl.uniform1f(u.time, elapsed)
      gl.uniform2f(u.resolution, canvas.width, canvas.height)
      gl.uniform3fv(u.zenith, hexToVec3(sky.zenith))
      gl.uniform3fv(u.horizon, hexToVec3(sky.horizon))
      gl.uniform3fv(u.sun, hexToVec3(sky.sun))
      gl.uniform3fv(u.cloud, hexToVec3(sky.cloud))
      gl.uniform3fv(u.shade, hexToVec3(sky.shade))
      gl.uniform1f(u.scale, p.scale)
      gl.uniform1f(u.noise, p.noise)
      gl.drawArrays(gl.TRIANGLES, 0, 6)
    }

    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    /** Steht das Bild, läuft keine Schleife — ein Standbild kostet nichts. */
    const frozen = () => still || props.current.speed <= 0 || document.hidden

    // Etwas Luft unter dem Abstand zweier Bilder, sonst fällt bei 60 Hz
    // jedes zweite Bild knapp durch und es werden 20 statt 30.
    const gap = 1000 / FPS - 4

    const loop = (now: number) => {
      const stop = frozen()
      if (stop || last === null || now - last >= gap) draw(now)
      if (stop) {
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
      gl.deleteBuffer(buffer)
      gl.deleteProgram(program)
      releaseContext(gl, canvas)
    }
  }, [])

  // Ein geänderter Regler oder Moduswechsel muss das Standbild neu zeichnen lassen.
  useEffect(() => {
    wake.current?.()
  }, [dark, speed, scale, noise])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={className}
      style={{ display: 'block', width: '100%', height: '100%' }}
    />
  )
}
