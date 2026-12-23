export const METADATA_LIMITS = {
  maxFileSizeBytes: 128 * 1024 * 1024,
  /** Bytes read for text inspection and preview (large files stay partially sampled). */
  textSampleBytes: 256 * 1024,
  textPreviewChars: 12_000,
} as const

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function limitsSummary(): string {
  return `Up to ${formatBytes(METADATA_LIMITS.maxFileSizeBytes)} per file · processed locally in your browser`
}