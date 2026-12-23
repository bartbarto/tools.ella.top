// TODO: WebM AV1 encode — bundled @ffmpeg/core has dav1d decode only; need core built with libaom-av1 (or WebCodecs path).
import type { FFmpeg } from '@ffmpeg/ffmpeg'
let libaomAv1EncodeAvailable: boolean | null = null
let probePromise: Promise<boolean> | null = null

export function resetEncoderProbeCache(): void {
  libaomAv1EncodeAvailable = null
  probePromise = null
}

export async function probeLibaomAv1Encode(ffmpeg: FFmpeg): Promise<boolean> {
  if (libaomAv1EncodeAvailable !== null) {
    return libaomAv1EncodeAvailable
  }
  if (probePromise) {
    return probePromise
  }

  probePromise = (async () => {
    const code = await ffmpeg.exec(['-hide_banner', '-h', 'encoder=libaom-av1'], 30_000)
    libaomAv1EncodeAvailable = code === 0
    return libaomAv1EncodeAvailable
  })().catch(() => {
    libaomAv1EncodeAvailable = false
    return false
  })

  return probePromise
}