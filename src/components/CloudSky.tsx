import { useEffect, useRef } from 'react'
import { compileShader, hexToVec3, releaseContext } from '../lib/webgl'
import { NEUTRAL_MOOD, type SkyMood } from '../lib/weather'
import { approach, mixVec3 } from '../lib/ease'
import { DROP_K, DropCanvas } from '../lib/dropCanvas'
import { RainSim } from '../lib/raindrops'

/*
 * Wolken, die über einen blauen Himmel ziehen — der zweite bewegte
 * Hintergrund neben den Glasscheiben.
 *
 * Zwei Lagen: hinten kleine, blasse Wolken, die langsam treiben, vorn
 * große, die schneller ziehen und von oben rechts Licht bekommen. Die
 * feineren Lagen des Rauschens treiben ein wenig anders als die groben,
 * darum ändern die Wolken beim Ziehen langsam ihre Form.
 *
 * Das Wetter greift in dasselbe Bild: mehr oder weniger Wolken, graue
 * statt weißer, Nebel, dazu Streifen von Regen, Flocken von Schnee und bei
 * Regen Tropfen auf einer Scheibe, durch die man den Himmel verkleinert und
 * auf dem Kopf sieht. Ohne `mood` ist es der Himmel ohne Wetter.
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
  /** Das Wetter. Ohne Angabe: der Himmel, wie er ohne Wetter aussieht. */
  mood?: SkyMood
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
/** Bei Regen volle Auflösung: Tropfenränder und Glanzlichter brauchen jeden Bildpunkt. */
const RAIN_DENSITY = 1
/** Höchstens so viele Bilder in der Sekunde. */
const FPS = 30
/** Die Tropfenfläche im Verhältnis zum Bild. */
const DROP_SCALE = 0.5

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
  // Die Uhr für Regen und Schnee. Sie läuft im Takt der Zeit, nicht des
  // Windes: Wer die Wolken langsam ziehen lässt, will deshalb keinen
  // Regen in Zeitlupe.
  uniform float u_rtime;
  uniform vec2 u_resolution;
  uniform vec3 u_zenith;
  uniform vec3 u_horizon;
  uniform vec3 u_sun;
  uniform vec3 u_cloud;
  uniform vec3 u_shade;
  uniform float u_scale;
  // Das Wetter. Mit 0 überall ist es der Himmel von früher.
  uniform float u_shift;
  uniform float u_gloom;
  uniform float u_fog;
  uniform float u_rain;
  uniform float u_snow;
  // Die Tropfen als Höhenkarte und ihre Größe in Bildpunkten.
  uniform sampler2D u_drops;
  uniform vec2 u_dropRes;
  varying vec2 vUv;

  const float DROP_K = ${DROP_K.toFixed(6)};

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

  float aspectOf() {
    return u_resolution.x / max(u_resolution.y, 1.0);
  }

  // Der Himmel mit seinen Wolken, ohne Niederschlag und Korn. Als Funktion,
  // weil die Tropfen auf der Scheibe ihn an einer anderen Stelle noch
  // einmal ansehen.
  vec3 sky(vec2 uv) {
    float aspect = aspectOf();
    vec2 p = uv - 0.5;
    p.x *= aspect;
    float t = u_time;

    // Der Himmel: oben tief, zum Horizont heller, oben rechts ein Hauch Sonne.
    vec3 color = mix(u_horizon, u_zenith, smoothstep(0.0, 1.0, uv.y));
    // Bei Grau verliert er Blau und Licht.
    float luma = dot(color, vec3(0.299, 0.587, 0.114));
    color = mix(color, vec3(luma) * vec3(0.94, 0.97, 1.0), u_gloom * 0.7);
    vec2 sunAt = vec2(aspect * 0.38, 0.46);
    color += u_sun * exp(-length(p - sunAt) * 2.4) * 0.32 * (1.0 - u_gloom);

    // Graue Wolken sind dunkler und haben weniger Blau.
    vec3 cloudC = u_cloud * (1.0 - 0.4 * u_gloom);
    vec3 shadeC = mix(u_shade, vec3(dot(u_shade, vec3(0.299, 0.587, 0.114))), u_gloom * 0.6)
      * (1.0 - 0.45 * u_gloom);

    float size = 2.4 / u_scale;

    // Hinten: klein, blass, langsam.
    vec2 far = p * size * 1.8 + vec2(17.3 - t * 0.05, 5.9);
    float back = smoothstep(0.54 - u_shift, 0.7 - u_shift, fbm(far, t));
    color = mix(color, mix(color, cloudC, 0.7), back * 0.6);

    // Vorn: groß und schneller.
    vec2 near = p * size + vec2(-t * 0.085, 0.0);
    float body = fbm(near, t);
    float mask = smoothstep(0.5 - u_shift, 0.64 - u_shift, body);

    if (mask > 0.001) {
      // Licht von oben rechts: Nimmt die Wolke zur Sonne hin ab, liegt
      // hier ihre beleuchtete Seite; nimmt sie zu, ist es die Unterseite.
      float toward = fbm(near + vec2(0.07, 0.1), t);
      float lit = clamp(0.55 + (body - toward) * 6.0, 0.0, 1.0);
      float thick = smoothstep(0.56 - u_shift * 0.7, 0.8 - u_shift * 0.7, body);
      vec3 cloud = mix(shadeC, cloudC, clamp(lit * 0.75 + (1.0 - thick) * 0.45, 0.0, 1.0));
      color = mix(color, cloud, mask);
    }

    // Nebel hüllt alles in dasselbe milchige Grau.
    vec3 fogC = mix(u_horizon, u_cloud, 0.6) * (1.0 - 0.3 * u_gloom);
    color = mix(color, fogC, u_fog * 0.75);
    return color;
  }

  // Regenstreifen: drei Lagen, die schräg und verschieden schnell fallen.
  float rainStreaks(vec2 uv, float aspect) {
    vec2 s = vec2(uv.x * aspect, uv.y);
    float sum = 0.0;
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float cols = 38.0 + fi * 32.0;
      float speed = 1.5 + fi * 0.8;
      vec2 q = s;
      q.x += q.y * 0.2;
      float c = q.x * cols;
      float id = floor(c);
      float fx = fract(c) - 0.5;
      float h = hash(vec2(id, 3.7 + fi * 19.0));
      float h2 = hash(vec2(id + 0.5, 11.0 + fi * 7.0));

      // Jede Spalte fällt für sich, in Stücken, von denen nicht jedes da ist.
      float v = q.y * (2.0 + fi * 0.7) + u_rtime * speed * (0.75 + 0.5 * h) + h2 * 20.0;
      float seg = floor(v);
      float f = fract(v);
      float present = step(hash(vec2(id * 1.7, seg + fi * 31.0)), u_rain * 0.5);

      // Vorn hell, hinten verlaufend; so breit wie ein Bildpunkt.
      float length_ = 0.22 + 0.2 * h2;
      float a = smoothstep(0.0, 0.015, f) * (1.0 - smoothstep(0.0, length_, f));
      float thin = 1.3 * cols / u_resolution.y;
      float w = smoothstep(thin, 0.0, abs(fx - (h - 0.5) * 0.5));
      sum += a * w * present * (0.62 - fi * 0.14);
    }
    return clamp(sum, 0.0, 1.0);
  }

  // Schnee in fünf Tiefen. Hinten sind die Flocken klein, scharf und langsam,
  // vorn groß, unscharf und schnell, wie ein Foto mit offener Blende; die
  // mittleren sind weich und unregelmäßig geformt. Jede Flocke schwebt auf ihre Weise:
  // eigene Größe, eigener Schwung, eigenes Taumeln. Damit kein Raster
  // durchscheint, ist das Feld schräg gestellt, und jede Spalte fällt ein
  // wenig schneller oder langsamer als ihre Nachbarin.
  float snowFall(vec2 uv, float aspect) {
    vec2 s0 = vec2(uv.x * aspect, uv.y);
    // Der Wind weht in Schüben und neigt den Fall mal mehr, mal weniger.
    float lean = 0.16 + 0.08 * sin(u_rtime * 0.11);
    float alpha = 0.0;
    for (int i = 0; i < 5; i++) {
      float fi = float(i);
      float depth = fi / 4.0;
      float cells = 34.0 * exp(-1.82 * depth);
      float speed = mix(0.26, 1.2, depth);
      float tilt = lean * mix(0.7, 1.3, depth) + fi * 0.07;
      vec2 s = mat2(cos(tilt), -sin(tilt), sin(tilt), cos(tilt)) * s0;
      vec2 q = s * cells;
      float col = floor(q.x);
      // Jede Spalte hat ihr eigenes Tempo.
      q.y += u_rtime * speed * (0.8 + 0.4 * hash(vec2(col, fi * 13.0 + 2.0)));
      vec2 id = floor(q);
      vec2 f = fract(q);

      float prob = u_snow * mix(0.5, 0.16, depth);
      if (hash(id + fi * 17.0) >= prob) continue;
      float h1 = hash(id + 3.1 + fi);
      float h2 = hash(id + 7.7 + fi);
      float h3 = hash(id + 9.3 + fi);
      float h4 = hash(id + 13.9 + fi);

      // Schwung und Taumeln: eigene Frequenz und Phase je Flocke.
      float ph = 6.2832 * h3;
      float fq = 0.7 + 1.1 * h4;
      vec2 c = vec2(0.5 + 0.18 * (h1 - 0.5), 0.5 + 0.32 * (h2 - 0.5));
      c.x += 0.1 * sin(u_rtime * fq + ph);
      c.y += 0.05 * sin(u_rtime * fq * 1.7 + ph * 2.0);

      float rb = mix(0.09, 0.22, depth);
      float r = rb * (0.5 + 0.5 * h2 * h2 + 0.2 * h1);
      r = min(r, 0.235);
      vec2 d = f - c;
      // Eine Flocke ist ein weicher, leicht unregelmäßiger Klumpen, kein
      // Kreis: Der Rand schwankt mit der Richtung, und sie ist ein wenig
      // länglich, je nach Flocke in eine andere Richtung.
      float tilt2 = 6.2832 * h1;
      vec2 dd = vec2(cos(tilt2) * d.x + sin(tilt2) * d.y, -sin(tilt2) * d.x + cos(tilt2) * d.y);
      dd.y *= 1.0 + 0.3 * h3 * (1.0 - depth);
      float ang = atan(dd.y, dd.x);
      float wob = u_rtime * (h3 - 0.5) * 0.4;
      float ragged = 1.0 + (1.0 - depth) * (
        0.07 * sin(ang * 2.0 + 6.2832 * h2 + wob)
        + 0.06 * sin(ang * 5.0 + 6.2832 * h4 - wob)
        + 0.04 * sin(ang * 7.0 + 6.2832 * h1));
      float rr = length(dd) / (r * ragged);
      float e = mix(0.55, 0.95, depth * depth);
      float a = 1.0 - smoothstep(1.0 - e, 1.0, rr);
      // Unscharfe Flocken haben einen helleren Rand wie Bokeh.
      a *= mix(1.0, 0.7 + 0.3 * smoothstep(0.3, 0.95, rr), smoothstep(0.55, 1.0, depth));
      a *= mix(0.95, 0.55, depth);
      // Ferne Flocken sind blasser (Dunst).
      a *= mix(0.65, 1.0, depth);
      alpha = 1.0 - (1.0 - alpha) * (1.0 - a);
    }
    return clamp(alpha, 0.0, 1.0);
  }

  // Die Tropfen kommen aus einer Simulation und liegen als Höhenkarte in
  // u_drops: schwarz ist trockenes Glas, hell dicke Flüssigkeit. Aus der Höhe
  // und ihrem Gefälle wird hier die Optik: Das Bild hinter dem Tropfen
  // erscheint kopfstehend und zusammengedrängt, oben liegt ein dunkler Rand,
  // unten sammelt sich helles Licht, dazu ein scharfer Glanzpunkt.
  vec3 glassDrops(vec3 color, vec2 uv, float aspect) {
    vec2 e = 1.0 / u_dropRes;
    vec2 hs = texture2D(u_drops, uv).rg;
    float h = hs.r;
    // Größe des Tropfens, 0 bis 1 für Radius 0 bis 14 Bildpunkte.
    float sz = hs.g;

    // Ein weicher Schatten fällt nach unten rechts auf das Glas.
    float above = texture2D(u_drops, uv + vec2(-1.4, 2.2) * e).r;
    float shadow = smoothstep(0.03, 0.22, above) * (1.0 - smoothstep(0.02, 0.06, h));
    color *= 1.0 - shadow * 0.2;

    if (h < 0.006) return color;

    float hl = texture2D(u_drops, uv - vec2(e.x, 0.0)).r;
    float hr = texture2D(u_drops, uv + vec2(e.x, 0.0)).r;
    float hd = texture2D(u_drops, uv - vec2(0.0, e.y)).r;
    float hu = texture2D(u_drops, uv + vec2(0.0, e.y)).r;
    // Gefälle als reine Steigung: Die Kalotte ist so hoch wie breit, also
    // hängt es nicht von der Größe des Tropfens ab.
    vec2 g = vec2(hr - hl, hu - hd) * 0.5 / DROP_K;
    float gl = length(g);
    if (gl > 2.6) g *= 2.6 / gl;

    float cover = smoothstep(0.008, 0.032, h);

    // Zum Rand zeigt die Oberfläche nach außen, das Auge sieht von dort die
    // Mitte der Welt: Der Blick wird nach innen gelenkt. Dicke Tropfen
    // zeigen mehr als dünne.
    float reach = 0.012 + 0.2 * sz;
    vec2 off = g * reach;
    vec3 seen = sky(clamp(uv + vec2(off.x / aspect, off.y), 0.0, 1.0));
    float sl = dot(seen, vec3(0.299, 0.587, 0.114));
    seen = clamp(mix(vec3(sl), seen, 1.2) * 1.04, 0.0, 1.0);

    vec3 n = normalize(vec3(-g, 1.0));
    vec3 view = vec3(0.0, 0.0, 1.0);
    vec3 key = normalize(vec3(-0.45, 0.62, 0.64));
    vec3 fill = normalize(vec3(0.5, -0.55, 0.67));
    float spec = pow(max(dot(n, normalize(key + view)), 0.0), 54.0);
    float window = pow(max(dot(n, key), 0.0), 4.0) * 0.1;
    float glint = pow(max(dot(n, normalize(fill + view)), 0.0), 80.0) * 0.32;
    float rim = 1.0 - n.z;
    float shade = spec * 0.9 + window + glint
                + rim * max(-n.y, 0.0) * 0.55
                - rim * max(n.y, 0.0) * 0.5
                - 0.04;
    // Kleine Tropfen glänzen weniger auffällig als große.
    shade *= mix(0.4, 1.0, smoothstep(0.06, 0.3, sz));
    seen = shade >= 0.0 ? seen + vec3(shade) : seen * (1.0 + shade);
    return mix(color, seen, cover);
  }

  void main() {
    float aspect = aspectOf();
    vec3 color = sky(vUv);

    if (u_rain > 0.001) {
      vec3 rainC = mix(u_cloud, vec3(0.88, 0.94, 1.0), 0.6);
      color = mix(color, rainC, rainStreaks(vUv, aspect) * 0.3);
      // Die Scheibe ist beschlagen: milchig, blasser, ein wenig heller. Die
      // Tropfen sind klare Fenster hinein und zeigen die Farben kräftiger.
      float luma = dot(color, vec3(0.299, 0.587, 0.114));
      float mist = clamp(u_rain, 0.0, 1.0) * 0.4;
      color = mix(color, vec3(luma) + 0.05, mist);
      color = glassDrops(color, vUv, aspect);
    }
    if (u_snow > 0.001) {
      vec3 snowC = mix(u_cloud, vec3(1.0), 0.7);
      color = mix(color, snowC, snowFall(vUv, aspect) * 0.9);
    }
    gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
  }
`

/**
 * Wie weit die Wolken ihre Schwelle verschieben: bei der neutralen
 * Bedeckung gar nicht, darüber werden es mehr, darunter weniger. Ab neun
 * Zehnteln schiebt es stärker, damit eine geschlossene Decke auch die
 * letzte dünne Stelle schließt.
 */
const shiftFor = (cover: number) =>
  (cover - NEUTRAL_MOOD.cover) * 0.75 + Math.max(0, cover - 0.9) * 2

export function CloudSky({
  dark,
  speed,
  scale,
  mood = NEUTRAL_MOOD,
  className,
}: CloudSkyProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  // Die Schleife liest die Werte von hier, damit eine Änderung nie das
  // WebGL-Programm neu baut.
  const props = useRef({ dark, speed, scale, mood })
  useEffect(() => {
    props.current = { dark, speed, scale, mood }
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
      rtime: uniform('u_rtime'),
      resolution: uniform('u_resolution'),
      zenith: uniform('u_zenith'),
      horizon: uniform('u_horizon'),
      sun: uniform('u_sun'),
      cloud: uniform('u_cloud'),
      shade: uniform('u_shade'),
      scale: uniform('u_scale'),
      shift: uniform('u_shift'),
      gloom: uniform('u_gloom'),
      fog: uniform('u_fog'),
      rain: uniform('u_rain'),
      snow: uniform('u_snow'),
      drops: uniform('u_drops'),
      dropRes: uniform('u_dropRes'),
    }

    // Die Höhenkarte der Tropfen: eigene Einheit, nicht gekachelt, weich gefiltert.
    const dropTexture = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, dropTexture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
    gl.uniform1i(u.drops, 0)
    let rainSim: RainSim | null = null
    const dropCanvas = new DropCanvas()

    const resize = () => {
      const dpr =
        Math.min(window.devicePixelRatio || 1, 1) *
        (shown.rain > 0.001 ? RAIN_DENSITY : DENSITY)
      const width = Math.max(1, Math.round(canvas.clientWidth * dpr))
      const height = Math.max(1, Math.round(canvas.clientHeight * dpr))
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
      }
      gl.viewport(0, 0, width, height)
    }

    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    /** Die Ziele, wie Regler, Modus und Wetter sie gerade setzen. */
    const target = () => {
      const p = props.current
      return { speed: p.speed, scale: p.scale, night: p.dark ? 1 : 0, ...p.mood }
    }
    type Shown = ReturnType<typeof target>
    /** Was gerade zu sehen ist. Es läuft den Zielen weich nach. */
    let shown: Shown = target()
    const KEYS = Object.keys(shown) as (keyof Shown)[]
    const settled = () => {
      const t = target()
      return KEYS.every((key) => shown[key] === t[key])
    }

    let elapsed = 0
    /** Läuft im Takt der Zeit, nicht des Windes — für Regen und Schnee. */
    let weatherTime = 0
    let last: number | null = null
    let frame = 0
    let running = false

    const draw = (now: number) => {
      const frameDt = last === null ? 0 : Math.min((now - last) / 1000, 0.1)
      last = now
      const t = target()
      if (still) shown = t
      else {
        const next = { ...shown }
        for (const key of KEYS) next[key] = approach(shown[key], t[key], frameDt)
        shown = next
      }
      // Das Tempo wird aufaddiert, damit eine Änderung die Wolken nicht springen lässt.
      elapsed += frameDt * shown.speed
      weatherTime += frameDt

      // Tag und Nacht gehen ineinander über, statt umzuschalten.
      const tone = (key: keyof typeof SKY.light) =>
        mixVec3(hexToVec3(SKY.light[key]), hexToVec3(SKY.dark[key]), shown.night)
      resize()
      gl.uniform1f(u.time, elapsed)
      gl.uniform1f(u.rtime, weatherTime)
      gl.uniform2f(u.resolution, canvas.width, canvas.height)
      gl.uniform3fv(u.zenith, tone('zenith'))
      gl.uniform3fv(u.horizon, tone('horizon'))
      gl.uniform3fv(u.sun, tone('sun'))
      gl.uniform3fv(u.cloud, tone('cloud'))
      gl.uniform3fv(u.shade, tone('shade'))
      gl.uniform1f(u.scale, shown.scale)
      gl.uniform1f(u.shift, shiftFor(shown.cover))
      gl.uniform1f(u.gloom, shown.gloom)
      gl.uniform1f(u.fog, shown.fog)
      gl.uniform1f(u.rain, shown.rain)
      gl.uniform1f(u.snow, shown.snow)

      if (shown.rain > 0.001) {
        // Die Tropfenfläche ist halb so fein wie das Bild: Die Brechung ist
        // weich, und die Tropfen sind trotzdem scharf genug.
        const tw = Math.max(8, Math.round(canvas.width * DROP_SCALE))
        const th = Math.max(8, Math.round(canvas.height * DROP_SCALE))
        if (!rainSim) {
          rainSim = new RainSim(tw, th, 1)
          // Die Scheibe ist schon eine Weile nass, wenn man hinsieht.
          rainSim.warm(shown.rain, 45)
        }
        rainSim.resize(tw, th)
        rainSim.step(frameDt, shown.rain)
        dropCanvas.resize(tw, th)
        dropCanvas.render(rainSim.drops)
        gl.bindTexture(gl.TEXTURE_2D, dropTexture)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, dropCanvas.canvas)
        gl.uniform2f(u.dropRes, tw, th)
      } else {
        // Ohne Regen beginnt die nächste Scheibe frisch.
        rainSim = null
      }
      gl.drawArrays(gl.TRIANGLES, 0, 6)
    }

    /**
     * Steht das Bild, läuft keine Schleife — ein Standbild kostet nichts.
     * Solange ein Übergang läuft, steht es noch nicht.
     */
    const frozen = () => still || document.hidden || (props.current.speed <= 0 && settled())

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

  // Ein geänderter Regler, ein Moduswechsel oder anderes Wetter muss das
  // Standbild neu zeichnen lassen.
  const { cover, gloom, fog, rain, snow } = mood
  useEffect(() => {
    wake.current?.()
  }, [dark, speed, scale, cover, gloom, fog, rain, snow])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={className}
      style={{ display: 'block', width: '100%', height: '100%' }}
    />
  )
}
