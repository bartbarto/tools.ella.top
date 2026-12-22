import { CONVERTER_LIMITS } from './limits'

export type OutputPreset = {
  id: string
  label: string
  extension: string
  mime: string
  description: string
  maxDurationSeconds?: number
  buildArgs: (inputFile: string, outputFile: string, ctx: { durationSec: number }) => string[]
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
]

export function presetById(id: string): OutputPreset | undefined {
  return outputPresets.find((p) => p.id === id)
}