import { FFmpeg } from '@ffmpeg/ffmpeg'
import { toBlobURL } from '@ffmpeg/util'
import coreURL from '@ffmpeg/core?url'
import wasmURL from '@ffmpeg/core/wasm?url'
import classWorkerURL from '@ffmpeg/ffmpeg/worker?url'
import { CONVERTER_LIMITS } from './limits'

let ffmpeg: FFmpeg | null = null
let loadPromise: Promise<FFmpeg> | null = null

export function getFFmpeg(): FFmpeg | null {
  return ffmpeg
}

export function loadFFmpeg(onLog?: (message: string) => void): Promise<FFmpeg> {
  if (ffmpeg?.loaded) return Promise.resolve(ffmpeg)
  if (loadPromise) return loadPromise

  loadPromise = (async () => {
    const instance = new FFmpeg()
    if (onLog) {
      instance.on('log', ({ message }) => onLog(message))
    }

    await instance.load({
      coreURL: await toBlobURL(coreURL, 'text/javascript'),
      wasmURL: await toBlobURL(wasmURL, 'application/wasm'),
      classWorkerURL,
      threads: CONVERTER_LIMITS.ffmpegThreads,
    })

    ffmpeg = instance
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
}