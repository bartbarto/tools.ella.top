import type { CustomConverterSettings } from './custom-settings'
import { customNeedsMultithreadedCore } from './custom-settings'
import type { FFmpegCoreVariant } from './ffmpeg-loader'

export function ffmpegCoreVariantForJob(
  presetId: string,
  custom?: CustomConverterSettings,
): FFmpegCoreVariant {
  if (presetId === 'mp4-h265') return 'mt'
  if (presetId === 'custom' && custom && customNeedsMultithreadedCore(custom)) {
    return 'mt'
  }
  return 'st'
}

export function h265Job(presetId: string, custom?: CustomConverterSettings): boolean {
  if (presetId === 'mp4-h265') return true
  return presetId === 'custom' && custom !== undefined && customNeedsMultithreadedCore(custom)
}