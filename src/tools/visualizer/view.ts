import { MAX_AUDIO_FILE_BYTES, VisualizerAudio } from './audio-engine'
import {
  exitDocumentFullscreen,
  isElementFullscreen,
  onFullscreenChange,
  requestElementFullscreen,
} from './fullscreen'
import {
  disposeGlVisualizations,
  drawVisualization2d,
  drawVisualizationGl,
  visualizations,
  type VizFrame,
} from './visualizations'

export function mountVisualizer(root: HTMLElement): () => void {
  let vizId = visualizations[0]!.id
  let raf = 0
  let startTime = performance.now()

  const audio = new VisualizerAudio()

  root.innerHTML = `
    <div class="visualizer">
      <p class="text-muted mb-4">
        Load a track or use your microphone, pick a preset, and watch the spectrum dance.
        Shader modes need WebGL2
      </p>

      <div class="row g-3 mb-3">
        <div class="col-md-6">
          <label class="form-label" for="viz-file">Audio file</label>
          <input type="file" class="form-control" id="viz-file" accept="audio/*" />
          <div class="form-text">Max ${Math.round(MAX_AUDIO_FILE_BYTES / (1024 * 1024))} MB - processed locally in your browser.</div>
        </div>
        <div class="col-md-6">
          <label class="form-label" for="viz-preset">Visualization</label>
          <select id="viz-preset" class="form-select"></select>
        </div>
        <div class="col-12">
          <label class="form-label" for="viz-sensitivity">
            Sensitivity
            <span class="text-muted fw-normal" data-field="sensitivity-label">100%</span>
          </label>
          <input
            type="range"
            class="form-range"
            id="viz-sensitivity"
            min="0.25"
            max="3"
            step="0.05"
            value="1"
          />
          <div class="form-text">Boost quiet input or tame hot tracks - affects bars, scope, and shaders.</div>
        </div>
      </div>

      <div class="d-flex flex-wrap gap-2 mb-3">
        <button type="button" class="btn btn-primary" data-action="play" disabled>Play</button>
        <button type="button" class="btn btn-outline-secondary" data-action="pause" disabled>Pause</button>
        <button type="button" class="btn btn-outline-secondary" data-action="mic">Use microphone</button>
        <button type="button" class="btn btn-outline-secondary" data-action="fullscreen">Fullscreen</button>
      </div>

      <div class="alert alert-warning py-2 small mb-3 d-none" data-field="status" role="status"></div>
      <div class="alert alert-danger py-2 small mb-3 d-none" data-field="gl-error" role="alert"></div>

      <div class="visualizer-stage card border-0 overflow-hidden" data-field="stage">
        <canvas class="visualizer-canvas" data-field="canvas-2d" aria-hidden="false"></canvas>
        <canvas class="visualizer-canvas visualizer-canvas--gl d-none" data-field="canvas-gl" aria-hidden="true"></canvas>
      </div>
      <p class="small text-muted mt-2 mb-0" data-field="preset-desc"></p>
    </div>
  `

  const fileInput = root.querySelector<HTMLInputElement>('#viz-file')!
  const presetSelect = root.querySelector<HTMLSelectElement>('#viz-preset')!
  const playBtn = root.querySelector<HTMLButtonElement>('[data-action="play"]')!
  const pauseBtn = root.querySelector<HTMLButtonElement>('[data-action="pause"]')!
  const micBtn = root.querySelector<HTMLButtonElement>('[data-action="mic"]')!
  const fsBtn = root.querySelector<HTMLButtonElement>('[data-action="fullscreen"]')!
  const stageEl = root.querySelector<HTMLElement>('[data-field="stage"]')!
  const canvas2d = root.querySelector<HTMLCanvasElement>('[data-field="canvas-2d"]')!
  const canvasGl = root.querySelector<HTMLCanvasElement>('[data-field="canvas-gl"]')!
  const statusEl = root.querySelector<HTMLElement>('[data-field="status"]')!
  const glErrorEl = root.querySelector<HTMLElement>('[data-field="gl-error"]')!
  const presetDescEl = root.querySelector<HTMLElement>('[data-field="preset-desc"]')!
  const sensitivityInput = root.querySelector<HTMLInputElement>('#viz-sensitivity')!
  const sensitivityLabel = root.querySelector<HTMLElement>('[data-field="sensitivity-label"]')!

  const ctx2d = canvas2d.getContext('2d')

  for (const v of visualizations) {
    const opt = document.createElement('option')
    opt.value = v.id
    opt.textContent = v.name
    presetSelect.append(opt)
  }

  function setStatus(msg: string): void {
    if (msg) {
      statusEl.textContent = msg
      statusEl.classList.remove('d-none')
    } else {
      statusEl.classList.add('d-none')
    }
  }

  function setGlError(msg: string): void {
    if (msg) {
      glErrorEl.textContent = msg
      glErrorEl.classList.remove('d-none')
    } else {
      glErrorEl.classList.add('d-none')
    }
  }

  function updateTransport(): void {
    const hasFile = audio.isFileLoaded
    playBtn.disabled = !hasFile
    pauseBtn.disabled = !hasFile
    micBtn.textContent = audio.isMicActive ? 'Stop microphone' : 'Use microphone'
    micBtn.classList.toggle('btn-secondary', audio.isMicActive)
    micBtn.classList.toggle('btn-outline-secondary', !audio.isMicActive)
  }

  function updatePresetDesc(): void {
    const preset = visualizations.find((v) => v.id === vizId)
    presetDescEl.textContent = preset?.description ?? ''
  }

  function updateFullscreenButton(): void {
    const active = isElementFullscreen(stageEl)
    fsBtn.textContent = active ? 'Exit fullscreen' : 'Fullscreen'
    fsBtn.setAttribute('aria-pressed', active ? 'true' : 'false')
  }

  function resizeCanvas(): void {
    const rect = stageEl.getBoundingClientRect()
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const w = Math.max(1, Math.floor(rect.width * dpr))
    const h = Math.max(1, Math.floor(rect.height * dpr))
    for (const canvas of [canvas2d, canvasGl]) {
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
    }
  }

  /** One canvas cannot host both 2D and WebGL - show the layer for the active preset. */
  function syncCanvasLayers(useWebGl: boolean): void {
    canvas2d.classList.toggle('d-none', useWebGl)
    canvasGl.classList.toggle('d-none', !useWebGl)
    canvas2d.setAttribute('aria-hidden', useWebGl ? 'true' : 'false')
    canvasGl.setAttribute('aria-hidden', useWebGl ? 'false' : 'true')
  }

  function currentVizKind(): '2d' | 'webgl' {
    return visualizations.find((v) => v.id === vizId)?.kind ?? '2d'
  }

  function frameLoop(): void {
    audio.sample()
    const bands = audio.getBands()
    const hasSignal = audio.isMicActive || audio.isPlaying || bands.level > 0.02

    const useWebGl = currentVizKind() === 'webgl'

    if (!hasSignal && !audio.isFileLoaded && !audio.isMicActive) {
      syncCanvasLayers(false)
      resizeCanvas()
      if (ctx2d) {
        ctx2d.fillStyle = '#050508'
        ctx2d.fillRect(0, 0, canvas2d.width, canvas2d.height)
        ctx2d.fillStyle = 'rgba(255,255,255,0.35)'
        ctx2d.font = `${Math.floor(canvas2d.height * 0.04)}px system-ui, sans-serif`
        ctx2d.textAlign = 'center'
        ctx2d.fillText(
          'Load audio or enable the microphone',
          canvas2d.width / 2,
          canvas2d.height / 2,
        )
      }
      raf = requestAnimationFrame(frameLoop)
      return
    }

    resizeCanvas()
    const activeCanvas = useWebGl ? canvasGl : canvas2d
    const frame: VizFrame = {
      frequency: audio.frequencyScaled,
      timeDomain: audio.timeDomainScaled,
      width: activeCanvas.width,
      height: activeCanvas.height,
      bands,
      time: (performance.now() - startTime) / 1000,
    }

    try {
      if (useWebGl) {
        syncCanvasLayers(true)
        drawVisualizationGl(canvasGl, vizId, frame)
        setGlError('')
      } else {
        syncCanvasLayers(false)
        if (ctx2d) drawVisualization2d(ctx2d, vizId, frame)
      }
    } catch (err) {
      setGlError(err instanceof Error ? err.message : 'WebGL visualization failed.')
    }

    raf = requestAnimationFrame(frameLoop)
  }

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0]
    if (!file) return
    setStatus('')
    try {
      await audio.loadFile(file)
      setStatus(`Loaded ${file.name}`)
      startTime = performance.now()
      await audio.playFile()
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Could not load file.')
    }
    updateTransport()
  })

  playBtn.addEventListener('click', async () => {
    try {
      await audio.playFile()
    } catch {
      setStatus('Playback was blocked - try clicking Play again.')
    }
  })

  pauseBtn.addEventListener('click', () => {
    audio.pauseFile()
  })

  micBtn.addEventListener('click', async () => {
    setStatus('')
    try {
      if (audio.isMicActive) {
        audio.stopMic()
      } else {
        await audio.startMic()
        startTime = performance.now()
        setStatus('Microphone on - play or sing something.')
      }
    } catch {
      setStatus('Microphone access was denied or unavailable.')
    }
    updateTransport()
  })

  function formatSensitivity(value: number): string {
    return `${Math.round(value * 100)}%`
  }

  sensitivityInput.addEventListener('input', () => {
    const value = Number(sensitivityInput.value)
    audio.setSensitivity(value)
    sensitivityLabel.textContent = formatSensitivity(value)
  })

  presetSelect.addEventListener('change', () => {
    vizId = presetSelect.value
    disposeGlVisualizations()
    syncCanvasLayers(currentVizKind() === 'webgl')
    setGlError('')
    updatePresetDesc()
  })

  fsBtn.addEventListener('click', () => {
    const leave = isElementFullscreen(stageEl)
    const action = leave ? exitDocumentFullscreen() : requestElementFullscreen(stageEl)
    action.catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Could not toggle fullscreen.'
      setStatus(msg)
    })
  })

  const offFullscreenChange = onFullscreenChange(() => {
    updateFullscreenButton()
    resizeCanvas()
  })

  const ro = new ResizeObserver(() => resizeCanvas())
  ro.observe(stageEl)

  updatePresetDesc()
  updateTransport()
  updateFullscreenButton()
  syncCanvasLayers(false)
  resizeCanvas()
  raf = requestAnimationFrame(frameLoop)

  return () => {
    cancelAnimationFrame(raf)
    ro.disconnect()
    offFullscreenChange()
    if (isElementFullscreen(stageEl)) {
      void exitDocumentFullscreen()
    }
    disposeGlVisualizations()
    audio.dispose()
  }
}