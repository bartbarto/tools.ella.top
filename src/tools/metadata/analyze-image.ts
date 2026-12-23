import exifr from 'exifr'
import { rowsFromObject } from './format'
import type { MetaRow, MetaSection } from './types'

export async function analyzeImage(
  file: File,
  buffer: ArrayBuffer,
): Promise<{
  sections: MetaSection[]
  raw: Record<string, unknown>
  thumbnailUrl?: string
  rotation?: number
  width?: number
  height?: number
}> {
  const parseOptions = {
    iptc: true,
    xmp: true,
    icc: true,
    tiff: true,
    mergeOutput: true,
    reviveValues: true,
  } as const

  let parsed: Record<string, unknown> = {}
  try {
    parsed = (await exifr.parse(file, parseOptions)) ?? {}
  } catch {
    parsed = {}
  }

  const bitmap = await decodeBitmapSize(file, buffer)

  const summaryRows: MetaRow[] = []
  if (bitmap.width && bitmap.height) {
    summaryRows.push({ label: 'Dimensions', value: `${bitmap.width}×${bitmap.height} px` })
  }
  const orientation = parsed.Orientation
  if (typeof orientation === 'number') {
    summaryRows.push({ label: 'Orientation (EXIF)', value: String(orientation) })
  }

  const exifRows = rowsFromObject(parsed, {
    skipKeys: new Set(['Thumbnail', 'Images', 'MakerNote']),
  })

  const sections: MetaSection[] = []
  if (summaryRows.length > 0) sections.push({ title: 'Image', rows: summaryRows })
  if (exifRows.length > 0) sections.push({ title: 'EXIF / metadata', rows: exifRows })

  let thumbnailUrl: string | undefined
  try {
    const thumb = await exifr.thumbnail(file)
    if (thumb) {
      thumbnailUrl = URL.createObjectURL(new Blob([thumb]))
    }
  } catch {
    /* no embedded thumb */
  }

  const rotation =
    typeof orientation === 'number' ? exifOrientationToDegrees(orientation) : undefined

  return {
    sections,
    raw: { exif: parsed },
    thumbnailUrl,
    rotation,
    width: bitmap.width,
    height: bitmap.height,
  }
}

function exifOrientationToDegrees(orientation: number): number | undefined {
  switch (orientation) {
    case 3:
      return 180
    case 6:
      return 90
    case 8:
      return 270
    default:
      return undefined
  }
}

function decodeBitmapSize(
  file: File,
  buffer: ArrayBuffer,
): Promise<{ width?: number; height?: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve({ width: img.naturalWidth, height: img.naturalHeight })
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      resolve(parseSimpleImageHeader(buffer))
    }
    img.src = url
  })
}

function parseSimpleImageHeader(buffer: ArrayBuffer): { width?: number; height?: number } {
  const view = new DataView(buffer)
  const bytes = new Uint8Array(buffer)
  if (bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50) {
    return {
      width: view.getUint32(16, false),
      height: view.getUint32(20, false),
    }
  }
  if (bytes.length >= 10 && bytes[0] === 0x47 && bytes[1] === 0x49) {
    return {
      width: view.getUint16(6, true),
      height: view.getUint16(8, true),
    }
  }
  return {}
}