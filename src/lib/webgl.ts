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

/** Zwei Shader zu einem Programm verbinden; `attributes` bekommen der Reihe nach ihre Plätze. */
export function linkProgram(
  gl: WebGLRenderingContext,
  vertexSource: string,
  fragmentSource: string,
  attributes: string[],
): WebGLProgram | null {
  const program = gl.createProgram()
  const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexSource)
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource)
  if (!program || !vertex || !fragment) return null
  gl.attachShader(program, vertex)
  gl.attachShader(program, fragment)
  attributes.forEach((name, index) => gl.bindAttribLocation(program, index, name))
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    if (!gl.isContextLost()) console.warn('Shader:', gl.getProgramInfoLog(program))
    return null
  }
  return program
}

/** Eine Ablage auf der Grafikkarte, in die man zeichnen und aus der man lesen kann. */
export interface Target {
  texture: WebGLTexture | null
  frame: WebGLFramebuffer | null
  width: number
  height: number
}

export function createTarget(gl: WebGLRenderingContext): Target {
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  return { texture, frame: gl.createFramebuffer(), width: 0, height: 0 }
}

/** Ab hier wird in `target` gezeichnet; seine Größe passt sich an. */
export function drawInto(
  gl: WebGLRenderingContext,
  target: Target,
  width: number,
  height: number,
): void {
  gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame)
  if (target.width !== width || target.height !== height) {
    target.width = width
    target.height = height
    gl.bindTexture(gl.TEXTURE_2D, target.texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      target.texture,
      0,
    )
  }
  gl.viewport(0, 0, width, height)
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
