export const CONVERTER_PRESET_STORAGE_KEY = 'tools.ella.converter.preset'
export const CONVERTER_CUSTOM_STORAGE_KEY = 'tools.ella.converter.custom'

export type CustomContainer = 'mp4' | 'mkv' | 'mov' | 'webm' | 'mp3' | 'm4a' | 'wav'

export type CustomStreamMode = 'encode' | 'copy' | 'none'

export type CustomVideoCodec = 'libx264' | 'libx265' | 'libaom-av1'

const VIDEO_CODEC_LABELS: Record<CustomVideoCodec, string> = {
  libx264: 'H.264 (libx264)',
  libx265: 'H.265 (libx265)',
  'libaom-av1': 'AV1 (libaom-av1) — TODO',
}

export type CustomAudioCodec = 'aac' | 'libmp3lame' | 'pcm_s16le' | 'libopus' | 'libvorbis'

export type CustomEncoderPreset = 'ultrafast' | 'veryfast' | 'fast' | 'medium'

export type CustomConverterSettings = {
  container: CustomContainer
  videoMode: CustomStreamMode
  audioMode: CustomStreamMode
  videoCodec: CustomVideoCodec
  audioCodec: CustomAudioCodec
  encoderPreset: CustomEncoderPreset
  crf: number
  audioBitrateKbps: number
  macHevc: boolean
  fastStart: boolean
  extraArgs: string
}

export const DEFAULT_CUSTOM_SETTINGS: CustomConverterSettings = {
  container: 'mp4',
  videoMode: 'encode',
  audioMode: 'encode',
  videoCodec: 'libx264',
  audioCodec: 'aac',
  encoderPreset: 'veryfast',
  crf: 23,
  audioBitrateKbps: 128,
  macHevc: true,
  fastStart: true,
  extraArgs: '',
}

const CONTAINER_META: Record<
  CustomContainer,
  { extension: string; mime: string; video: boolean; audio: boolean }
> = {
  mp4: { extension: 'mp4', mime: 'video/mp4', video: true, audio: true },
  mkv: { extension: 'mkv', mime: 'video/x-matroska', video: true, audio: true },
  mov: { extension: 'mov', mime: 'video/quicktime', video: true, audio: true },
  webm: { extension: 'webm', mime: 'video/webm', video: true, audio: true },
  mp3: { extension: 'mp3', mime: 'audio/mpeg', video: false, audio: true },
  m4a: { extension: 'm4a', mime: 'audio/mp4', video: false, audio: true },
  wav: { extension: 'wav', mime: 'audio/wav', video: false, audio: true },
}

const VIDEO_CODEC_CONTAINERS: Record<CustomVideoCodec, CustomContainer[]> = {
  libx264: ['mp4', 'mkv', 'mov'],
  libx265: ['mp4', 'mkv', 'mov'],
  'libaom-av1': ['webm'],
}

export function videoCodecLabel(codec: CustomVideoCodec): string {
  return VIDEO_CODEC_LABELS[codec]
}

export function videoCodecsForContainer(container: CustomContainer): CustomVideoCodec[] {
  return (Object.keys(VIDEO_CODEC_CONTAINERS) as CustomVideoCodec[]).filter((codec) =>
    VIDEO_CODEC_CONTAINERS[codec].includes(container),
  )
}

function aomCpuUsed(preset: CustomEncoderPreset): string {
  switch (preset) {
    case 'ultrafast':
      return '8'
    case 'veryfast':
      return '7'
    case 'fast':
      return '6'
    default:
      return '4'
  }
}

export const AUDIO_CODEC_CONTAINERS: Record<CustomAudioCodec, CustomContainer[]> = {
  aac: ['mp4', 'mkv', 'mov', 'm4a'],
  libmp3lame: ['mp3', 'mkv', 'mp4'],
  pcm_s16le: ['wav', 'mkv', 'mov'],
  libopus: ['webm', 'mkv'],
  libvorbis: ['webm', 'mkv'],
}

const UNSAFE_EXTRA_TOKENS = new Set(['-i', '-y', '-n', '-c', '-codec', '-c:v', '-c:a', '-vn', '-an'])

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, Math.round(value)))
}

function parseExtraArgs(raw: string): string[] | null {
  const trimmed = raw.trim()
  if (!trimmed) return []

  const tokens: string[] = []
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g
  let match: RegExpExecArray | null
  while ((match = re.exec(trimmed)) !== null) {
    const token = (match[1] ?? match[2] ?? match[3] ?? '').trim()
    if (!token) continue
    if (token.length > 200) return null
    if (!/^[\w@.:+=[\],/%-]+$/.test(token)) return null
    if (UNSAFE_EXTRA_TOKENS.has(token.toLowerCase())) return null
    tokens.push(token)
  }
  return tokens
}

export function loadStoredCustomSettings(): CustomConverterSettings {
  try {
    const raw = localStorage.getItem(CONVERTER_CUSTOM_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_CUSTOM_SETTINGS }
    return normalizeCustomSettings(JSON.parse(raw) as Partial<CustomConverterSettings>)
  } catch {
    return { ...DEFAULT_CUSTOM_SETTINGS }
  }
}

export function saveCustomSettings(settings: CustomConverterSettings): void {
  localStorage.setItem(CONVERTER_CUSTOM_STORAGE_KEY, JSON.stringify(settings))
}

export function loadStoredPresetId(): string | null {
  return localStorage.getItem(CONVERTER_PRESET_STORAGE_KEY)
}

export function savePresetId(id: string): void {
  localStorage.setItem(CONVERTER_PRESET_STORAGE_KEY, id)
}

export function normalizeCustomSettings(
  partial: Partial<CustomConverterSettings>,
): CustomConverterSettings {
  const container =
    partial.container && partial.container in CONTAINER_META
      ? partial.container
      : DEFAULT_CUSTOM_SETTINGS.container

  const meta = CONTAINER_META[container]

  let videoMode = partial.videoMode ?? DEFAULT_CUSTOM_SETTINGS.videoMode
  let audioMode = partial.audioMode ?? DEFAULT_CUSTOM_SETTINGS.audioMode

  if (!meta.video) {
    videoMode = 'none'
  }
  if (!meta.audio) {
    audioMode = 'encode'
  }

  if (videoMode === 'none' && audioMode === 'none') {
    audioMode = 'encode'
  }

  return {
    container,
    videoMode: meta.video ? videoMode : 'none',
    audioMode: meta.audio ? audioMode : 'none',
    videoCodec: sanitizeVideoCodec(partial.videoCodec, container),
    audioCodec: sanitizeAudioCodec(partial.audioCodec),
    encoderPreset: sanitizeEncoderPreset(partial.encoderPreset),
    crf: clampInt(partial.crf ?? DEFAULT_CUSTOM_SETTINGS.crf, 0, 51),
    audioBitrateKbps: clampInt(
      partial.audioBitrateKbps ?? DEFAULT_CUSTOM_SETTINGS.audioBitrateKbps,
      32,
      320,
    ),
    macHevc: partial.macHevc ?? DEFAULT_CUSTOM_SETTINGS.macHevc,
    fastStart: partial.fastStart ?? DEFAULT_CUSTOM_SETTINGS.fastStart,
    extraArgs: typeof partial.extraArgs === 'string' ? partial.extraArgs : '',
  }
}

function sanitizeVideoCodec(value: unknown, container: CustomContainer): CustomVideoCodec {
  const codecs = videoCodecsForContainer(container)
  if (codecs.includes(value as CustomVideoCodec)) {
    return value as CustomVideoCodec
  }
  if (container === 'webm') return 'libaom-av1'
  return DEFAULT_CUSTOM_SETTINGS.videoCodec
}

function sanitizeAudioCodec(value: unknown): CustomAudioCodec {
  const codecs: CustomAudioCodec[] = [
    'aac',
    'libmp3lame',
    'pcm_s16le',
    'libopus',
    'libvorbis',
  ]
  return codecs.includes(value as CustomAudioCodec)
    ? (value as CustomAudioCodec)
    : DEFAULT_CUSTOM_SETTINGS.audioCodec
}

function sanitizeEncoderPreset(value: unknown): CustomEncoderPreset {
  const presets: CustomEncoderPreset[] = ['ultrafast', 'veryfast', 'fast', 'medium']
  return presets.includes(value as CustomEncoderPreset)
    ? (value as CustomEncoderPreset)
    : DEFAULT_CUSTOM_SETTINGS.encoderPreset
}

export function customOutputMeta(settings: CustomConverterSettings): {
  extension: string
  mime: string
} {
  const meta = CONTAINER_META[settings.container]
  return { extension: meta.extension, mime: meta.mime }
}

export function customNeedsMultithreadedCore(settings: CustomConverterSettings): boolean {
  return settings.videoMode === 'encode' && settings.videoCodec === 'libx265'
}

export function audioCodecsForContainer(container: CustomContainer): CustomAudioCodec[] {
  return (Object.keys(AUDIO_CODEC_CONTAINERS) as CustomAudioCodec[]).filter((codec) =>
    AUDIO_CODEC_CONTAINERS[codec].includes(container),
  )
}

export function validateCustomSettings(
  settings: CustomConverterSettings,
  opts?: { libaomAv1EncodeAvailable?: boolean },
): string | null {
  const meta = CONTAINER_META[settings.container]

  if (!meta.video && settings.videoMode !== 'none') {
    return `.${meta.extension} is audio-only; video must be disabled.`
  }
  if (meta.video && settings.videoMode === 'none' && settings.audioMode === 'none') {
    return 'Enable at least one of video or audio.'
  }

  if (settings.videoMode === 'encode') {
    if (!meta.video) {
      return 'This container cannot hold a video track.'
    }
    if (!VIDEO_CODEC_CONTAINERS[settings.videoCodec].includes(settings.container)) {
      const hint =
        settings.container === 'webm'
          ? 'WebM re-encode supports AV1 (libaom-av1) only.'
          : 'Try MP4, MKV, or MOV for H.264/H.265.'
      return `${settings.videoCodec} is not compatible with .${meta.extension}. ${hint}`
    }
    if (settings.videoCodec === 'libx265' && settings.container === 'mp4' && settings.macHevc === false) {
      return 'H.265 in MP4 without Mac-friendly tags may not play in QuickTime. Enable “Mac HEVC (hvc1)” or pick MKV.'
    }
    if (
      settings.videoCodec === 'libaom-av1' &&
      opts?.libaomAv1EncodeAvailable === false
    ) {
      return 'AV1 encoding needs libaom-av1 in FFmpeg WASM; the bundled @ffmpeg/core build does not include it yet (AV1 decode only). Use WebM with video copy, or MP4 with H.264/H.265.'
    }
  }

  if (settings.audioMode === 'encode') {
    if (!AUDIO_CODEC_CONTAINERS[settings.audioCodec].includes(settings.container)) {
      const allowed = AUDIO_CODEC_CONTAINERS[settings.audioCodec].map((c) => `.${c}`).join(', ')
      return `${settings.audioCodec} is not compatible with .${settings.container}. Use ${allowed}.`
    }
    if (settings.container === 'mp3' && settings.audioCodec !== 'libmp3lame') {
      return 'MP3 output requires the libmp3lame audio codec.'
    }
    if (settings.container === 'm4a' && settings.audioCodec !== 'aac') {
      return 'M4A output requires AAC audio.'
    }
    if (settings.container === 'wav' && settings.audioCodec !== 'pcm_s16le') {
      return 'WAV output requires PCM (pcm_s16le) audio.'
    }
    if (
      settings.container === 'webm' &&
      settings.audioCodec !== 'libopus' &&
      settings.audioCodec !== 'libvorbis'
    ) {
      return 'WebM needs Opus or Vorbis audio when re-encoding.'
    }
  }

  const extra = parseExtraArgs(settings.extraArgs)
  if (extra === null) {
    return 'Extra FFmpeg arguments look invalid. Use simple flags only; -i and codec options are set for you.'
  }

  return null
}

function x265SafetyParams(): string {
  return 'pools=none:frame-threads=1:numa-pools=none:wpp=0:pmode=0:log-level=error'
}

export function buildCustomFfmpegArgs(
  settings: CustomConverterSettings,
  inputFile: string,
  outputFile: string,
): string[] {
  const error = validateCustomSettings(settings)
  if (error) {
    throw new Error(error)
  }

  const extra = parseExtraArgs(settings.extraArgs) ?? []
  const args: string[] = ['-i', inputFile]

  if (settings.videoMode === 'none') {
    args.push('-vn')
  } else if (settings.videoMode === 'copy') {
    args.push('-c:v', 'copy')
  } else {
    args.push('-threads', '1', '-c:v', settings.videoCodec)
    if (settings.videoCodec === 'libaom-av1') {
      args.push(
        '-cpu-used',
        aomCpuUsed(settings.encoderPreset),
        '-crf',
        String(settings.crf),
        '-pix_fmt',
        'yuv420p',
      )
    } else {
      args.push('-preset', settings.encoderPreset, '-crf', String(settings.crf))
      if (settings.videoCodec === 'libx265') {
        args.push('-pix_fmt', 'yuv420p')
        if (settings.macHevc && (settings.container === 'mp4' || settings.container === 'mov')) {
          args.push('-tag:v', 'hvc1')
        }
        args.push('-x265-params', x265SafetyParams())
      }
    }
  }

  if (settings.audioMode === 'none') {
    args.push('-an')
  } else if (settings.audioMode === 'copy') {
    args.push('-c:a', 'copy')
  } else {
    args.push('-c:a', settings.audioCodec)
    if (settings.audioCodec !== 'pcm_s16le') {
      args.push('-b:a', `${settings.audioBitrateKbps}k`)
    }
  }

  if (
    settings.fastStart &&
    (settings.container === 'mp4' || settings.container === 'mov') &&
    settings.videoMode !== 'none'
  ) {
    args.push('-movflags', '+faststart')
  }

  args.push(...extra, outputFile)
  return args
}

/** Adjust modes/codecs when the container changes so the form stays valid. */
export function applyContainerDefaults(
  settings: CustomConverterSettings,
  nextContainer: CustomContainer,
): CustomConverterSettings {
  const meta = CONTAINER_META[nextContainer]
  let next: CustomConverterSettings = { ...settings, container: nextContainer }

  if (!meta.video) {
    next.videoMode = 'none'
  }
  if (!meta.audio) {
    next.audioMode = 'encode'
  }

  if (nextContainer === 'mp3') {
    next = { ...next, videoMode: 'none', audioMode: 'encode', audioCodec: 'libmp3lame' }
  } else if (nextContainer === 'm4a') {
    next = { ...next, videoMode: 'none', audioMode: 'encode', audioCodec: 'aac' }
  } else if (nextContainer === 'wav') {
    next = { ...next, videoMode: 'none', audioMode: 'encode', audioCodec: 'pcm_s16le' }
  } else if (nextContainer === 'webm') {
    if (next.videoMode === 'encode' || !VIDEO_CODEC_CONTAINERS[next.videoCodec].includes('webm')) {
      next = { ...next, videoCodec: 'libaom-av1' }
    }
    if (next.audioMode === 'encode' && next.audioCodec !== 'libopus' && next.audioCodec !== 'libvorbis') {
      next.audioCodec = 'libopus'
    }
  } else if (next.videoMode === 'encode') {
    if (!VIDEO_CODEC_CONTAINERS[next.videoCodec].includes(nextContainer)) {
      next.videoCodec = 'libx264'
    }
    if (
      next.audioMode === 'encode' &&
      !AUDIO_CODEC_CONTAINERS[next.audioCodec].includes(nextContainer)
    ) {
      next.audioCodec = 'aac'
    }
  }

  return next
}

export function customSettingsSummary(settings: CustomConverterSettings): string {
  const parts: string[] = []
  if (settings.videoMode === 'encode') {
    parts.push(`${videoCodecLabel(settings.videoCodec)} CRF ${settings.crf}`)
  } else if (settings.videoMode === 'copy') {
    parts.push('video copy')
  }
  if (settings.audioMode === 'encode') {
    parts.push(`${settings.audioCodec} ${settings.audioBitrateKbps}k`)
  } else if (settings.audioMode === 'copy') {
    parts.push('audio copy')
  }
  return `Custom .${settings.container} · ${parts.join(' · ')} · saved in this browser`
}