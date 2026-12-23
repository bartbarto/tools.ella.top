import { walkEbml } from './ebml'
import { formatDurationSeconds } from './format'
import type { MetaRow, MetaSection } from './types'

const TRACK_TYPE: Record<number, string> = {
  1: 'Video',
  2: 'Audio',
  3: 'Complex',
  0x11: 'Subtitle',
}

type MatroskaTrack = {
  number: number
  type: number
  codecId: string
  name?: string
  language?: string
  width?: number
  height?: number
  sampleRate?: number
  channels?: number
  bitDepth?: number
}

function pathIncludes(path: string[], segment: string): boolean {
  return path.includes(segment)
}

export function analyzeMatroska(buffer: ArrayBuffer): {
  sections: MetaSection[]
  raw: { info: Record<string, unknown>; tracks: MatroskaTrack[] }
} {
  const buf = new Uint8Array(buffer)

  let timecodeScale = 1_000_000
  let durationTicks: number | undefined
  let docType = ''
  let muxingApp = ''
  let writingApp = ''

  const tracks: MatroskaTrack[] = []
  let current: Partial<MatroskaTrack> = {}
  let trackDepth = 0
  let videoDepth = 0
  let audioDepth = 0

  walkEbml(buf, 0, buf.length, [], {
    onMasterStart(name) {
      if (name === 'TrackEntry') {
        trackDepth++
        if (trackDepth === 1) current = {}
      }
      if (name === 'Video') videoDepth++
      if (name === 'Audio') audioDepth++
    },
    onMasterEnd(name) {
      if (name === 'Audio') audioDepth = Math.max(0, audioDepth - 1)
      if (name === 'Video') videoDepth = Math.max(0, videoDepth - 1)
      if (name === 'TrackEntry') {
        if (trackDepth === 1 && current.number !== undefined && current.codecId) {
          tracks.push({
            number: current.number,
            type: current.type ?? -1,
            codecId: current.codecId,
            name: current.name,
            language: current.language,
            width: current.width,
            height: current.height,
            sampleRate: current.sampleRate,
            channels: current.channels,
            bitDepth: current.bitDepth,
          })
        }
        trackDepth = Math.max(0, trackDepth - 1)
        if (trackDepth === 0) current = {}
      }
    },
    onLeaf(leaf) {
      const { name, value, path } = leaf
      const inTrack = trackDepth > 0
      const inVideo = videoDepth > 0
      const inAudio = audioDepth > 0

      if (name === 'TimecodeScale' && pathIncludes(path, 'Info') && typeof value === 'number') {
        timecodeScale = value
      }
      if (name === 'Duration' && pathIncludes(path, 'Info') && typeof value === 'number') {
        durationTicks = value
      }
      if (name === 'DocType' && typeof value === 'string') docType = value
      if (name === 'MuxingApp' && pathIncludes(path, 'Info') && typeof value === 'string') {
        muxingApp = value
      }
      if (name === 'WritingApp' && pathIncludes(path, 'Info') && typeof value === 'string') {
        writingApp = value
      }

      if (!inTrack) return

      if (name === 'TrackNumber' && typeof value === 'number') current.number = value
      if (name === 'TrackType' && typeof value === 'number') current.type = value
      if (name === 'CodecID' && typeof value === 'string') current.codecId = value
      if (name === 'Name' && typeof value === 'string') current.name = value
      if (name === 'Language' && typeof value === 'string') current.language = value
      if (inVideo && name === 'PixelWidth' && typeof value === 'number') current.width = value
      if (inVideo && name === 'PixelHeight' && typeof value === 'number') current.height = value
      if (inAudio && name === 'SamplingFrequency' && typeof value === 'number') {
        current.sampleRate = value
      }
      if (inAudio && name === 'Channels' && typeof value === 'number') {
        current.channels = Math.round(value)
      }
      if (inAudio && name === 'BitDepth' && typeof value === 'number') current.bitDepth = value
    },
  })

  const infoRows: MetaRow[] = [
    { label: 'DocType', value: docType || '—' },
    { label: 'MuxingApp', value: muxingApp || '—' },
    { label: 'WritingApp', value: writingApp || '—' },
    { label: 'TimecodeScale', value: String(timecodeScale) },
    {
      label: 'Duration',
      value:
        durationTicks !== undefined
          ? `${formatDurationSeconds((durationTicks * timecodeScale) / 1_000_000_000)} (matroska ticks)`
          : '—',
    },
  ]

  const trackSections: MetaSection[] = tracks.map((t) => {
    const typeLabel = TRACK_TYPE[t.type] ?? `Type ${t.type}`
    const rows: MetaRow[] = [
      { label: 'Track number', value: String(t.number) },
      { label: 'Kind', value: typeLabel },
      { label: 'CodecID', value: t.codecId },
      { label: 'Name', value: t.name || '—' },
      { label: 'Language', value: t.language || '—' },
    ]
    if (t.width !== undefined && t.height !== undefined) {
      rows.push({ label: 'Picture size', value: `${t.width}×${t.height}` })
    }
    if (t.sampleRate !== undefined) {
      const audioBits = [
        t.channels !== undefined ? `${t.channels} ch` : null,
        `${t.sampleRate} Hz`,
        t.bitDepth !== undefined ? `${t.bitDepth}-bit` : null,
      ]
        .filter(Boolean)
        .join(' · ')
      rows.push({ label: 'Audio', value: audioBits })
    }
    return {
      title: `Track ${t.number} · ${typeLabel} · ${t.codecId}`,
      rows,
    }
  })

  return {
    sections: [
      { title: 'Container (WebM / Matroska)', rows: infoRows },
      { title: 'Tracks', rows: [], subsections: trackSections },
    ],
    raw: {
      info: { docType, muxingApp, writingApp, timecodeScale, durationTicks },
      tracks,
    },
  }
}

export function isEbmlBuffer(head: Uint8Array): boolean {
  return head.length >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3
}