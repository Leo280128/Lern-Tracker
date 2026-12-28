import { useEffect, useRef } from 'react'
import { compileShader, hexToVec3, releaseContext } from '../lib/webgl'
import { NEUTRAL_MOOD, type SkyMood } from '../lib/weather'
import { approach, mixVec3 } from '../lib/ease'
import { RainGlass } from '../lib/rainGlass'
import { SnowField } from '../lib/snowField'
import { TitlebarTint } from '../lib/titlebar'
import { SUN_AT, SUN_REACH, SunRays } from '../lib/sunRays'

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
 * statt weißer, Nebel. Bei Regen steht davor eine Fensterscheibe, außen nass
 * (`rainGlass`), bei Schnee fallen Flocken durch den Raum davor (`snowField`).
 * Ohne `mood` ist es der Himmel ohne Wetter.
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
  /** Wie schnell der Schnee fällt. 1 ist so schnell wie in echt. */
  snowSpeed?: number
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
/** Bei Regen und Schnee liegt der Himmel außerhalb der Schärfe. */
const BACK_SKY_DENSITY = 0.5
/** Tropfen und Flocken sind gestochen scharf, aber nie mehr Bildpunkte als das. */
const SHARP_MAX_PIXELS = 5_800_000
/** Höchstens so viele Bilder in der Sekunde. */
const FPS = 30
/** Fallende Tropfen und Flocken sieht man ruckeln, Wolken nicht. */
const FALL_FPS = 60
/** Kommt das Gerät nicht nach, werden Scheibe und Flocken gröber gerechnet, bis hier. */
const MIN_QUALITY = 0.5
/** Auf diesem Platz liegt das Licht der Sonnenstrahlen; Scheibe und Schnee nutzen 0 und 1. */
const LIGHT_UNIT = 2
/** So lange dauert es, bis die Scheibe nass aussieht oder wieder trocken ist. */
const WET_SECONDS = 1.6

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
  // Die Uhr für den Regen. Sie läuft im Takt der Zeit, nicht des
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
  // Wie weit die Wolkendecke bei Regen und Schnee aufreißt.
  uniform float u_open;
  // Wie weit es nach Schnee aussieht, 0 bis 1.
  uniform float u_snowy;
  // Wie kräftig Sonnenstrahlen in der Luft stehen, und wo Licht durchkommt.
  uniform float u_beams;
  uniform sampler2D u_light;
  // Erster Durchgang: Statt des Himmels nur ablegen, wo Wolken sind.
  uniform bool u_map;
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

  float aspectOf() {
    return u_resolution.x / max(u_resolution.y, 1.0);
  }

  // Der Himmel mit seinen Wolken, ohne Niederschlag.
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
    color += u_sun * exp(-length(p - sunAt) * 2.4) * 0.32 * (1.0 - u_gloom)
      * (1.0 - min(1.0, u_beams * 1.1));

    // Graue Wolken sind dunkler und haben weniger Blau.
    vec3 cloudC = u_cloud * (1.0 - 0.4 * u_gloom);
    vec3 shadeC = mix(u_shade, vec3(dot(u_shade, vec3(0.299, 0.587, 0.114))), u_gloom * 0.6)
      * (1.0 - 0.45 * u_gloom);

    float size = 2.4 / u_scale;
    // Bei Regen und Schnee reißt die Decke auf: Bei voller Bedeckung wäre sie
    // eine einzige graue Fläche, und man sähe keine Wolken mehr.
    float shift = u_shift * (1.0 - 0.66 * u_open);
    // In den Lücken steht eine höhere, hellere Schicht, kein blauer Himmel.
    vec3 veil = mix(cloudC, vec3(dot(cloudC, vec3(0.299, 0.587, 0.114))), 0.4) * vec3(1.04, 1.06, 1.09);
    if (u_open > 0.001) veil *= 1.0 + 0.3 * (fbm(p * size * 0.8 + vec2(41.7 - t * 0.03, 9.2), t) - 0.5);
    color = mix(color, veil, 0.94 * u_open);
    // Schnee streut das Licht: Seine Wolken haben weichere Ränder, und nachts
    // sind auch die dunklen milchig.
    float soft = u_open * (0.5 + 0.5 * u_snowy);

    // Hinten: klein, blass, langsam.
    vec2 far = p * size * 1.8 + vec2(17.3 - t * 0.05, 5.9);
    float back = smoothstep(0.54 - shift, 0.7 - shift, fbm(far, t));
    color = mix(color, mix(color, cloudC, 0.7), back * 0.6);

    // Vorn: groß und schneller.
    vec2 near = p * size + vec2(-t * 0.085, 0.0);
    float body = fbm(near, t);
    float mask = smoothstep(0.5 - shift - 0.04 * soft, 0.64 - shift + 0.1 * soft, body);

    if (mask > 0.001) {
      // Licht von oben rechts: Nimmt die Wolke zur Sonne hin ab, liegt
      // hier ihre beleuchtete Seite; nimmt sie zu, ist es die Unterseite.
      float toward = fbm(near + vec2(0.07, 0.1), t);
      float lit = clamp(0.55 + (body - toward) * 6.0, 0.0, 1.0);
      float thick = smoothstep(0.56 - shift * 0.7, 0.8 - shift * 0.7, body);
      vec3 cloud = mix(shadeC, cloudC, clamp(lit * 0.75 + (1.0 - thick) * 0.45, 0.0, 1.0));
      color = mix(color, cloud, mask);
    }

    // Nebel hüllt alles in dasselbe milchige Grau.
    vec3 fogC = mix(u_horizon, u_cloud, 0.6) * (1.0 - 0.3 * u_gloom);
    if (u_open > 0.001) {
      // Die nasse Luft nimmt den Wolken nur wenig Kontrast.
      vec3 cover = mix(fogC, vec3(dot(fogC, vec3(0.3, 0.6, 0.1))), 0.35);
      cover *= mix(0.9, 1.1, smoothstep(0.15, 1.0, uv.y));
      color = mix(color, cover, 0.12 * u_open);
    }
    color = mix(color, fogC, u_fog * 0.75);
    return color;
  }

  const vec2 SUN = vec2(${SUN_AT[0].toFixed(3)}, ${SUN_AT[1].toFixed(3)});
  const vec2 REACH = vec2(${SUN_REACH[0].toFixed(3)}, ${SUN_REACH[1].toFixed(3)});

  // Was der Sonne im Weg steht. Rund um sie, über dem Fenster, treiben Wolken,
  // die man nicht sieht: Ohne sie gäbe es an einem klaren Tag keine Strahlen.
  float blocking(vec2 uv) {
    float aspect = aspectOf();
    vec2 p = uv - 0.5;
    p.x *= aspect;
    vec2 near = p * 2.4 / u_scale + vec2(-u_time * 0.085, 0.0);
    float seen = smoothstep(0.5 - u_shift, 0.64 - u_shift, fbm(near, u_time));
    float d = length((uv - SUN) * vec2(aspect, 1.0));
    float ring = smoothstep(0.13, 0.17, d) * (1.0 - smoothstep(0.27, 0.33, d));
    vec2 q = p * 21.0 + vec2(31.7 - u_time * 0.07, 8.3);
    float hidden = smoothstep(0.38, 0.6, fbm(q, u_time * 0.6));
    return max(seen * 0.25, ring * hidden);
  }

  // Dunst leuchtet am hellsten, wo man fast in die Sonne schaut.
  vec3 beams(vec3 color, vec2 uv) {
    float far = length((uv - SUN) * vec2(aspectOf(), 1.0));
    float haze = exp(-far * 0.85) + 1.8 * exp(-far * 4.5);
    // Auch der Schatten liegt im Dunst und ist aufgehellt, sonst sähe jeder
    // Strahl aus wie ein Scheinwerfer.
    float light = 0.25 + 0.75 * texture2D(u_light, uv / REACH).r;
    vec3 glow = u_sun * light * haze * u_beams;
    return 1.0 - (1.0 - color) * (1.0 - min(glow, 1.0));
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

  void main() {
    if (u_map) {
      gl_FragColor = vec4(vec3(blocking(vUv * REACH)), 1.0);
      return;
    }
    float aspect = aspectOf();
    vec3 color = sky(vUv);
    if (u_beams > 0.001) color = beams(color, vUv);

    if (u_rain > 0.001) {
      vec3 rainC = mix(u_cloud, vec3(0.88, 0.94, 1.0), 0.6);
      // Scharf gestellt ist auf die Scheibe; der Regen dahinter ist nur ein Hauch.
      color = mix(color, rainC, rainStreaks(vUv, aspect) * 0.15);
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

/** Weicher Anfang, weiches Ende. */
const smooth = (x: number) => x * x * (3 - 2 * x)

export function CloudSky({
  dark,
  speed,
  scale,
  snowSpeed = 0.5,
  mood = NEUTRAL_MOOD,
  className,
}: CloudSkyProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  // Die Schleife liest die Werte von hier, damit eine Änderung nie das
  // WebGL-Programm neu baut.
  const props = useRef({ dark, speed, scale, snowSpeed, mood })
  useEffect(() => {
    props.current = { dark, speed, scale, snowSpeed, mood }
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
    gl.bindAttribLocation(program, 0, 'position')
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
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)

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
      open: uniform('u_open'),
      snowy: uniform('u_snowy'),
      beams: uniform('u_beams'),
      light: uniform('u_light'),
      map: uniform('u_map'),
    }

    // Die nasse Scheibe entsteht erst, wenn es zum ersten Mal regnet.
    let glass: RainGlass | null | undefined
    /** Die Scheibe, solange sie zu sehen ist oder gerade nass wird. */
    let pane: RainGlass | null = null
    /** Wie weit die nasse Scheibe eingeblendet ist, 0 bis 1. */
    let wet = 0
    // Der Schnee ebenso erst beim ersten Mal.
    let snowfield: SnowField | null | undefined
    /** Der Schnee, solange welcher fällt. */
    let field: SnowField | null = null

    // Und die Strahlen, sobald die Sonne scheint.
    let rays: SunRays | null | undefined
    const bar = new TitlebarTint(gl)

    /** Schärfe der Scheibe, 1 ist voll. Flüssig geht vor scharf. */
    let quality = 1
    let frames = 0
    let spent = 0
    /** Bildzeit und Schärfe vor den letzten Verkleinerungen, und wie viele es waren. */
    let before = 0
    let sharper = 1
    let steps = 0
    let fixed = false
    const watchPace = (ms: number) => {
      // Lange Pausen (Tab im Hintergrund) sagen nichts über das Tempo.
      if (fixed || ms > 250) return
      frames += 1
      spent += ms
      if (frames < 60) return
      const mean = spent / frames
      frames = 0
      spent = 0
      if (mean <= 25) {
        steps = 0
        return
      }
      // Bilder kommen nur im Takt des Bildschirms: Ein Schritt allein kann
      // helfen, ohne dass man es sieht. Erst nach zweien wird geurteilt.
      if (steps >= 2 && mean > before * 0.9) {
        // Das Gerät deckelt die Bildrate selbst, etwa im Stromsparmodus.
        // Weniger Bildpunkte bringen dann nichts, also lieber scharf.
        quality = sharper
        fixed = true
        return
      }
      if (quality <= MIN_QUALITY) return
      if (steps === 0 || steps >= 2) {
        before = mean
        sharper = quality
        steps = 0
      }
      quality = Math.max(MIN_QUALITY, quality * 0.8)
      steps += 1
    }

    const resize = () => {
      const area = Math.max(1, canvas.clientWidth * canvas.clientHeight)
      const dpr =
        pane || field
          ? Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(SHARP_MAX_PIXELS / area)) * quality
          : Math.min(window.devicePixelRatio || 1, 1) * DENSITY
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
      return { speed: p.speed, scale: p.scale, pace: p.snowSpeed, night: p.dark ? 1 : 0, ...p.mood }
    }
    type Shown = ReturnType<typeof target>
    /** Was gerade zu sehen ist. Es läuft den Zielen weich nach. */
    let shown: Shown = target()
    const KEYS = Object.keys(shown) as (keyof Shown)[]
    const settled = () => {
      const t = target()
      // Ohne Unterstützung für die Scheibe (null) gibt es nichts abzuwarten.
      const paneDone = t.rain > 0 ? glass === null || wet === 1 : wet === 0
      return paneDone && KEYS.every((key) => shown[key] === t[key])
    }

    // Jeder Besuch beginnt mit anderen Wolken. Ein Standbild bleibt dagegen immer gleich.
    let elapsed = still || props.current.speed <= 0 ? 0 : Math.random() * 600
    /** Läuft im Takt der Zeit, nicht des Windes — für Regen und Schnee. */
    let weatherTime = 0
    let last: number | null = null
    let frame = 0
    let running = false

    const draw = (now: number) => {
      if (last !== null && ((pane && wet > 0) || field)) watchPace(now - last)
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
      // Bei Schnee sieht man an den Flocken, wie schnell die Zeit vergeht; dann
      // dürfen die Wolken nicht im Zeitraffer ziehen.
      const snowy = Math.min(1, shown.snow * 4)
      elapsed += frameDt * shown.speed * (1 - 0.6 * snowy)
      weatherTime += frameDt

      // Tag und Nacht gehen ineinander über, statt umzuschalten.
      const tone = (key: keyof typeof SKY.light) =>
        mixVec3(hexToVec3(SKY.light[key]), hexToVec3(SKY.dark[key]), shown.night)
      const raining = t.rain > 0
      if (raining && glass === undefined && buffer) glass = RainGlass.create(gl, buffer)
      // Nach dem Regen bleibt sie, bis sie ausgeblendet ist.
      if (raining || wet > 0) pane = glass ?? null
      else if (pane) {
        pane.dry()
        pane = null
        frames = spent = steps = 0
      }
      if (t.snow > 0 && snowfield === undefined && buffer) snowfield = SnowField.create(gl, buffer)
      if (shown.snow > 0) field = snowfield ?? null
      else if (field) {
        field.clear()
        field = null
        frames = spent = steps = 0
      }
      resize()
      const skyWidth = Math.max(8, Math.round(canvas.clientWidth * BACK_SKY_DENSITY))
      const skyHeight = Math.max(8, Math.round(canvas.clientHeight * BACK_SKY_DENSITY))
      if (t.sun > 0 && rays === undefined) rays = SunRays.create(gl)
      const beams = rays && shown.sun > 0 ? rays : null
      const back = pane ?? field

      gl.useProgram(program)
      gl.uniform1f(u.time, elapsed)
      gl.uniform1f(u.rtime, weatherTime)
      gl.uniform2f(
        u.resolution,
        back ? skyWidth : canvas.width,
        back ? skyHeight : canvas.height,
      )
      gl.uniform3fv(u.zenith, tone('zenith'))
      gl.uniform3fv(u.horizon, tone('horizon'))
      gl.uniform3fv(u.sun, tone('sun'))
      gl.uniform3fv(u.cloud, tone('cloud'))
      gl.uniform3fv(u.shade, mixVec3(tone('shade'), tone('cloud'), 0.15 * snowy * shown.night))
      gl.uniform1f(u.scale, shown.scale)
      gl.uniform1f(u.shift, shiftFor(shown.cover))
      gl.uniform1f(u.gloom, shown.gloom)
      gl.uniform1f(u.fog, shown.fog)
      gl.uniform1f(u.rain, shown.rain)
      // Eine geschlossene Decke wäre bei beidem nur eine graue Fläche.
      gl.uniform1f(u.open, Math.max(pane ? smooth(wet) : 0, snowy))
      gl.uniform1f(u.snowy, snowy)

      gl.uniform1f(u.beams, beams ? shown.sun * (1 - 0.08 * shown.night) : 0)
      gl.uniform1i(u.light, LIGHT_UNIT)

      if (beams) {
        beams.beginClouds(canvas.clientWidth / Math.max(1, canvas.clientHeight))
        // Die Ablage darf nicht zugleich gelesen und beschrieben werden.
        gl.activeTexture(gl.TEXTURE0 + LIGHT_UNIT)
        gl.bindTexture(gl.TEXTURE_2D, null)
        gl.uniform1i(u.map, 1)
        gl.drawArrays(gl.TRIANGLES, 0, 6)
        beams.cast(LIGHT_UNIT)
        gl.useProgram(program)
      }
      gl.uniform1i(u.map, 0)
      if (back) back.beginSky(skyWidth, skyHeight)
      else gl.viewport(0, 0, canvas.width, canvas.height)
      gl.drawArrays(gl.TRIANGLES, 0, 6)

      const { clientWidth, clientHeight } = canvas
      if (field) {
        field.step(
          still ? 0 : frameDt,
          shown.snow,
          clientWidth / Math.max(1, clientHeight),
          shown.pace,
        )
        // Trocknet die Scheibe noch, fällt der Schnee dahinter.
        const w = pane ? skyWidth : canvas.width
        const h = pane ? skyHeight : canvas.height
        if (!pane) field.showSky(w, h)
        const dim = 1 - 0.12 * shown.gloom
        const flake = mixVec3([0.97, 0.98, 1], [0.6, 0.67, 0.8], shown.night)
        const haze = mixVec3(tone('horizon'), tone('cloud'), 0.7)
        field.render(w, h, w / Math.max(1, clientWidth), {
          flake: [flake[0] * dim, flake[1] * dim, flake[2] * dim],
          haze: [haze[0] * dim, haze[1] * dim, haze[2] * dim],
        })
      }

      if (pane) {
        const ready = pane.step(frameDt, shown.rain, clientWidth, clientHeight, t.rain, still)
        const change = frameDt / WET_SECONDS
        if (still) wet = raining ? 1 : 0
        else wet = Math.min(1, Math.max(0, wet + (raining && ready ? change : raining ? 0 : -change)))
        const [sr, sg, sb] = tone('sun')
        const glow = 0.3 - 0.12 * shown.night
        pane.render(canvas.width, canvas.height, {
          // Beim Aufziehen und Abklingen blendet die Scheibe weich ein und aus.
          wet: smooth(wet),
          glow: [sr * glow, sg * glow, sb * glow],
        })
      }
      bar.follow(now, !settled(), frozen())
    }

    /**
     * Steht das Bild, läuft keine Schleife — ein Standbild kostet nichts.
     * Solange ein Übergang läuft, steht es noch nicht.
     */
    const frozen = () => still || document.hidden || (props.current.speed <= 0 && settled())

    // Etwas Luft unter dem Abstand zweier Bilder, sonst fällt bei 60 Hz
    // jedes zweite Bild knapp durch und es werden 20 statt 30.
    const gap = () => 1000 / (pane || field ? FALL_FPS : FPS) - 4

    const loop = (now: number) => {
      const stop = frozen()
      if (stop || last === null || now - last >= gap()) draw(now)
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
      glass?.dispose()
      snowfield?.dispose()
      rays?.dispose()
      bar.release()
      gl.deleteBuffer(buffer)
      gl.deleteProgram(program)
      releaseContext(gl, canvas)
    }
  }, [])

  // Ein geänderter Regler, ein Moduswechsel oder anderes Wetter muss das
  // Standbild neu zeichnen lassen.
  const { cover, gloom, fog, rain, snow, sun } = mood
  useEffect(() => {
    wake.current?.()
  }, [dark, speed, scale, snowSpeed, cover, gloom, fog, rain, snow, sun])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={className}
      style={{ display: 'block', width: '100%', height: '100%' }}
    />
  )
}
