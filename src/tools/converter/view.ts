import { fetchFile } from '@ffmpeg/util'
import { outputPresets, presetById } from './formats'
import { loadFFmpeg, terminateFFmpeg } from './ffmpeg-loader'
import {
  CONVERTER_LIMITS,
  extensionFromName,
  formatBytes,
  isAllowedInput,
  limitsSummary,
} from './limits'
import { probeMediaDuration } from './media'

export function mountConverter(root: HTMLElement): () => void {
  let selectedFile: File | null = null
  let durationSec = 0
  let outputUrl: string | null = null
  let busy = false

  root.innerHTML = `
    <div class="converter">
      <p class="text-muted mb-2">${limitsSummary()}</p>
      <p class="small text-muted mb-4">
        FFmpeg runs entirely in your browser. Large files are slow and memory-heavy - keep uploads modest.
      </p>

      <div class="card mb-4">
        <div class="card-body">
          <div class="mb-3">
            <label class="form-label" for="converter-file">Input file</label>
            <input class="form-control" type="file" id="converter-file" />
            <div class="form-text" data-field="file-hint">
              Allowed: MP4, WebM, MKV, MOV, AVI, MP3, M4A, AAC, WAV, OGG, FLAC, GIF
            </div>
          </div>
          <div class="mb-3">
            <label class="form-label" for="converter-preset">Output</label>
            <select id="converter-preset" class="form-select"></select>
            <div class="form-text" data-field="preset-desc"></div>
          </div>
          <div class="d-flex flex-wrap gap-2 align-items-center">
            <button type="button" class="btn btn-primary" data-action="convert" disabled>Convert</button>
            <button type="button" class="btn btn-outline-secondary" data-action="download" disabled>Download result</button>
          </div>
        </div>
      </div>

      <div class="mb-3" data-field="engine-wrap" hidden>
        <div class="small text-muted mb-1" data-field="engine-status">Loading FFmpeg…</div>
        <div class="progress" role="progressbar">
          <div class="progress-bar progress-bar-striped progress-bar-animated" data-field="progress" style="width: 0%">0%</div>
        </div>
      </div>

      <div class="alert alert-secondary small mb-0" data-field="log" style="max-height: 8rem; overflow: auto; font-family: monospace; white-space: pre-wrap;"></div>
    </div>
  `

  const fileInput = root.querySelector<HTMLInputElement>('#converter-file')!
  fileInput.accept = [
    'video/*',
    'audio/*',
    '.mp4',
    '.webm',
    '.mkv',
    '.mov',
    '.avi',
    '.m4v',
    '.mp3',
    '.m4a',
    '.aac',
    '.wav',
    '.ogg',
    '.flac',
    '.gif',
  ].join(',')

  const presetSelect = root.querySelector<HTMLSelectElement>('#converter-preset')!
  const presetDesc = root.querySelector<HTMLElement>('[data-field="preset-desc"]')!
  const fileHint = root.querySelector<HTMLElement>('[data-field="file-hint"]')!
  const convertBtn = root.querySelector<HTMLButtonElement>('[data-action="convert"]')!
  const downloadBtn = root.querySelector<HTMLButtonElement>('[data-action="download"]')!
  const engineWrap = root.querySelector<HTMLElement>('[data-field="engine-wrap"]')!
  const engineStatus = root.querySelector<HTMLElement>('[data-field="engine-status"]')!
  const progressBar = root.querySelector<HTMLElement>('[data-field="progress"]')!
  const logEl = root.querySelector<HTMLElement>('[data-field="log"]')!

  for (const preset of outputPresets) {
    const opt = document.createElement('option')
    opt.value = preset.id
    opt.textContent = preset.label
    presetSelect.append(opt)
  }

  function setLog(line: string) {
    logEl.textContent = line
    logEl.scrollTop = logEl.scrollHeight
  }

  function appendLog(line: string) {
    logEl.textContent = (logEl.textContent ? `${logEl.textContent}\n` : '') + line
    logEl.scrollTop = logEl.scrollHeight
  }

  function updatePresetDesc() {
    const preset = presetById(presetSelect.value)
    presetDesc.textContent = preset?.description ?? ''
  }

  function clearOutput() {
    if (outputUrl) {
      URL.revokeObjectURL(outputUrl)
      outputUrl = null
    }
    downloadBtn.disabled = true
  }

  function setBusy(next: boolean) {
    busy = next
    convertBtn.disabled = next || !selectedFile
    fileInput.disabled = next
    presetSelect.disabled = next
  }

  function setProgress(ratio: number, label?: string) {
    const pct = Math.round(Math.max(0, Math.min(1, ratio)) * 100)
    progressBar.style.width = `${pct}%`
    progressBar.textContent = label ?? `${pct}%`
  }

  async function validateFile(file: File): Promise<string | null> {
    if (!isAllowedInput(file)) {
      return 'Unsupported file type. Use a common video or audio format.'
    }
    if (file.size > CONVERTER_LIMITS.maxFileSizeBytes) {
      return `File is too large (max ${formatBytes(CONVERTER_LIMITS.maxFileSizeBytes)}).`
    }
    try {
      durationSec = await probeMediaDuration(file)
    } catch {
      return 'Could not read duration. The file may be corrupt or unsupported.'
    }
    if (durationSec > CONVERTER_LIMITS.maxDurationSeconds) {
      return `Media is too long (max ${CONVERTER_LIMITS.maxDurationSeconds / 60} minutes).`
    }
    const preset = presetById(presetSelect.value)
    const cap = preset?.maxDurationSeconds
    if (cap && durationSec > cap) {
      return `This output is limited to ${cap} seconds for your clip (${Math.ceil(durationSec)}s). Trim the file or pick another format.`
    }
    return null
  }

  function updateFileHint() {
    if (!selectedFile) {
      fileHint.textContent =
        'Allowed: MP4, WebM, MKV, MOV, AVI, MP3, M4A, AAC, WAV, OGG, FLAC, GIF'
      convertBtn.disabled = true
      return
    }
    fileHint.textContent = `${selectedFile.name} · ${formatBytes(selectedFile.size)} · ${Math.ceil(durationSec)}s`
    convertBtn.disabled = busy
  }

  presetSelect.addEventListener('change', () => {
    updatePresetDesc()
    if (fileInput.files?.[0]) void revalidateSelection()
  })

  async function revalidateSelection() {
    const file = fileInput.files?.[0]
    if (!file) return
    const error = await validateFile(file)
    if (error) {
      selectedFile = null
      durationSec = 0
      setLog(error)
      convertBtn.disabled = true
    } else {
      selectedFile = file
      setLog('Ready to convert.')
    }
    updateFileHint()
  }

  fileInput.addEventListener('change', () => {
    clearOutput()
    const file = fileInput.files?.[0]
    if (!file) {
      selectedFile = null
      durationSec = 0
      updateFileHint()
      return
    }
    void revalidateSelection()
  })

  updatePresetDesc()

  convertBtn.addEventListener('click', async () => {
    if (!selectedFile || busy) return
    const preset = presetById(presetSelect.value)
    if (!preset) return

    const validationError = await validateFile(selectedFile)
    if (validationError) {
      setLog(validationError)
      return
    }

    clearOutput()
    setBusy(true)
    engineWrap.hidden = false
    engineStatus.textContent = 'Loading FFmpeg (first time may take a moment)…'
    setProgress(0)

    const inputExt = extensionFromName(selectedFile.name) || 'bin'
    const inputName = `input.${inputExt}`
    const outputName = `output.${preset.extension}`

    try {
      const ffmpeg = await loadFFmpeg((msg) => appendLog(msg))
      ffmpeg.on('progress', ({ progress, time }) => {
        const label =
          time > 0 ? `${Math.round(progress * 100)}% · ${(time / 1_000_000).toFixed(1)}s` : undefined
        setProgress(progress, label)
      })

      engineStatus.textContent = 'Preparing file…'
      setProgress(0.02)
      await ffmpeg.writeFile(inputName, await fetchFile(selectedFile))

      const args = preset.buildArgs(inputName, outputName, { durationSec })
      engineStatus.textContent = 'Converting…'
      appendLog(`$ ffmpeg ${args.join(' ')}`)

      const code = await ffmpeg.exec(args, CONVERTER_LIMITS.execTimeoutMs)
      if (code !== 0) {
        throw new Error(code === 1 ? 'Conversion timed out.' : `FFmpeg exited with code ${code}.`)
      }

      const data = await ffmpeg.readFile(outputName)
      const bytes =
        typeof data === 'string'
          ? new TextEncoder().encode(data)
          : data instanceof Uint8Array
            ? data
            : new Uint8Array(data as ArrayBuffer)

      if (bytes.byteLength > CONVERTER_LIMITS.maxFileSizeBytes * 2) {
        throw new Error('Output file is too large to download safely in the browser.')
      }

      outputUrl = URL.createObjectURL(
        new Blob([new Uint8Array(bytes)], { type: preset.mime }),
      )
      downloadBtn.disabled = false
      engineStatus.textContent = 'Done.'
      setProgress(1, '100%')
      setLog(`Finished · ${formatBytes(bytes.byteLength)} ${preset.extension.toUpperCase()}`)

      await ffmpeg.deleteFile(inputName).catch(() => {})
      await ffmpeg.deleteFile(outputName).catch(() => {})
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      engineStatus.textContent = 'Failed.'
      setLog(message)
    } finally {
      setBusy(false)
      updateFileHint()
    }
  })

  downloadBtn.addEventListener('click', () => {
    if (!outputUrl || !selectedFile) return
    const preset = presetById(presetSelect.value)
    const base = selectedFile.name.replace(/\.[^.]+$/, '')
    const a = document.createElement('a')
    a.href = outputUrl
    a.download = `${base}.${preset?.extension ?? 'out'}`
    a.click()
  })

  return () => {
    clearOutput()
    terminateFFmpeg()
  }
}