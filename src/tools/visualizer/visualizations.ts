import type { AudioBands } from './audio-engine'
import { GlShaderViz, type GlUniforms } from './gl-shader'

export type VizFrame = {
  frequency: Uint8Array
  timeDomain: Uint8Array
  width: number
  height: number
  bands: AudioBands
  time: number
}

export type Visualization = {
  id: string
  name: string
  description: string
  kind: '2d' | 'webgl'
}

export const visualizations: Visualization[] = [
  {
    id: 'bars',
    name: 'Bars',
    description: 'Classic spectrum bars (Windows Media Player style).',
    kind: '2d',
  },
  {
    id: 'mirror-bars',
    name: 'Mirror bars',
    description: 'Symmetric peaks top and bottom.',
    kind: '2d',
  },
  {
    id: 'scope',
    name: 'Oscilloscope',
    description: 'Green waveform trace on black.',
    kind: '2d',
  },
  {
    id: 'combo',
    name: 'Bars & waves',
    description: 'Bars with a soft waveform overlay.',
    kind: '2d',
  },
  {
    id: 'radial',
    name: 'Radial',
    description: 'Circular spectrum ring.',
    kind: '2d',
  },
  {
    id: 'plasma',
    name: 'Plasma',
    description: 'Shader plasma tinted by the spectrum (Shadertoy-style).',
    kind: 'webgl',
  },
  {
    id: 'tunnel',
    name: 'Tunnel',
    description: 'Audio-reactive warp tunnel.',
    kind: 'webgl',
  },
]

function wmpBarGradient(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  _w: number,
  h: number,
): CanvasGradient {
  void _w
  const g = ctx.createLinearGradient(x, y, x, y + h)
  g.addColorStop(0, '#ff6bcb')
  g.addColorStop(0.45, '#6b9fff')
  g.addColorStop(1, '#2ee59d')
  return g
}

export function drawVisualization2d(
  ctx: CanvasRenderingContext2D,
  id: string,
  frame: VizFrame,
): void {
  const { width, height, frequency, timeDomain, bands } = frame

  ctx.fillStyle = '#050508'
  ctx.fillRect(0, 0, width, height)

  switch (id) {
    case 'bars':
      drawBars(ctx, width, height, frequency, false)
      break
    case 'mirror-bars':
      drawBars(ctx, width, height, frequency, true)
      break
    case 'scope':
      drawScope(ctx, width, height, timeDomain, bands)
      break
    case 'combo':
      drawBars(ctx, width, height, frequency, false, 0.55)
      drawWaveOverlay(ctx, width, height, timeDomain, bands)
      break
    case 'radial':
      drawRadial(ctx, width, height, frequency, bands)
      break
    default:
      drawBars(ctx, width, height, frequency, false)
  }
}

function drawBars(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  frequency: Uint8Array,
  mirror: boolean,
  heightScale = 1,
): void {
  const barCount = Math.min(64, frequency.length)
  const step = Math.floor(frequency.length / barCount)
  const gap = 2
  const barWidth = (width - gap * (barCount - 1)) / barCount
  const maxH = (mirror ? height / 2 : height) * 0.92 * heightScale
  const midY = height / 2

  for (let i = 0; i < barCount; i++) {
    let sum = 0
    const start = i * step
    for (let j = 0; j < step; j++) sum += frequency[start + j] ?? 0
    const v = sum / step / 255
    const barH = v * maxH
    const x = i * (barWidth + gap)

    ctx.fillStyle = wmpBarGradient(ctx, x, mirror ? midY - barH : height - barH, barWidth, barH)
    if (mirror) {
      ctx.fillRect(x, midY - barH, barWidth, barH)
      ctx.fillRect(x, midY, barWidth, barH)
    } else {
      ctx.fillRect(x, height - barH, barWidth, barH)
    }
  }
}

function drawScope(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeDomain: Uint8Array,
  bands: AudioBands,
): void {
  const glow = 0.35 + bands.level * 0.65
  ctx.strokeStyle = `rgba(80, 255, 140, ${glow})`
  ctx.lineWidth = 2
  ctx.shadowColor = 'rgba(80, 255, 140, 0.8)'
  ctx.shadowBlur = 8 + bands.level * 12

  ctx.beginPath()
  const slice = width / timeDomain.length
  for (let i = 0; i < timeDomain.length; i++) {
    const v = (timeDomain[i]! - 128) / 128
    const y = height / 2 + v * height * 0.42
    const x = i * slice
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.stroke()
  ctx.shadowBlur = 0
}

function drawWaveOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeDomain: Uint8Array,
  bands: AudioBands,
): void {
  ctx.strokeStyle = `rgba(255, 255, 255, ${0.15 + bands.mid * 0.35})`
  ctx.lineWidth = 1.5
  ctx.beginPath()
  const slice = width / timeDomain.length
  for (let i = 0; i < timeDomain.length; i++) {
    const v = (timeDomain[i]! - 128) / 128
    const y = height * 0.35 + v * height * 0.12
    const x = i * slice
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.stroke()
}

function drawRadial(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  frequency: Uint8Array,
  bands: AudioBands,
): void {
  const cx = width / 2
  const cy = height / 2
  const inner = Math.min(width, height) * 0.12
  const outer = Math.min(width, height) * 0.46
  const barCount = 96
  const step = Math.floor(frequency.length / barCount)

  for (let i = 0; i < barCount; i++) {
    let sum = 0
    const start = i * step
    for (let j = 0; j < step; j++) sum += frequency[start + j] ?? 0
    const v = sum / step / 255
    const angle = (i / barCount) * Math.PI * 2 - Math.PI / 2
    const r1 = inner + bands.bass * 12
    const r2 = inner + v * (outer - inner)
    const x1 = cx + Math.cos(angle) * r1
    const y1 = cy + Math.sin(angle) * r1
    const x2 = cx + Math.cos(angle) * r2
    const y2 = cy + Math.sin(angle) * r2
    const hue = (i / barCount) * 280 + bands.treble * 80
    ctx.strokeStyle = `hsla(${hue}, 85%, 60%, 0.9)`
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.stroke()
  }

  ctx.beginPath()
  ctx.arc(cx, cy, inner * 0.85, 0, Math.PI * 2)
  ctx.fillStyle = `rgba(255, 107, 203, ${0.25 + bands.level * 0.5})`
  ctx.fill()
}

const PLASMA_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform vec3 iResolution;
uniform float iTime;
uniform float iBass;
uniform float iMid;
uniform float iTreble;
uniform float iLevel;
uniform sampler2D iFFT;
out vec4 outColor;

void main() {
  vec2 uv = (gl_FragCoord.xy / iResolution.xy) * 2.0 - 1.0;
  uv.x *= iResolution.x / iResolution.y;
  float t = iTime * (0.35 + iBass * 1.2);
  float p = sin(uv.x * 3.0 + t) + sin(uv.y * 4.0 - t * 1.1);
  p += sin((uv.x + uv.y) * 2.5 + t * 0.7);
  p += sin(length(uv) * 6.0 - t * 2.0) * (1.0 + iMid);
  p = p * 0.25 + 0.5;
  float fft = texture(iFFT, vec2(clamp(p, 0.02, 0.98), 0.5)).r;
  vec3 col = vec3(
    0.45 + sin(p * 6.28 + iTime) * 0.35 + iTreble * 0.4,
    0.35 + sin(p * 6.28 + iTime + 2.0) * 0.35 + fft,
    0.5 + sin(p * 6.28 + iTime + 4.0) * 0.35 + iBass * 0.5
  );
  col *= 0.6 + iLevel * 0.9 + fft * 0.5;
  outColor = vec4(col, 1.0);
}
`

const TUNNEL_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform vec3 iResolution;
uniform float iTime;
uniform float iBass;
uniform float iMid;
uniform float iTreble;
uniform float iLevel;
uniform sampler2D iFFT;
out vec4 outColor;

void main() {
  vec2 uv = (gl_FragCoord.xy / iResolution.xy) * 2.0 - 1.0;
  uv.x *= iResolution.x / iResolution.y;
  float a = atan(uv.y, uv.x);
  float r = length(uv);
  float speed = 1.5 + iBass * 4.0 + iMid * 2.0;
  float z = 1.0 / (r + 0.05) + iTime * speed;
  float rings = sin(z * 6.0 + a * 8.0) * 0.5 + 0.5;
  float fftU = fract(a / 6.28318 + 0.5);
  float fft = texture(iFFT, vec2(fftU, 0.5)).r;
  rings = mix(rings, fft, 0.55);
  vec3 col = mix(
    vec3(0.05, 0.02, 0.12),
    vec3(0.2 + iTreble, 0.6 + iBass * 0.4, 1.0),
    rings * (0.35 + iLevel)
  );
  float vig = smoothstep(1.2, 0.2, r);
  outColor = vec4(col * vig, 1.0);
}
`

let plasmaViz: GlShaderViz | null = null
let tunnelViz: GlShaderViz | null = null

function shaderUniforms(frame: VizFrame): GlUniforms {
  return {
    iResolution: [frame.width, frame.height, 1],
    iTime: frame.time,
    iBass: frame.bands.bass,
    iMid: frame.bands.mid,
    iTreble: frame.bands.treble,
    iLevel: frame.bands.level,
    iFFT: frame.frequency,
  }
}

export function drawVisualizationGl(
  canvas: HTMLCanvasElement,
  id: string,
  frame: VizFrame,
): void {
  if (id === 'plasma') {
    if (!plasmaViz) plasmaViz = new GlShaderViz(canvas, PLASMA_FRAG)
    plasmaViz.draw(shaderUniforms(frame))
    return
  }
  if (id === 'tunnel') {
    if (!tunnelViz) tunnelViz = new GlShaderViz(canvas, TUNNEL_FRAG)
    tunnelViz.draw(shaderUniforms(frame))
    return
  }
}

export function disposeGlVisualizations(): void {
  plasmaViz?.dispose()
  tunnelViz?.dispose()
  plasmaViz = null
  tunnelViz = null
}