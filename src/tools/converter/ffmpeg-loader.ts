import { FFmpeg } from '@ffmpeg/ffmpeg'
import { toBlobURL } from '@ffmpeg/util'
import coreSTURL from '@ffmpeg/core?url'
import wasmSTURL from '@ffmpeg/core/wasm?url'
import classWorkerURL from '@ffmpeg/ffmpeg/worker?url'
import { resetEncoderProbeCache } from './encoder-probe'
import { CONVERTER_LIMITS } from './limits'

export type FFmpegCoreVariant = 'st' | 'mt'

let ffmpeg: FFmpeg | null = null
let loadPromise: Promise<FFmpeg> | null = null
let loadedVariant: FFmpegCoreVariant | null = null

export function getFFmpeg(): FFmpeg | null {
  return ffmpeg
}

export function crossOriginIsolatedForFFmpeg(): boolean {
  return typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated
}

async function coreAssetUrls(variant: FFmpegCoreVariant): Promise<{ coreURL: string; wasmURL: string }> {
  if (variant === 'mt') {
    const [core, wasm] = await Promise.all([
      import('@ffmpeg/core-mt?url'),
      import('@ffmpeg/core-mt/wasm?url'),
    ])
    return { coreURL: core.default, wasmURL: wasm.default }
  }
  return { coreURL: coreSTURL, wasmURL: wasmSTURL }
}

export function loadFFmpeg(
  onLog?: (message: string) => void,
  options?: { variant?: FFmpegCoreVariant },
): Promise<FFmpeg> {
  const variant = options?.variant ?? 'st'

  if (variant === 'mt' && !crossOriginIsolatedForFFmpeg()) {
    return Promise.reject(
      new Error(
        'H.265 encoding needs cross-origin isolation (COOP/COEP headers). Use the deployed site or run yarn dev, not a plain static file open.',
      ),
    )
  }

  if (ffmpeg?.loaded && loadedVariant === variant) {
    return Promise.resolve(ffmpeg)
  }

  if (ffmpeg) {
    terminateFFmpeg()
  }

  if (loadPromise) {
    return loadPromise
  }

  loadPromise = (async () => {
    const instance = new FFmpeg()
    if (onLog) {
      instance.on('log', ({ message }) => onLog(message))
    }

    const { coreURL, wasmURL } = await coreAssetUrls(variant)

    await instance.load({
      coreURL: await toBlobURL(coreURL, 'text/javascript'),
      wasmURL: await toBlobURL(wasmURL, 'application/wasm'),
      classWorkerURL,
      threads: CONVERTER_LIMITS.ffmpegThreads,
    })

    ffmpeg = instance
    loadedVariant = variant
    return instance
  })()

  return loadPromise.catch((err) => {
    loadPromise = null
    throw err
  })
}

export function terminateFFmpeg(): void {
  ffmpeg?.terminate()
  ffmpeg = null
  loadPromise = null
  loadedVariant = null
  resetEncoderProbeCache()
}