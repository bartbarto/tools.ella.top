import { analyzeImage } from './analyze-image'
import { analyzeMatroska, isEbmlBuffer } from './analyze-matroska'
import { analyzeIsoBmff, isIsoBmffBuffer, sectionsFromMp4 } from './analyze-mp4'
import { probeWithMediaElement, sectionFromHtmlProbe } from './analyze-media'
import { analyzeBinaryHead, analyzeTextFile } from './analyze-text'
import { categorizeFile } from './detect'
import { METADATA_LIMITS } from './limits'
import type { AnalysisResult } from './types'

export async function analyzeFile(file: File): Promise<AnalysisResult> {
  if (file.size > METADATA_LIMITS.maxFileSizeBytes) {
    throw new Error(`File is too large (max ${METADATA_LIMITS.maxFileSizeBytes / (1024 * 1024)} MB).`)
  }

  const headSlice = file.slice(0, Math.min(file.size, 64 * 1024))
  const headBuf = await headSlice.arrayBuffer()
  const head = new Uint8Array(headBuf)
  const { category, detectedLabel } = categorizeFile(file, head)

  const fullBuffer = await file.arrayBuffer()

  if (category === 'image') {
    const image = await analyzeImage(file, fullBuffer)
    const previewUrl = image.thumbnailUrl ?? URL.createObjectURL(file)
    return {
      category,
      fileName: file.name,
      fileSize: file.size,
      mime: file.type || detectedLabel,
      detectedLabel,
      sections: image.sections,
      raw: image.raw,
      preview: {
        kind: 'image',
        objectUrl: previewUrl,
        rotation: image.rotation,
      },
    }
  }

  if (category === 'media') {
    const sections = []
    let raw: unknown = {}

    if (isIsoBmffBuffer(head)) {
      try {
        const mp4 = await analyzeIsoBmff(fullBuffer)
        const parsed = sectionsFromMp4(mp4)
        sections.push(...parsed.sections)
        raw = { ...((raw as object) || {}), mp4: parsed.raw }
      } catch (err) {
        sections.push({
          title: 'Container (MP4 / MOV)',
          rows: [
            {
              label: 'Parse error',
              value: err instanceof Error ? err.message : String(err),
            },
          ],
        })
      }
    } else if (isEbmlBuffer(head)) {
      try {
        const matroska = analyzeMatroska(fullBuffer)
        sections.push(...matroska.sections)
        raw = { ...((raw as object) || {}), matroska: matroska.raw }
      } catch (err) {
        sections.push({
          title: 'Container (WebM / Matroska)',
          rows: [
            {
              label: 'Parse error',
              value: err instanceof Error ? err.message : String(err),
            },
          ],
        })
      }
    }

    const htmlProbe = await probeWithMediaElement(file)
    sections.push(sectionFromHtmlProbe(htmlProbe))
    raw = { ...((raw as object) || {}), htmlProbe }

    const objectUrl = URL.createObjectURL(file)
    const mediaTag = htmlProbe.kind === 'audio' ? 'audio' : 'video'
    return {
      category,
      fileName: file.name,
      fileSize: file.size,
      mime: file.type || detectedLabel,
      detectedLabel,
      sections,
      raw,
      preview: { kind: 'media', objectUrl, mediaTag },
    }
  }

  if (category === 'text') {
    const text = await analyzeTextFile(file, head)
    return {
      category,
      fileName: file.name,
      fileSize: file.size,
      mime: file.type || detectedLabel,
      detectedLabel,
      sections: text.sections,
      raw: text.raw,
      preview: { kind: 'text', sample: text.preview },
    }
  }

  const binary = await analyzeBinaryHead(file, head)
  return {
    category,
    fileName: file.name,
    fileSize: file.size,
    mime: file.type || detectedLabel,
    detectedLabel,
    sections: binary.sections,
    raw: binary.raw,
    preview: { kind: 'text', sample: binary.preview },
  }
}