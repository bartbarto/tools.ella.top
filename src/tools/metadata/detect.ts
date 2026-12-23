import type { FileCategory } from './types'

const IMAGE_EXT = new Set([
  'jpg',
  'jpeg',
  'png',
  'gif',
  'webp',
  'avif',
  'heic',
  'heif',
  'tif',
  'tiff',
  'bmp',
  'ico',
  'jfif',
])

const MEDIA_EXT = new Set([
  'mp4',
  'm4v',
  'mov',
  'webm',
  'mkv',
  'avi',
  'mp3',
  'm4a',
  'aac',
  'wav',
  'ogg',
  'flac',
  'opus',
])

const TEXT_EXT = new Set([
  'txt',
  'text',
  'md',
  'markdown',
  'json',
  'jsonc',
  'xml',
  'html',
  'htm',
  'css',
  'js',
  'mjs',
  'cjs',
  'ts',
  'tsx',
  'jsx',
  'csv',
  'tsv',
  'yaml',
  'yml',
  'toml',
  'ini',
  'env',
  'log',
  'rtf',
  'svg',
  'eml',
  'ics',
  'vcf',
])

export function extensionFromName(name: string): string {
  const match = /\.([a-z0-9]+)$/i.exec(name.trim())
  return match ? match[1]!.toLowerCase() : ''
}

export type MagicMatch = { label: string; mime?: string; category?: FileCategory }

export function magicFromBytes(head: Uint8Array): MagicMatch | null {
  if (head.length >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) {
    return { label: 'EBML (WebM / Matroska)', mime: 'video/webm', category: 'media' }
  }
  if (head.length >= 12 && head[4] === 0x66 && head[5] === 0x74 && head[6] === 0x79 && head[7] === 0x70) {
    return { label: 'ISO BMFF (MP4 / MOV)', mime: 'video/mp4', category: 'media' }
  }
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) {
    return { label: 'JPEG', mime: 'image/jpeg', category: 'image' }
  }
  if (
    head.length >= 8 &&
    head[0] === 0x89 &&
    head[1] === 0x50 &&
    head[2] === 0x4e &&
    head[3] === 0x47 &&
    head[4] === 0x0d &&
    head[5] === 0x0a &&
    head[6] === 0x1a &&
    head[7] === 0x0a
  ) {
    return { label: 'PNG', mime: 'image/png', category: 'image' }
  }
  if (head.length >= 6) {
    const gif = String.fromCharCode(...head.slice(0, 6))
    if (gif === 'GIF87a' || gif === 'GIF89a') {
      return { label: 'GIF', mime: 'image/gif', category: 'image' }
    }
  }
  if (head.length >= 12 && head[0] === 0x52 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x46) {
    const form = String.fromCharCode(...head.slice(8, 12))
    if (form === 'AVI ') return { label: 'RIFF AVI', mime: 'video/x-msvideo', category: 'media' }
    if (form === 'WEBP') return { label: 'RIFF WebP', mime: 'image/webp', category: 'image' }
    if (form === 'WAVE') return { label: 'RIFF WAVE', mime: 'audio/wav', category: 'media' }
  }
  if (head.length >= 4 && head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46) {
    return { label: 'PDF', mime: 'application/pdf', category: 'binary' }
  }
  if (head.length >= 2 && head[0] === 0x50 && head[1] === 0x4b) {
    return { label: 'ZIP archive (also DOCX, XLSX, …)', category: 'binary' }
  }
  if (head.length >= 4 && head[0] === 0x4f && head[1] === 0x67 && head[2] === 0x67 && head[3] === 0x53) {
    return { label: 'Ogg container', mime: 'application/ogg', category: 'media' }
  }
  if (head.length >= 4 && head[0] === 0x66 && head[1] === 0x4c && head[2] === 0x61 && head[3] === 0x43) {
    return { label: 'FLAC', mime: 'audio/flac', category: 'media' }
  }
  if (head.length >= 3 && head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33) {
    return { label: 'MP3 (ID3 tag)', mime: 'audio/mpeg', category: 'media' }
  }
  return null
}

export function categorizeFile(file: File, head: Uint8Array): { category: FileCategory; detectedLabel: string } {
  const ext = extensionFromName(file.name)
  const magic = magicFromBytes(head)

  if (magic?.category) {
    return { category: magic.category, detectedLabel: magic.label }
  }
  if (file.type.startsWith('image/') || IMAGE_EXT.has(ext)) {
    return { category: 'image', detectedLabel: file.type || ext || 'Image' }
  }
  if (file.type.startsWith('video/') || file.type.startsWith('audio/') || MEDIA_EXT.has(ext)) {
    return { category: 'media', detectedLabel: file.type || ext || 'Media' }
  }
  if (file.type.startsWith('text/') || TEXT_EXT.has(ext)) {
    return { category: 'text', detectedLabel: file.type || ext || 'Text' }
  }
  if (looksLikeText(head)) {
    return { category: 'text', detectedLabel: 'Plain text (detected)' }
  }
  if (magic) {
    return { category: magic.category ?? 'binary', detectedLabel: magic.label }
  }
  return { category: 'binary', detectedLabel: file.type || 'Binary' }
}

function looksLikeText(head: Uint8Array): boolean {
  const sample = head.slice(0, Math.min(head.length, 4096))
  if (sample.length === 0) return true
  let control = 0
  for (const byte of sample) {
    if (byte === 0) return false
    if (byte < 9 || (byte > 13 && byte < 32)) control++
  }
  return control / sample.length < 0.02
}