import { useEffect, useRef } from 'react'
import { compileShader, hexToVec3, releaseContext } from '../lib/webgl'
import { NEUTRAL_MOOD, type SkyMood } from '../lib/weather'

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
  /** Filmkorn. */
  noise: number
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
  uniform float u_noise;
  // Das Wetter. Mit 0 überall ist es der Himmel von früher.
  uniform float u_shift;
  uniform float u_gloom;
  uniform float u_fog;
  uniform float u_rain;
  uniform float u_snow;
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

  // Schnee: runde Flocken, die schaukelnd sinken.
  float snowFall(vec2 uv, float aspect) {
    vec2 s = vec2(uv.x * aspect, uv.y);
    float sum = 0.0;
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float cells = 9.0 + fi * 7.0;
      vec2 q = s * cells;
      q.y += u_rtime * (0.6 + fi * 0.3);
      q.x += sin(q.y * 0.6 + fi * 2.0 + u_rtime * 0.4) * 0.4;
      vec2 id = floor(q);
      vec2 f = fract(q);
      if (hash(id + fi * 17.0) < u_snow * 0.5) {
        vec2 c = vec2(0.2 + 0.6 * hash(id + 3.1 + fi), 0.2 + 0.6 * hash(id + 7.7 + fi));
        float r = 0.1 + 0.08 * hash(id + 9.3);
        sum += smoothstep(r, r * 0.3, length(f - c)) * (0.95 - fi * 0.18);
      }
    }
    return clamp(sum, 0.0, 1.0);
  }

  // Wie ein Wassertropfen auf Glas aussieht, aus seinem Ort d im Tropfen
  // (Länge 0 in der Mitte, 1 am Rand): Das Bild dahinter erscheint
  // kopfstehend und zusammengedrängt (lens), oben liegt ein dunkler Rand, weil
  // die Kante dort das Licht wegbricht, unten sammelt sich eine helle Kaustik,
  // und ein scharfer Glanzpunkt zeigt, woher das Licht kommt.
  void dropLight(vec2 d, float len, float r, out vec2 lens, out float shade) {
    lens = -d * r * 3.6;
    float spec = smoothstep(0.3, 0.0, length(d - vec2(-0.36, 0.42)));
    float glint = smoothstep(0.16, 0.0, length(d - vec2(0.42, -0.5))) * 0.35;
    float rim = smoothstep(0.6, 1.0, len);
    float up = smoothstep(-0.2, 0.8, d.y);
    float low = smoothstep(0.2, -0.8, d.y);
    shade = spec * 0.7 + glint + rim * low * 0.24 - rim * up * 0.34 - 0.04;
  }

  // Ein Tropfen auf der Scheibe je Zelle. Er wächst, steht und verdunstet.
  // Dahinter fällt ein weicher Schatten aufs Glas.
  void dropLayer(vec2 s, float cells, float seed, float dens, float size,
                 out vec2 lens, out float mask, out float shade) {
    lens = vec2(0.0);
    mask = 0.0;
    shade = 0.0;
    vec2 q = s * cells;
    vec2 id = floor(q);
    vec2 f = fract(q);
    float h1 = hash(id + seed);
    float h2 = hash(id + seed + 11.7);
    float h3 = hash(id + seed + 23.1);
    float h4 = hash(id + seed + 41.3);
    if (h1 > u_rain * dens) return;

    float life = fract(u_rtime * 0.03 * (0.6 + h4) + h4 * 5.0);
    float grow = smoothstep(0.0, 0.1, life) * (1.0 - smoothstep(0.72, 1.0, life));
    vec2 c = vec2(0.3 + 0.4 * h2, 0.3 + 0.4 * h3);

    float r = size * (0.55 + 0.45 * fract(h1 * 37.0)) * grow;
    if (r < 0.01) return;
    vec2 d = (f - c) / r;
    d.y *= 0.94;
    float len = length(d);
    if (len >= 1.0) {
      float sh = length(d - vec2(0.1, -0.16));
      if (sh < 1.25) {
        mask = smoothstep(1.25, 1.0, sh) * 0.28;
        shade = -0.2;
      }
      return;
    }

    mask = smoothstep(1.0, 0.9, len);
    dropLight(d, len, r / cells, lens, shade);
  }

  // Läufer: ein Tropfen pro Spalte, der in Absätzen die Scheibe hinunterrollt.
  // Unten ist er rund, oben zieht er sich zur Spur aus. Hinter ihm bleibt ein
  // schmaler, geklärter Streifen und eine Kette kleiner Perlen, die nach und
  // nach verdunsten. Der Weg pendelt leicht.
  void runLayer(vec2 s, float cols, float seed,
                out vec2 lens, out float mask, out float shade) {
    lens = vec2(0.0);
    mask = 0.0;
    shade = 0.0;
    float id = floor(s.x * cols);
    if (hash(vec2(id, seed)) > u_rain * 0.5) return;

    float period = 15.0 + 8.0 * hash(vec2(id, seed + 5.0));
    float ph = u_rtime / period + hash(vec2(id, seed + 9.0));
    float cyc = floor(ph);
    float t = fract(ph);
    float tau = t * period;
    float h2 = hash(vec2(id + cyc * 7.31, seed + 13.0));
    float h3 = hash(vec2(id - cyc * 3.17, seed + 29.0));

    // Der Weg besteht aus Rucken: Der Tropfen klebt, reißt los, beschleunigt,
    // bleibt wieder hängen. Große Tropfen kommen weiter als kleine.
    float y0 = 0.3 + 0.7 * h2;
    float far = 0.7 + 0.8 * h3;
    float headY = y0;
    float tcur = 0.9;
    float bump = 0.0;
    float travelled = 0.0;
    for (int i = 0; i < 6; i++) {
      float fi = float(i);
      float gap = 0.35 + 1.7 * hash(vec2(id + cyc * 5.13 + fi * 1.9, seed + 41.0));
      float dur = 0.3 + 0.55 * hash(vec2(id - cyc * 2.71 + fi * 3.3, seed + 53.0));
      float dist = (0.05 + 0.13 * hash(vec2(id + cyc * 1.37 + fi * 2.2, seed + 67.0))) * far;
      float start = tcur + gap;
      float u = clamp((tau - start) / dur, 0.0, 1.0);
      // Langsam anreißen, schnell werden, zum Schluss abbremsen.
      float e = mix(u * u, u * u * (3.0 - 2.0 * u), 0.55);
      headY -= dist * e;
      travelled += dist * e;
      if (u > 0.0 && u < 1.0) bump = sin(u * 3.14159);
      tcur = start + dur;
    }
    float cell = 1.0 / cols;
    float phase = h3 * 6.28;
    float xh = (id + 0.5 + 0.16 * sin(headY * 11.0 + phase)) * cell
             + 0.1 * cell * sin(tau * 31.0 + h2 * 6.0) * bump;

    float alive = smoothstep(0.0, 0.06, t) * (1.0 - smoothstep(0.85, 1.0, t));
    // Er wird kleiner, je mehr Wasser er in der Spur lässt.
    float R = (0.011 + 0.007 * h2) * smoothstep(0.0, 0.06, t)
            * (1.0 - 0.35 * clamp(travelled / 0.8, 0.0, 1.0));

    // Kopf: Im Stillstand fast rund, in Fahrt gestreckt mit spitzem Oberteil.
    vec2 d = vec2(s.x - xh, (s.y - headY) * mix(0.92, 0.66, bump)) / max(R, 0.0001);
    d.x *= 1.0 + mix(0.15, 0.7, bump) * max(d.y, 0.0);
    float len = length(d);
    if (R > 0.002) {
      if (len < 1.0) {
        mask = smoothstep(1.0, 0.9, len) * alive;
        dropLight(d, len, R, lens, shade);
        return;
      }
      float sh = length(d - vec2(0.1, -0.16));
      if (sh < 1.25) {
        mask = smoothstep(1.25, 1.0, sh) * 0.28 * alive;
        shade = -0.2;
      }
    }

    float above = s.y - headY;
    float path = y0 - headY;
    if (above <= 0.0 || above >= path) return;

    // Perlen am Weg: kleine Tropfen, die der große zurückgelassen hat.
    float spacing = 0.05;
    float k = floor(above / spacing);
    float hb = hash(vec2(id * 3.1 + cyc * 5.7 + k, seed + 77.0));
    if (hb < 0.5) {
      float by = headY + (k + 0.25 + 0.5 * hash(vec2(k, id + seed))) * spacing;
      float bx = (id + 0.5 + 0.16 * sin(by * 11.0 + phase)) * cell
               + (hash(vec2(k + 9.0, id + seed)) - 0.5) * cell * 0.4;
      float br = R * (0.2 + 0.3 * hash(vec2(k - 4.0, id)));
      vec2 db = vec2(s.x - bx, s.y - by) / br;
      float lb = length(db);
      float fade = 1.0 - smoothstep(0.1, 0.55, above);
      if (lb < 1.0 && fade > 0.0) {
        mask = smoothstep(1.0, 0.8, lb) * fade * alive;
        dropLight(db, lb, br, lens, shade);
        return;
      }
    }

    // Streifen: dünn, klar, oben ausgetrocknet.
    float xc = (id + 0.5 + 0.16 * sin(s.y * 11.0 + phase)) * cell;
    float w = R * (0.5 - 0.3 * smoothstep(0.0, 0.4, above));
    float across = abs(s.x - xc) / max(w, 0.0001);
    if (across < 1.0) {
      mask = smoothstep(1.0, 0.55, across) * (1.0 - smoothstep(0.0, 0.5, above)) * 0.5 * alive;
      lens = vec2((s.x - xc) * 0.8, 0.0);
      shade = 0.1 - across * across * 0.3;
    }
  }

  vec3 glassDrops(vec3 color, vec2 uv, float aspect) {
    vec2 s = vec2(uv.x * aspect, uv.y);
    for (int i = 0; i < 4; i++) {
      float cells = 24.0;
      float seed = 3.0;
      float dens = 0.12;
      float size = 0.2;
      if (i == 1) { cells = 12.0; seed = 71.0; size = 0.22; }
      if (i == 2) { cells = 7.0; seed = 149.0; size = 0.17; }
      // Feiner Beschlag: sehr viele winzige Tropfen.
      if (i == 3) { cells = 52.0; seed = 233.0; dens = 0.3; size = 0.16; }
      vec2 lens;
      float mask;
      float shade;
      dropLayer(s, cells, seed, dens, size, lens, mask, shade);
      if (mask > 0.0) {
        vec3 seen = sky(clamp(uv + vec2(lens.x / aspect, lens.y), 0.0, 1.0));
        seen = shade >= 0.0 ? seen + vec3(shade) : seen * (1.0 + shade);
        color = mix(color, seen, mask);
      }
    }
    for (int j = 0; j < 2; j++) {
      float cols = j == 0 ? 7.0 : 12.0;
      float seed = j == 0 ? 211.0 : 307.0;
      vec2 lens;
      float mask;
      float shade;
      runLayer(s, cols, seed, lens, mask, shade);
      if (mask > 0.0) {
        vec3 seen = sky(clamp(uv + vec2(lens.x / aspect, lens.y), 0.0, 1.0));
        seen = shade >= 0.0 ? seen + vec3(shade) : seen * (1.0 + shade);
        color = mix(color, seen, mask);
      }
    }
    return color;
  }

  void main() {
    float aspect = aspectOf();
    vec3 color = sky(vUv);

    if (u_rain > 0.001) {
      vec3 rainC = mix(u_cloud, vec3(0.88, 0.94, 1.0), 0.6);
      color = mix(color, rainC, rainStreaks(vUv, aspect) * 0.5);
      color = glassDrops(color, vUv, aspect);
    }
    if (u_snow > 0.001) {
      vec3 snowC = mix(u_cloud, vec3(1.0), 0.7);
      color = mix(color, snowC, snowFall(vUv, aspect) * 0.9);
    }

    if (u_noise > 0.001) {
      float g = grain(vUv * 200.0 + u_time * 0.1);
      color *= 1.0 - u_noise * 0.4 + u_noise * g * 0.4;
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
  noise,
  mood = NEUTRAL_MOOD,
  className,
}: CloudSkyProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  // Die Schleife liest die Werte von hier, damit eine Änderung nie das
  // WebGL-Programm neu baut.
  const props = useRef({ dark, speed, scale, noise, mood })
  props.current = { dark, speed, scale, noise, mood }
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
      noise: uniform('u_noise'),
      shift: uniform('u_shift'),
      gloom: uniform('u_gloom'),
      fog: uniform('u_fog'),
      rain: uniform('u_rain'),
      snow: uniform('u_snow'),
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
    /** Läuft im Takt der Zeit, nicht des Windes — für Regen und Schnee. */
    let weatherTime = 0
    let last: number | null = null
    let frame = 0
    let running = false

    const draw = (now: number) => {
      const p = props.current
      // Das Tempo wird aufaddiert, damit eine Änderung die Wolken nicht springen lässt.
      if (last !== null) {
        const dt = Math.min((now - last) / 1000, 0.1)
        elapsed += dt * p.speed
        weatherTime += dt
      }
      last = now

      const sky = p.dark ? SKY.dark : SKY.light
      resize()
      gl.uniform1f(u.time, elapsed)
      gl.uniform1f(u.rtime, weatherTime)
      gl.uniform2f(u.resolution, canvas.width, canvas.height)
      gl.uniform3fv(u.zenith, hexToVec3(sky.zenith))
      gl.uniform3fv(u.horizon, hexToVec3(sky.horizon))
      gl.uniform3fv(u.sun, hexToVec3(sky.sun))
      gl.uniform3fv(u.cloud, hexToVec3(sky.cloud))
      gl.uniform3fv(u.shade, hexToVec3(sky.shade))
      gl.uniform1f(u.scale, p.scale)
      gl.uniform1f(u.noise, p.noise)
      gl.uniform1f(u.shift, shiftFor(p.mood.cover))
      gl.uniform1f(u.gloom, p.mood.gloom)
      gl.uniform1f(u.fog, p.mood.fog)
      gl.uniform1f(u.rain, p.mood.rain)
      gl.uniform1f(u.snow, p.mood.snow)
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

  // Ein geänderter Regler, ein Moduswechsel oder anderes Wetter muss das
  // Standbild neu zeichnen lassen.
  const { cover, gloom, fog, rain, snow } = mood
  useEffect(() => {
    wake.current?.()
  }, [dark, speed, scale, noise, cover, gloom, fog, rain, snow])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={className}
      style={{ display: 'block', width: '100%', height: '100%' }}
    />
  )
}
