import { extensionFromName } from './limits'

const VIDEO_EXTENSIONS = new Set(['mp4', 'webm', 'mkv', 'mov', 'avi', 'm4v', 'gif'])

export function probeMediaDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const ext = extensionFromName(file.name)
    const useVideo =
      file.type.startsWith('video/') || (ext !== '' && VIDEO_EXTENSIONS.has(ext))

    const el = document.createElement(useVideo ? 'video' : 'audio')
    el.preload = 'metadata'
    el.muted = true

    const cleanup = () => URL.revokeObjectURL(url)

    el.onloadedmetadata = () => {
      const duration = el.duration
      cleanup()
      if (!Number.isFinite(duration) || duration <= 0) {
        reject(new Error('Could not determine media length.'))
        return
      }
      resolve(duration)
    }
    el.onerror = () => {
      cleanup()
      reject(new Error('Could not read file metadata. Try another format.'))
    }
    el.src = url
  })
}