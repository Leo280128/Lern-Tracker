/**
 * Eine weiche Kurve durch gleichmäßig verteilte Punkte.
 *
 * Die Steigungen stammen von Steffen: Zwischen zwei Punkten schwingt die
 * Kurve nie über sie hinaus. Das ist der Grund, warum hier keine
 * gewöhnliche Spline steht — eine solche würde nach einem hohen Tag
 * unter null durchhängen und damit eine Lernzeit zeigen, die es nie
 * gab. So liegt der höchste Punkt der Kurve genau auf dem höchsten Tag,
 * und der Lichtpunkt sitzt richtig.
 */

export interface CurveBox {
  /** Linker und rechter Rand der Zeichnung. */
  x0: number
  x1: number
  /** Oben liegt der Höchstwert, unten die Null. */
  top: number
  bottom: number
}

export interface Curve {
  /** Höhe an einer beliebigen Stelle. */
  at: (x: number) => number
  /** Die Stellen der einzelnen Punkte. */
  xs: number[]
  /** Die Höhen der einzelnen Punkte. */
  ys: number[]
  /** Stelle des höchsten Punktes. */
  peakX: number
  /** Nummer des höchsten Punktes. */
  peakIndex: number
  /** Der Weg für ein <path>. */
  path: string
}

const sign = (value: number): number => (value > 0 ? 1 : value < 0 ? -1 : 0)

/** Steigungen nach Steffen — monoton, ohne Überschwingen. */
export function slopes(ys: number[], h: number): number[] {
  const n = ys.length
  if (n < 2) return [0]
  const d: number[] = []
  for (let i = 0; i < n - 1; i++) d.push(((ys[i + 1] ?? 0) - (ys[i] ?? 0)) / h)
  const m: number[] = [d[0] ?? 0]
  for (let i = 1; i < n - 1; i++) {
    const a = d[i - 1] ?? 0
    const b = d[i] ?? 0
    m.push((sign(a) + sign(b)) * Math.min(Math.abs(a), Math.abs(b), 0.25 * Math.abs(a + b)))
  }
  m.push(d[n - 2] ?? 0)
  return m
}

/** Hermite-Stück zwischen zwei Punkten. */
function piece(y0: number, y1: number, m0: number, m1: number, h: number, t: number): number {
  const t2 = t * t
  const t3 = t2 * t
  return (
    (2 * t3 - 3 * t2 + 1) * y0 +
    (t3 - 2 * t2 + t) * h * m0 +
    (-2 * t3 + 3 * t2) * y1 +
    (t3 - t2) * h * m1
  )
}

/**
 * Legt die Kurve durch die Werte. Die Höhe misst sich immer von null bis
 * zum größten Wert: Zwei Stunden an einem Tag sollen doppelt so hoch
 * stehen wie eine, und nicht bloß „über dem kleinsten Tag“.
 */
export function buildCurve(values: number[], box: CurveBox): Curve {
  const n = values.length
  if (n === 0) {
    return { at: () => box.bottom, xs: [], ys: [], peakX: box.x0, peakIndex: 0, path: '' }
  }

  const peak = Math.max(...values)
  const scale = peak > 0 ? peak : 1
  const height = box.bottom - box.top
  const ys = values.map((value) => box.bottom - (Math.max(0, value) / scale) * height)
  const peakIndex = values.indexOf(peak)

  if (n === 1) {
    const y = ys[0] ?? box.bottom
    return {
      at: () => y,
      xs: [box.x0],
      ys,
      peakX: box.x0,
      peakIndex: 0,
      path: `M ${box.x0} ${y} L ${box.x1} ${y}`,
    }
  }

  const h = (box.x1 - box.x0) / (n - 1)
  const xs = values.map((_, index) => box.x0 + index * h)
  const m = slopes(ys, h)

  const at = (x: number): number => {
    const clamped = Math.max(box.x0, Math.min(box.x1, x))
    const t = (clamped - box.x0) / h
    const i = Math.max(0, Math.min(n - 2, Math.floor(t)))
    return piece(ys[i] ?? 0, ys[i + 1] ?? 0, m[i] ?? 0, m[i + 1] ?? 0, h, t - i)
  }

  // Als Bézier gezeichnet: Dieselbe Kurve wie `at`, aber in vier Zahlen je
  // Abschnitt statt in hundert abgetasteten Punkten.
  let path = `M ${(xs[0] ?? 0).toFixed(2)} ${(ys[0] ?? 0).toFixed(2)}`
  for (let i = 0; i < n - 1; i++) {
    const x0 = xs[i] ?? 0
    const y0 = ys[i] ?? 0
    const x1 = xs[i + 1] ?? 0
    const y1 = ys[i + 1] ?? 0
    const c0 = y0 + ((m[i] ?? 0) * h) / 3
    const c1 = y1 - ((m[i + 1] ?? 0) * h) / 3
    path += ` C ${(x0 + h / 3).toFixed(2)} ${c0.toFixed(2)} ${(x1 - h / 3).toFixed(2)} ${c1.toFixed(2)} ${x1.toFixed(2)} ${y1.toFixed(2)}`
  }

  return { at, xs, ys, peakX: xs[peakIndex] ?? box.x0, peakIndex, path }
}
