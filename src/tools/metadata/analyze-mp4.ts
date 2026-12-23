import { createFile, type Movie, type MP4BoxBuffer, type Track } from 'mp4box'
import { formatDurationSeconds } from './format'
import type { MetaRow, MetaSection } from './types'

export function analyzeIsoBmff(buffer: ArrayBuffer): Promise<Movie> {
  return new Promise((resolve, reject) => {
    const mp4 = createFile()
    mp4.onError = (detail: string) => reject(new Error(detail))
    mp4.onReady = (info) => resolve(info)
    const ab = buffer.slice(0) as MP4BoxBuffer
    ab.fileStart = 0
    mp4.appendBuffer(ab)
    mp4.flush()
  })
}

const TRACK_TYPE_LABEL: Record<string, string> = {
  video: 'Video',
  audio: 'Audio',
  subtitles: 'Subtitles',
  metadata: 'Metadata',
}

export function sectionsFromMp4(info: Movie): { sections: MetaSection[]; raw: Movie } {
  const fileRows: MetaRow[] = [
    { label: 'Duration', value: formatDurationSeconds(info.duration / info.timescale) },
    { label: 'Timescale', value: String(info.timescale) },
    { label: 'MIME', value: info.mime || '—' },
    { label: 'Brands', value: info.brands?.join(', ') || '—' },
    { label: 'Created (moov)', value: info.created?.toISOString?.() ?? '—' },
    { label: 'Modified (moov)', value: info.modified?.toISOString?.() ?? '—' },
    { label: 'Fragmented', value: info.isFragmented ? 'yes' : 'no' },
    { label: 'Progressive', value: info.isProgressive ? 'yes' : 'no' },
  ]

  const trackSections: MetaSection[] = info.tracks.map((track) => trackSection(track))

  return {
    sections: [
      { title: 'Container (MP4 / MOV)', rows: fileRows },
      { title: 'Tracks', rows: [], subsections: trackSections },
    ],
    raw: info,
  }
}

function trackSection(track: Track): MetaSection {
  const typeLabel = track.type ? (TRACK_TYPE_LABEL[track.type] ?? track.type) : 'Unknown'
  const rows: MetaRow[] = [
    { label: 'Track ID', value: String(track.id) },
    { label: 'Type', value: typeLabel },
    { label: 'Codec (sample entry)', value: track.codec || '—' },
    { label: 'Handler name', value: track.name || '—' },
    { label: 'Language', value: track.language || '—' },
    { label: 'Timescale', value: String(track.timescale) },
    {
      label: 'Duration',
      value:
        track.timescale > 0
          ? `${formatDurationSeconds(track.duration / track.timescale)} (${track.duration} ticks)`
          : String(track.duration),
    },
    { label: 'Samples', value: String(track.nb_samples) },
    { label: 'Bitrate (est.)', value: track.bitrate ? `${Math.round(track.bitrate / 1000)} kbps` : '—' },
  ]
  if (track.video) {
    rows.push({
      label: 'Picture size',
      value: `${track.video.width}×${track.video.height}`,
    })
  }
  if (track.audio) {
    rows.push({
      label: 'Audio',
      value: `${track.audio.channel_count} ch · ${track.audio.sample_rate} Hz · ${track.audio.sample_size} bits/sample`,
    })
  }
  return { title: `Track ${track.id} · ${typeLabel} · ${track.codec || 'codec?'}`, rows }
}

export function isIsoBmffBuffer(head: Uint8Array): boolean {
  return head.length >= 12 && head[4] === 0x66 && head[5] === 0x74 && head[6] === 0x79 && head[7] === 0x70
}