import { useEffect, useRef, useState } from 'react'
import { glslVec3, orbPalette } from '../lib/orbColors'
import { FLASH_SECONDS, flashLevels, onScreenFlash, type FlashOrigin } from '../lib/screenFlash'
import { compileShader, releaseContext } from '../lib/webgl'

/*
 * Der Farbblitz beim Start des Timers, nach dem Vorbild des Leuchtens, das
 * iPadOS beim Aufruf von Siri über den Bildschirm legt: Ein Schein läuft von
 * dem Auslöser über alles, zieht sich an die Ränder zurück und
 * verklingt. Die Farben sind die des wabernden Rings um den Timer.
 *
 * Er liegt als eigene Leinwand über der App und baut sich nach dem Ablauf
 * wieder ab, samt WebGL-Kontext; im Ruhezustand kostet er nichts.
 */

/** Gerechnet wird in dieser Auflösung, hochgezogen wird weich. Ein Leuchten braucht keine Schärfe. */
const SCALE = 0.5

const VERTEX = `
  attribute vec2 position;
  varying vec2 vUv;
  void main() {
    vUv = position * 0.5 + 0.5;
    gl_Position = vec4(position, 0.0, 1.0);
  }
`

function fragment(): string {
  const colors = orbPalette()
  return `
  precision highp float;

  uniform vec2 u_res;
  uniform vec2 u_origin;
  uniform float u_time;
  uniform float u_front;
  uniform float u_fill;
  uniform float u_edge;
  varying vec2 vUv;

  // Die drei Farben des Rings, gedreht wie dort.
  const vec3 C1 = ${glslVec3(colors.violet)};
  const vec3 C2 = ${glslVec3(colors.cyan)};
  const vec3 C3 = ${glslVec3(colors.deep)};

  // Die Farben des Rings als Bänder: Aus einem Wert entsteht ein Verlauf
  // Magenta, Blau, Violett und wieder Magenta.
  vec3 palette(float s) {
    float w1 = 0.5 + 0.5 * cos(6.2831853 * s);
    float w2 = 0.5 + 0.5 * cos(6.2831853 * (s - 0.3333));
    float w3 = 0.5 + 0.5 * cos(6.2831853 * (s - 0.6667));
    return (C1 * w1 + C2 * w2 + C3 * w3 * 0.8) / (w1 + w2 + w3 * 0.8);
  }

  void main() {
    float aspect = u_res.x / u_res.y;

    // Abstand vom Startknopf, bezogen auf die weiteste Ecke: Bei 1 hat der
    // Schein den ganzen Bildschirm erreicht, egal wo der Knopf liegt.
    // Alles hier hängt nur von diesem Abstand ab, nie von der Richtung:
    // Der Schein ist ein gleichmäßiger Kreis, kein Stern.
    vec2 p = (vUv - u_origin) * vec2(aspect, 1.0);
    vec2 farthest = max(u_origin, 1.0 - u_origin) * vec2(aspect, 1.0);
    float dn = length(p) / length(farthest);
    float reach = 1.0 - smoothstep(u_front - 0.4, u_front, dn);

    // Farbbänder, die vom Knopf nach außen wandern.
    vec3 ring = palette(dn * 0.7 - u_time * 0.3);

    // Fläche: am Knopf ein heller Kern, dann die Farben des Rings.
    vec3 wash = mix(ring, vec3(1.0), 0.08 + 0.35 * exp(-dn * 7.0));
    float fillA = u_fill * reach * 0.62 * (0.85 + 0.15 * smoothstep(1.0, 0.0, dn));

    // Rand: ein Saum direkt am Bildrand mit hellem Kern, nach innen weich.
    vec2 toEdge = min(vUv, 1.0 - vUv) * u_res;
    float de = min(toEdge.x, toEdge.y) / min(u_res.x, u_res.y);
    float rim = exp(-de * 16.0) * 0.8 + exp(-de * 70.0) * 0.7;
    vec3 edgeColor = mix(ring, vec3(1.0), exp(-de * 70.0) * 0.4);
    float edgeA = clamp(rim, 0.0, 1.0) * u_edge * reach;

    float a = 1.0 - (1.0 - fillA) * (1.0 - edgeA);
    vec3 rgb = (wash * fillA + edgeColor * edgeA) / (fillA + edgeA + 1e-4);
    gl_FragColor = vec4(rgb * a, a);
  }
`
}

function FlashCanvas({ origin, onDone }: { origin: FlashOrigin; onDone: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const done = useRef(onDone)
  done.current = onDone

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const gl = canvas.getContext('webgl', { antialias: false, alpha: true, premultipliedAlpha: true })
    if (!gl) {
      done.current()
      return
    }
    const vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX)
    const frag = compileShader(gl, gl.FRAGMENT_SHADER, fragment())
    const program = gl.createProgram()
    if (!vertex || !frag || !program) {
      done.current()
      return
    }
    gl.attachShader(program, vertex)
    gl.attachShader(program, frag)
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

    const uRes = gl.getUniformLocation(program, 'u_res')
    const uOrigin = gl.getUniformLocation(program, 'u_origin')
    const uTime = gl.getUniformLocation(program, 'u_time')
    const uFront = gl.getUniformLocation(program, 'u_front')
    const uFill = gl.getUniformLocation(program, 'u_fill')
    const uEdge = gl.getUniformLocation(program, 'u_edge')

    canvas.width = Math.max(2, Math.round(window.innerWidth * SCALE))
    canvas.height = Math.max(2, Math.round(window.innerHeight * SCALE))
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.uniform2f(uRes, canvas.width, canvas.height)
    // Im Shader zeigt y nach oben, im Fenster nach unten.
    gl.uniform2f(uOrigin, origin.x, 1 - origin.y)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)

    const begin = performance.now()
    let frame = 0
    const draw = (now: number) => {
      const seconds = (now - begin) / 1000
      if (seconds >= FLASH_SECONDS) {
        done.current()
        return
      }
      const levels = flashLevels(seconds)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform1f(uTime, seconds)
      gl.uniform1f(uFront, levels.front)
      gl.uniform1f(uFill, levels.fill)
      gl.uniform1f(uEdge, levels.edge)
      gl.drawArrays(gl.TRIANGLES, 0, 6)
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)

    return () => {
      cancelAnimationFrame(frame)
      // Den Kontext gleich freigeben, statt auf den Müllsammler zu warten;
      // aber nur, wenn die Leinwand wirklich weg ist (siehe releaseContext).
      releaseContext(gl, canvas)
    }
  }, [])

  return <canvas ref={canvasRef} className="start-flash" aria-hidden="true" />
}

export function StartFlash() {
  // Jeder Start bekommt eine neue Nummer und damit eine frische Leinwand;
  // 0 heißt: gerade läuft nichts.
  const [run, setRun] = useState(0)
  // Der Ursprung gehört zu einem Lauf; er ändert sich nur mit einem neuen.
  const [origin, setOrigin] = useState<FlashOrigin>({ x: 0.5, y: 0.5 })

  useEffect(
    () =>
      onScreenFlash((from) => {
        // Wer Bewegung reduziert haben will, bekommt keinen Blitz.
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
        setOrigin(from)
        setRun((n) => n + 1)
      }),
    [],
  )

  if (run === 0) return null
  return <FlashCanvas key={run} origin={origin} onDone={() => setRun((current) => (current === run ? 0 : current))} />
}
