/**
 * Kleinkram, den beide bewegten Hintergründe brauchen: Farben für den
 * Shader umrechnen und Shader übersetzen.
 */

/** `#rrggbb` (oder `#rgb`) als drei Zahlen zwischen 0 und 1. */
export function hexToVec3(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  const full =
    h.length === 3
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h
  const n = Number.parseInt(full, 16)
  if (!Number.isFinite(n)) return [0, 0, 0]
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

/**
 * Einen Shader übersetzen. Scheitert das, steht der Grund im Log — sonst
 * sähe ein Tippfehler im Shader nur so aus, als wäre der Hintergrund aus.
 */
export function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
    console.warn('Shader:', gl.getShaderInfoLog(shader))
    gl.deleteShader(shader)
    return null
  }
  return shader
}

/**
 * Den Kontext sofort freigeben, statt auf den Müllsammler zu warten.
 * Wer auf dem iPad ein paarmal zwischen den Hintergründen wechselt, hätte
 * sonst bald mehr Kontexte offen, als Safari erlaubt.
 *
 * Aber nur, wenn die Leinwand wirklich weg ist: Im Entwicklungsmodus baut
 * React jeden Effekt zur Probe ab und gleich wieder auf, mit derselben
 * Leinwand — und ein verlorener Kontext käme dann nicht wieder.
 */
export function releaseContext(gl: WebGLRenderingContext, canvas: HTMLCanvasElement): void {
  if (canvas.isConnected) return
  gl.getExtension('WEBGL_lose_context')?.loseContext()
}
