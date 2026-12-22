export const CONVERTER_LIMITS = {
  /** Rough in-browser memory budget for one job (input + output in MEMFS). */
  maxFileSizeBytes: 80 * 1024 * 1024,
  maxDurationSeconds: 10 * 60,
  maxGifDurationSeconds: 15,
  gifMaxWidth: 480,
  execTimeoutMs: 12 * 60 * 1000,
  /** Single-threaded core keeps memory predictable in the tab. */
  ffmpegThreads: 1,
} as const

const EXTENSION_MIME: Record<string, string[]> = {
  mp4: ['video/mp4'],
  webm: ['video/webm'],
  mkv: ['video/x-matroska', 'video/webm'],
  mov: ['video/quicktime'],
  avi: ['video/x-msvideo', 'video/avi'],
  m4v: ['video/x-m4v', 'video/mp4'],
  mp3: ['audio/mpeg', 'audio/mp3'],
  m4a: ['audio/mp4', 'audio/x-m4a'],
  aac: ['audio/aac'],
  wav: ['audio/wav', 'audio/wave', 'audio/x-wav'],
  ogg: ['audio/ogg', 'application/ogg'],
  flac: ['audio/flac'],
  gif: ['image/gif'],
}

export const ALLOWED_INPUT_EXTENSIONS = new Set(Object.keys(EXTENSION_MIME))

export function extensionFromName(name: string): string {
  const match = /\.([a-z0-9]+)$/i.exec(name.trim())
  return match ? match[1]!.toLowerCase() : ''
}

export function isAllowedInput(file: File): boolean {
  const ext = extensionFromName(file.name)
  if (!ALLOWED_INPUT_EXTENSIONS.has(ext)) return false
  if (file.type) {
    const allowed = EXTENSION_MIME[ext]
    if (allowed && !allowed.includes(file.type) && !file.type.startsWith('video/') && !file.type.startsWith('audio/')) {
      // Trust extension when browser reports empty or generic octet-stream.
      if (file.type !== 'application/octet-stream' && file.type !== '') return false
    }
  }
  return true
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function limitsSummary(): string {
  return `Up to ${formatBytes(CONVERTER_LIMITS.maxFileSizeBytes)} per file · max ${CONVERTER_LIMITS.maxDurationSeconds / 60} min · runs locally in your browser`
}