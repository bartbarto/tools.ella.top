const VERT = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`

export type GlUniforms = {
  iResolution: [number, number, number]
  iTime: number
  iBass: number
  iMid: number
  iTreble: number
  iLevel: number
  iFFT: Uint8Array
}

export class GlShaderViz {
  private gl: WebGL2RenderingContext
  private program: WebGLProgram
  private fftTex: WebGLTexture
  private fftScratch: Uint8Array
  private attribs: { aPos: number }
  private uniforms: Record<string, WebGLUniformLocation | null>
  private canvas: HTMLCanvasElement

  constructor(canvas: HTMLCanvasElement, fragmentSource: string) {
    this.canvas = canvas
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: true })
    if (!gl) {
      throw new Error(
        'Could not create a WebGL2 context (the canvas may already be in use for 2D drawing).',
      )
    }
    this.gl = gl

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT)
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource)
    const program = gl.createProgram()
    if (!program) throw new Error('Could not create shader program.')
    gl.attachShader(program, vs)
    gl.attachShader(program, fs)
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) ?? 'Shader link failed.')
    }
    this.program = program

    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    )

    const aPos = gl.getAttribLocation(program, 'aPos')
    gl.enableVertexAttribArray(aPos)
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)

    this.attribs = { aPos }

    this.uniforms = {
      iResolution: gl.getUniformLocation(program, 'iResolution'),
      iTime: gl.getUniformLocation(program, 'iTime'),
      iBass: gl.getUniformLocation(program, 'iBass'),
      iMid: gl.getUniformLocation(program, 'iMid'),
      iTreble: gl.getUniformLocation(program, 'iTreble'),
      iLevel: gl.getUniformLocation(program, 'iLevel'),
      iFFT: gl.getUniformLocation(program, 'iFFT'),
    }

    const tex = gl.createTexture()
    if (!tex) throw new Error('Could not create FFT texture.')
    this.fftTex = tex
    this.fftScratch = new Uint8Array(512)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  }

  draw(uniforms: GlUniforms): void {
    const gl = this.gl
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const w = Math.floor(this.canvas.clientWidth * dpr)
    const h = Math.floor(this.canvas.clientHeight * dpr)
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w
      this.canvas.height = h
    }

    gl.viewport(0, 0, w, h)
    gl.useProgram(this.program)

    gl.uniform3f(
      this.uniforms.iResolution,
      uniforms.iResolution[0],
      uniforms.iResolution[1],
      uniforms.iResolution[2],
    )
    gl.uniform1f(this.uniforms.iTime, uniforms.iTime)
    gl.uniform1f(this.uniforms.iBass, uniforms.iBass)
    gl.uniform1f(this.uniforms.iMid, uniforms.iMid)
    gl.uniform1f(this.uniforms.iTreble, uniforms.iTreble)
    gl.uniform1f(this.uniforms.iLevel, uniforms.iLevel)

    const src = uniforms.iFFT
    const texW = this.fftScratch.length
    for (let i = 0; i < texW; i++) {
      const idx = Math.floor((i / texW) * src.length)
      this.fftScratch[i] = src[idx] ?? 0
    }

    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.fftTex)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.R8,
      texW,
      1,
      0,
      gl.RED,
      gl.UNSIGNED_BYTE,
      this.fftScratch,
    )
    gl.uniform1i(this.uniforms.iFFT, 0)

    gl.enableVertexAttribArray(this.attribs.aPos)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  dispose(): void {
    const gl = this.gl
    gl.deleteTexture(this.fftTex)
    gl.deleteProgram(this.program)
  }
}

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type)
  if (!shader) throw new Error('Could not create shader.')
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader compile failed.')
  }
  return shader
}