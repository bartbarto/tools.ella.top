import { formatDurationSeconds } from './format'
import type { MetaRow, MetaSection } from './types'

export type HtmlMediaProbe = {
  duration?: number
  videoWidth?: number
  videoHeight?: number
  kind: 'video' | 'audio' | 'unknown'
}

export function probeWithMediaElement(file: File): Promise<HtmlMediaProbe> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
  const isAudio =
    file.type.startsWith('audio/') ||
    /\.(mp3|m4a|aac|wav|ogg|flac|opus)$/i.test(file.name)
    const el = document.createElement(isAudio ? 'audio' : 'video')
    el.preload = 'metadata'
    el.muted = true

    const finish = (probe: HtmlMediaProbe) => {
      URL.revokeObjectURL(url)
      resolve(probe)
    }

    el.onloadedmetadata = () => {
      const duration = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : undefined
      const video = el as HTMLVideoElement
      finish({
        duration,
        videoWidth: 'videoWidth' in video ? video.videoWidth || undefined : undefined,
        videoHeight: 'videoHeight' in video ? video.videoHeight || undefined : undefined,
        kind: isAudio ? 'audio' : 'video',
      })
    }
    el.onerror = () => finish({ kind: isAudio ? 'audio' : 'video' })
    el.src = url
  })
}

export function sectionFromHtmlProbe(probe: HtmlMediaProbe): MetaSection {
  const rows: MetaRow[] = [
    {
      label: 'Duration (browser)',
      value: probe.duration !== undefined ? formatDurationSeconds(probe.duration) : '—',
    },
  ]
  if (probe.videoWidth && probe.videoHeight) {
    rows.push({
      label: 'Decoded picture size (browser)',
      value: `${probe.videoWidth}×${probe.videoHeight}`,
    })
  }
  if (probe.kind === 'audio') {
    rows.push({ label: 'Kind', value: 'Audio (no video track in preview)' })
  }
  return { title: 'Playback metadata (browser)', rows }
}