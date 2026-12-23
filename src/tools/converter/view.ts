import { fetchFile } from '@ffmpeg/util'
import {
  applyContainerDefaults,
  audioCodecsForContainer,
  videoCodecsForContainer,
  videoCodecLabel,
  loadStoredCustomSettings,
  loadStoredPresetId,
  normalizeCustomSettings,
  saveCustomSettings,
  savePresetId,
  validateCustomSettings,
  type CustomAudioCodec,
  type CustomContainer,
  type CustomConverterSettings,
  type CustomEncoderPreset,
  type CustomStreamMode,
  type CustomVideoCodec,
} from './custom-settings'
import { probeLibaomAv1Encode } from './encoder-probe'
import { effectiveOutputForPreset, outputPresets, presetById, presetDescription } from './formats'
import { loadFFmpeg, terminateFFmpeg } from './ffmpeg-loader'
import {
  CONVERTER_LIMITS,
  extensionFromName,
  formatBytes,
  isAllowedInput,
  limitsSummary,
} from './limits'
import { probeMediaDuration } from './media'
import { ffmpegCoreVariantForJob, h265Job } from './preset-runtime'

const AUDIO_CODEC_LABELS: Record<CustomAudioCodec, string> = {
  aac: 'AAC',
  libmp3lame: 'MP3 (libmp3lame)',
  pcm_s16le: 'PCM 16-bit (WAV)',
  libopus: 'Opus',
  libvorbis: 'Vorbis',
}

export function mountConverter(root: HTMLElement): () => void {
  let selectedFile: File | null = null
  let durationSec = 0
  let outputUrl: string | null = null
  let busy = false
  let customSettings = loadStoredCustomSettings()
  let libaomAv1EncodeAvailable: boolean | undefined

  root.innerHTML = `
    <div class="converter">
      <p class="text-muted mb-2">${limitsSummary()}</p>
      <p class="small text-muted mb-4">
        FFmpeg runs entirely in your browser. Large files are slow and memory-heavy — keep uploads modest.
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

          <fieldset class="border rounded p-3 mb-3" data-field="custom-panel" hidden>
            <legend class="float-none w-auto px-2 fs-6 text-muted mb-0">Custom settings</legend>
            <div class="row g-3 mt-1">
              <div class="col-sm-6">
                <label class="form-label" for="custom-container">Container</label>
                <select id="custom-container" class="form-select form-select-sm">
                  <option value="mp4">MP4</option>
                  <option value="mkv">MKV</option>
                  <option value="mov">MOV</option>
                  <option value="webm">WebM</option>
                  <option value="mp3">MP3 (audio)</option>
                  <option value="m4a">M4A (audio)</option>
                  <option value="wav">WAV (audio)</option>
                </select>
              </div>
              <div class="col-sm-6" data-field="video-mode-wrap">
                <label class="form-label" for="custom-video-mode">Video</label>
                <select id="custom-video-mode" class="form-select form-select-sm">
                  <option value="encode">Re-encode</option>
                  <option value="copy">Stream copy</option>
                  <option value="none">None (audio only)</option>
                </select>
              </div>
              <div class="col-sm-6" data-field="video-codec-wrap">
                <label class="form-label" for="custom-video-codec">Video codec</label>
                <select id="custom-video-codec" class="form-select form-select-sm"></select>
              </div>
              <div class="col-sm-6" data-field="audio-mode-wrap">
                <label class="form-label" for="custom-audio-mode">Audio</label>
                <select id="custom-audio-mode" class="form-select form-select-sm">
                  <option value="encode">Re-encode</option>
                  <option value="copy">Stream copy</option>
                  <option value="none">None (video only)</option>
                </select>
              </div>
              <div class="col-sm-6" data-field="audio-codec-wrap">
                <label class="form-label" for="custom-audio-codec">Audio codec</label>
                <select id="custom-audio-codec" class="form-select form-select-sm"></select>
              </div>
              <div class="col-sm-6" data-field="encoder-preset-wrap">
                <label class="form-label" for="custom-encoder-preset">Encoder speed</label>
                <select id="custom-encoder-preset" class="form-select form-select-sm">
                  <option value="ultrafast">ultrafast</option>
                  <option value="veryfast">veryfast</option>
                  <option value="fast">fast</option>
                  <option value="medium">medium</option>
                </select>
              </div>
              <div class="col-sm-4" data-field="crf-wrap">
                <label class="form-label" for="custom-crf">CRF (0–51)</label>
                <input id="custom-crf" class="form-control form-control-sm" type="number" min="0" max="51" />
              </div>
              <div class="col-sm-4" data-field="audio-bitrate-wrap">
                <label class="form-label" for="custom-audio-bitrate">Audio kbps</label>
                <input id="custom-audio-bitrate" class="form-control form-control-sm" type="number" min="32" max="320" step="8" />
              </div>
              <div class="col-sm-4 d-flex flex-column justify-content-end gap-2" data-field="flags-wrap">
                <div class="form-check">
                  <input class="form-check-input" type="checkbox" id="custom-mac-hevc" />
                  <label class="form-check-label small" for="custom-mac-hevc">Mac HEVC (hvc1)</label>
                </div>
                <div class="form-check">
                  <input class="form-check-input" type="checkbox" id="custom-faststart" />
                  <label class="form-check-label small" for="custom-faststart">Fast start (MP4/MOV)</label>
                </div>
              </div>
              <div class="col-12">
                <label class="form-label" for="custom-extra">Extra FFmpeg flags</label>
                <input id="custom-extra" class="form-control form-control-sm font-monospace" type="text" placeholder="-vf scale=1280:-1" autocomplete="off" />
                <div class="form-text">Optional; cannot override -i, codecs, or -vn/-an.</div>
              </div>
            </div>
          </fieldset>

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
  const customPanel = root.querySelector<HTMLFieldSetElement>('[data-field="custom-panel"]')!
  const fileHint = root.querySelector<HTMLElement>('[data-field="file-hint"]')!
  const convertBtn = root.querySelector<HTMLButtonElement>('[data-action="convert"]')!
  const downloadBtn = root.querySelector<HTMLButtonElement>('[data-action="download"]')!
  const engineWrap = root.querySelector<HTMLElement>('[data-field="engine-wrap"]')!
  const engineStatus = root.querySelector<HTMLElement>('[data-field="engine-status"]')!
  const progressBar = root.querySelector<HTMLElement>('[data-field="progress"]')!
  const logEl = root.querySelector<HTMLElement>('[data-field="log"]')!

  const customContainer = root.querySelector<HTMLSelectElement>('#custom-container')!
  const customVideoMode = root.querySelector<HTMLSelectElement>('#custom-video-mode')!
  const customVideoCodec = root.querySelector<HTMLSelectElement>('#custom-video-codec')!
  const customAudioMode = root.querySelector<HTMLSelectElement>('#custom-audio-mode')!
  const customAudioCodec = root.querySelector<HTMLSelectElement>('#custom-audio-codec')!
  const customEncoderPreset = root.querySelector<HTMLSelectElement>('#custom-encoder-preset')!
  const customCrf = root.querySelector<HTMLInputElement>('#custom-crf')!
  const customAudioBitrate = root.querySelector<HTMLInputElement>('#custom-audio-bitrate')!
  const customMacHevc = root.querySelector<HTMLInputElement>('#custom-mac-hevc')!
  const customFastStart = root.querySelector<HTMLInputElement>('#custom-faststart')!
  const customExtra = root.querySelector<HTMLInputElement>('#custom-extra')!

  const videoModeWrap = root.querySelector<HTMLElement>('[data-field="video-mode-wrap"]')!
  const videoCodecWrap = root.querySelector<HTMLElement>('[data-field="video-codec-wrap"]')!
  const audioCodecWrap = root.querySelector<HTMLElement>('[data-field="audio-codec-wrap"]')!
  const encoderPresetWrap = root.querySelector<HTMLElement>('[data-field="encoder-preset-wrap"]')!
  const crfWrap = root.querySelector<HTMLElement>('[data-field="crf-wrap"]')!
  const audioBitrateWrap = root.querySelector<HTMLElement>('[data-field="audio-bitrate-wrap"]')!

  for (const preset of outputPresets) {
    const opt = document.createElement('option')
    opt.value = preset.id
    opt.textContent = preset.label
    presetSelect.append(opt)
  }

  const storedPreset = loadStoredPresetId()
  if (storedPreset && presetById(storedPreset)) {
    presetSelect.value = storedPreset
  }

  function setLog(line: string) {
    logEl.textContent = line
    logEl.scrollTop = logEl.scrollHeight
  }

  function appendLog(line: string) {
    logEl.textContent = (logEl.textContent ? `${logEl.textContent}\n` : '') + line
    logEl.scrollTop = logEl.scrollHeight
  }

  function readCustomFromForm(): CustomConverterSettings {
    return {
      container: customContainer.value as CustomContainer,
      videoMode: customVideoMode.value as CustomStreamMode,
      audioMode: customAudioMode.value as CustomStreamMode,
      videoCodec: customVideoCodec.value as CustomVideoCodec,
      audioCodec: customAudioCodec.value as CustomAudioCodec,
      encoderPreset: customEncoderPreset.value as CustomEncoderPreset,
      crf: Number(customCrf.value),
      audioBitrateKbps: Number(customAudioBitrate.value),
      macHevc: customMacHevc.checked,
      fastStart: customFastStart.checked,
      extraArgs: customExtra.value,
    }
  }

  function fillVideoCodecOptions(container: CustomContainer, selected: CustomVideoCodec) {
    customVideoCodec.replaceChildren()
    const codecs = videoCodecsForContainer(container)
    for (const codec of codecs) {
      const opt = document.createElement('option')
      opt.value = codec
      opt.textContent = videoCodecLabel(codec)
      customVideoCodec.append(opt)
    }
    if (codecs.includes(selected)) {
      customVideoCodec.value = selected
    } else if (codecs[0]) {
      customVideoCodec.value = codecs[0]
    }
  }

  function fillAudioCodecOptions(container: CustomContainer, selected: CustomAudioCodec) {
    customAudioCodec.replaceChildren()
    const codecs = audioCodecsForContainer(container)
    for (const codec of codecs) {
      const opt = document.createElement('option')
      opt.value = codec
      opt.textContent = AUDIO_CODEC_LABELS[codec]
      customAudioCodec.append(opt)
    }
    if (codecs.includes(selected)) {
      customAudioCodec.value = selected
    } else if (codecs[0]) {
      customAudioCodec.value = codecs[0]
    }
  }

  function writeCustomToForm(settings: CustomConverterSettings) {
    customContainer.value = settings.container
    customVideoMode.value = settings.videoMode
    customAudioMode.value = settings.audioMode
    fillVideoCodecOptions(settings.container, settings.videoCodec)
    fillAudioCodecOptions(settings.container, settings.audioCodec)
    customEncoderPreset.value = settings.encoderPreset
    customCrf.value = String(settings.crf)
    customAudioBitrate.value = String(settings.audioBitrateKbps)
    customMacHevc.checked = settings.macHevc
    customFastStart.checked = settings.fastStart
    customExtra.value = settings.extraArgs
    syncCustomFieldVisibility(settings)
  }

  function syncCustomFieldVisibility(settings: CustomConverterSettings) {
    const audioOnly = settings.container === 'mp3' || settings.container === 'm4a' || settings.container === 'wav'
    videoModeWrap.hidden = audioOnly
    videoCodecWrap.hidden = audioOnly || settings.videoMode !== 'encode'
    encoderPresetWrap.hidden = settings.videoMode !== 'encode'
    crfWrap.hidden = settings.videoMode !== 'encode'
    audioCodecWrap.hidden = settings.audioMode !== 'encode'
    audioBitrateWrap.hidden =
      settings.audioMode !== 'encode' || settings.audioCodec === 'pcm_s16le'
    ;(customMacHevc.closest('.form-check') as HTMLElement).hidden =
      settings.videoCodec !== 'libx265' ||
      settings.videoMode !== 'encode' ||
      (settings.container !== 'mp4' && settings.container !== 'mov')
  }

  function persistCustomFromForm() {
    customSettings = normalizeCustomSettings(readCustomFromForm())
    syncCustomFieldVisibility(customSettings)
    saveCustomSettings(customSettings)
    updatePresetDesc()
    updateFileHint()
  }

  function validationOpts() {
    return libaomAv1EncodeAvailable === undefined
      ? undefined
      : { libaomAv1EncodeAvailable }
  }

  function updatePresetDesc() {
    const presetId = presetSelect.value
    customPanel.hidden = presetId !== 'custom'
    if (presetId === 'custom') {
      syncCustomFieldVisibility(customSettings)
    }
    const err =
      presetId === 'custom' ? validateCustomSettings(customSettings, validationOpts()) : null
    const text = presetDescription(presetId, customSettings, validationOpts())
    presetDesc.textContent = text
    presetDesc.classList.toggle('text-danger', Boolean(err))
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
    customPanel.disabled = next
    convertBtn.disabled = next || !selectedFile || !canConvert()
    fileInput.disabled = next
    presetSelect.disabled = next
  }

  function canConvert(): boolean {
    if (presetSelect.value === 'custom' && validateCustomSettings(customSettings, validationOpts())) {
      return false
    }
    return Boolean(selectedFile)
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
    if (presetSelect.value === 'custom') {
      return validateCustomSettings(customSettings, validationOpts())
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
    convertBtn.disabled = busy || !canConvert()
  }

  presetSelect.addEventListener('change', () => {
    savePresetId(presetSelect.value)
    updatePresetDesc()
    if (fileInput.files?.[0]) void revalidateSelection()
    else updateFileHint()
  })

  customContainer.addEventListener('change', () => {
    const next = applyContainerDefaults(
      readCustomFromForm(),
      customContainer.value as CustomContainer,
    )
    customSettings = next
    writeCustomToForm(next)
    saveCustomSettings(next)
    updatePresetDesc()
    updateFileHint()
  })

  const customControlIds = [
    customVideoMode,
    customVideoCodec,
    customAudioMode,
    customAudioCodec,
    customEncoderPreset,
    customCrf,
    customAudioBitrate,
    customMacHevc,
    customFastStart,
    customExtra,
  ]
  for (const el of customControlIds) {
    el.addEventListener('change', persistCustomFromForm)
    el.addEventListener('input', persistCustomFromForm)
  }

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

  writeCustomToForm(customSettings)
  updatePresetDesc()

  convertBtn.addEventListener('click', async () => {
    if (!selectedFile || busy) return
    const preset = presetById(presetSelect.value)
    if (!preset) return

    if (presetSelect.value === 'custom') {
      customSettings = readCustomFromForm()
      saveCustomSettings(customSettings)
    }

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

    const outputMeta = effectiveOutputForPreset(presetSelect.value, customSettings)
    const inputExt = extensionFromName(selectedFile.name) || 'bin'
    const inputName = `input.${inputExt}`
    const outputName = `output.${outputMeta.extension}`

    const coreVariant = ffmpegCoreVariantForJob(presetSelect.value, customSettings)

    try {
      const ffmpeg = await loadFFmpeg((msg) => appendLog(msg), { variant: coreVariant })

      if (
        presetSelect.value === 'custom' &&
        customSettings.videoMode === 'encode' &&
        customSettings.videoCodec === 'libaom-av1'
      ) {
        libaomAv1EncodeAvailable = await probeLibaomAv1Encode(ffmpeg)
        const libaomErr = validateCustomSettings(customSettings, {
          libaomAv1EncodeAvailable,
        })
        if (libaomErr) {
          throw new Error(libaomErr)
        }
      }

      ffmpeg.on('progress', ({ progress, time }) => {
        const label =
          time > 0 ? `${Math.round(progress * 100)}% · ${(time / 1_000_000).toFixed(1)}s` : undefined
        setProgress(progress, label)
      })

      engineStatus.textContent = 'Preparing file…'
      setProgress(0.02)
      await ffmpeg.writeFile(inputName, await fetchFile(selectedFile))

      const args = preset.buildArgs(inputName, outputName, {
        durationSec,
        custom: presetSelect.value === 'custom' ? customSettings : undefined,
      })
      engineStatus.textContent = 'Converting…'
      appendLog(`$ ffmpeg ${args.join(' ')}`)

      const code = await ffmpeg.exec(args, CONVERTER_LIMITS.execTimeoutMs)
      if (code !== 0) {
        const crashed = code < 0 || code > 255
        if (code === 1) {
          throw new Error('Conversion timed out.')
        }
        if (crashed && h265Job(presetSelect.value, customSettings)) {
          throw new Error(
            'H.265 encode crashed in WASM (libx265 is fragile here). Try a shorter clip, H.264, or stream copy if the source is already compatible.',
          )
        }
        throw new Error(
          crashed
            ? 'FFmpeg crashed in the browser (often out of memory). Try a smaller or shorter file.'
            : `FFmpeg exited with code ${code}.`,
        )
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
        new Blob([new Uint8Array(bytes)], { type: outputMeta.mime }),
      )
      downloadBtn.disabled = false
      engineStatus.textContent = 'Done.'
      setProgress(1, '100%')
      setLog(`Finished · ${formatBytes(bytes.byteLength)} ${outputMeta.extension.toUpperCase()}`)

      await ffmpeg.deleteFile(inputName).catch(() => {})
      await ffmpeg.deleteFile(outputName).catch(() => {})
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      engineStatus.textContent = 'Failed.'
      setLog(message)
    } finally {
      setBusy(false)
      updatePresetDesc()
      updateFileHint()
    }
  })

  downloadBtn.addEventListener('click', () => {
    if (!outputUrl || !selectedFile) return
    const outputMeta = effectiveOutputForPreset(presetSelect.value, customSettings)
    const base = selectedFile.name.replace(/\.[^.]+$/, '')
    const a = document.createElement('a')
    a.href = outputUrl
    a.download = `${base}.${outputMeta.extension}`
    a.click()
  })

  return () => {
    clearOutput()
    terminateFFmpeg()
  }
}