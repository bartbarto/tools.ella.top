import {
  buildCustomFfmpegArgs,
  customOutputMeta,
  customSettingsSummary,
  validateCustomSettings,
  type CustomConverterSettings,
} from './custom-settings'
import { CONVERTER_LIMITS } from './limits'

export type PresetBuildContext = {
  durationSec: number
  custom?: CustomConverterSettings
}

export type OutputPreset = {
  id: string
  label: string
  extension: string
  mime: string
  description: string
  maxDurationSeconds?: number
  buildArgs: (inputFile: string, outputFile: string, ctx: PresetBuildContext) => string[]
}

export const outputPresets: OutputPreset[] = [
  {
    id: 'mp4-h264',
    label: 'MP4 (H.264 + AAC)',
    extension: 'mp4',
    mime: 'video/mp4',
    description: 'Good default for sharing; re-encodes video and audio.',
    buildArgs: (input, output) => [
      '-i',
      input,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '23',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-movflags',
      '+faststart',
      output,
    ],
  },
  {
    id: 'mp4-h265',
    label: 'MP4 (H.265 + AAC, Mac-friendly)',
    extension: 'mp4',
    mime: 'video/mp4',
    description:
      'Smaller than H.264; hvc1 + 8-bit YUV for QuickTime/Safari. Uses the multithreaded WASM core; slower and needs the same COOP/COEP setup as dev/preview.',
    buildArgs: (input, output) => [
      '-i',
      input,
      '-threads',
      '1',
      '-c:v',
      'libx265',
      '-preset',
      'ultrafast',
      '-crf',
      '28',
      '-pix_fmt',
      'yuv420p',
      '-tag:v',
      'hvc1',
      '-x265-params',
      'pools=none:frame-threads=1:numa-pools=none:wpp=0:pmode=0:log-level=error',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-movflags',
      '+faststart',
      output,
    ],
  },
  {
    id: 'mp4-remux',
    label: 'MP4 (stream copy)',
    extension: 'mp4',
    mime: 'video/mp4',
    description: 'Fast remux when codecs are already MP4-compatible.',
    buildArgs: (input, output) => ['-i', input, '-c', 'copy', output],
  },
  {
    id: 'mp3',
    label: 'MP3 audio',
    extension: 'mp3',
    mime: 'audio/mpeg',
    description: 'Audio only, 192 kbps.',
    buildArgs: (input, output) => [
      '-i',
      input,
      '-vn',
      '-c:a',
      'libmp3lame',
      '-b:a',
      '192k',
      output,
    ],
  },
  {
    id: 'wav',
    label: 'WAV audio',
    extension: 'wav',
    mime: 'audio/wav',
    description: 'Uncompressed 16-bit PCM audio.',
    buildArgs: (input, output) => ['-i', input, '-vn', '-c:a', 'pcm_s16le', output],
  },
  {
    id: 'gif',
    label: 'GIF (short clip)',
    extension: 'gif',
    mime: 'image/gif',
    description: `Up to ${CONVERTER_LIMITS.maxGifDurationSeconds}s, max width ${CONVERTER_LIMITS.gifMaxWidth}px.`,
    maxDurationSeconds: CONVERTER_LIMITS.maxGifDurationSeconds,
    buildArgs: (input, output, ctx) => {
      const duration = Math.min(ctx.durationSec, CONVERTER_LIMITS.maxGifDurationSeconds)
      const w = CONVERTER_LIMITS.gifMaxWidth
      return [
        '-i',
        input,
        '-t',
        String(duration),
        '-vf',
        `fps=10,scale=${w}:-1:flags=lanczos`,
        output,
      ]
    },
  },
  {
    id: 'custom',
    label: 'Custom…',
    extension: 'mp4',
    mime: 'video/mp4',
    description: 'Your own container, codecs, and quality settings (saved in this browser).',
    buildArgs: (input, output, ctx) => {
      if (!ctx.custom) {
        throw new Error('Custom settings are missing.')
      }
      return buildCustomFfmpegArgs(ctx.custom, input, output)
    },
  },
]

export function presetById(id: string): OutputPreset | undefined {
  return outputPresets.find((p) => p.id === id)
}

export function effectiveOutputForPreset(
  presetId: string,
  custom?: CustomConverterSettings,
): { extension: string; mime: string } {
  if (presetId === 'custom' && custom) {
    return customOutputMeta(custom)
  }
  const preset = presetById(presetId)
  return {
    extension: preset?.extension ?? 'out',
    mime: preset?.mime ?? 'application/octet-stream',
  }
}

export function presetDescription(
  presetId: string,
  custom?: CustomConverterSettings,
  opts?: { libaomAv1EncodeAvailable?: boolean },
): string {
  if (presetId === 'custom' && custom) {
    const err = validateCustomSettings(custom, opts)
    if (err) return err
    return customSettingsSummary(custom)
  }
  return presetById(presetId)?.description ?? ''
}