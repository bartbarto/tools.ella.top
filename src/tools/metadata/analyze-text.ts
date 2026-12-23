import { METADATA_LIMITS } from './limits'
import type { MetaRow, MetaSection } from './types'

export type TextAnalysis = {
  sections: MetaSection[]
  raw: Record<string, unknown>
  preview: string
}

export async function analyzeTextFile(file: File, head: Uint8Array): Promise<TextAnalysis> {
  const sample = await readTextSample(file)
  const decoded = decodeTextSample(head, sample.bytes)

  const stats = textStats(decoded.text)
  const headers = detectTextHeaders(decoded.text, head)

  const fileRows: MetaRow[] = [
    { label: 'Declared charset', value: decoded.charset },
    { label: 'BOM', value: decoded.bomLabel },
    { label: 'Sample size', value: `${formatNum(sample.bytes.length)} of ${formatNum(file.size)} bytes` },
    { label: 'Likely line endings', value: stats.lineEnding },
    { label: 'Lines (in sample)', value: String(stats.lines) },
    { label: 'Longest line (sample)', value: String(stats.longestLine) },
    { label: 'Control / non-printable chars', value: String(stats.controlChars) },
    { label: 'Null bytes in sample', value: String(stats.nullBytes) },
  ]

  const sections: MetaSection[] = [{ title: 'Text file', rows: fileRows }]
  if (headers.length > 0) {
    sections.push({
      title: 'Detected headers & structure',
      rows: headers,
    })
  }
  if (decoded.warnings.length > 0) {
    sections.push({
      title: 'Notes',
      rows: decoded.warnings.map((w, i) => ({ label: `Note ${i + 1}`, value: w })),
    })
  }

  const preview = buildPreview(decoded.text)

  return {
    sections,
    raw: { charset: decoded.charset, bom: decoded.bomLabel, stats, headers },
    preview,
  }
}

async function readTextSample(file: File): Promise<{ bytes: Uint8Array }> {
  const take = Math.min(file.size, METADATA_LIMITS.textSampleBytes)
  if (take === file.size) {
    const buf = await file.arrayBuffer()
    return { bytes: new Uint8Array(buf) }
  }
  const head = file.slice(0, take)
  const buf = await head.arrayBuffer()
  return { bytes: new Uint8Array(buf) }
}

type DecodedText = {
  text: string
  charset: string
  bomLabel: string
  warnings: string[]
}

function decodeTextSample(head: Uint8Array, sample: Uint8Array): DecodedText {
  const warnings: string[] = []
  const bom = detectBom(sample)
  if (bom) {
    const text = bom.decode(sample.slice(bom.length))
    return { text, charset: bom.charset, bomLabel: bom.label, warnings }
  }

  if (looksUtf16(head)) {
    warnings.push('No BOM but byte pattern resembles UTF-16 — guessed UTF-16 LE.')
    const text = decodeUtf16Le(sample)
    return { text, charset: 'UTF-16 LE (guessed)', bomLabel: 'none', warnings }
  }

  const utf8 = decodeUtf8(sample)
  if (utf8.invalidRatio < 0.005) {
    return { text: utf8.text, charset: 'UTF-8', bomLabel: 'none', warnings }
  }

  warnings.push(`UTF-8 decode had ~${(utf8.invalidRatio * 100).toFixed(1)}% replacement chars — showing Latin-1 fallback.`)
  const latin = Array.from(sample, (b) => (b <= 0xff ? String.fromCodePoint(b) : '�')).join('')
  return { text: latin, charset: 'ISO-8859-1 (fallback)', bomLabel: 'none', warnings }
}

function detectBom(bytes: Uint8Array):
  | { length: number; charset: string; label: string; decode: (b: Uint8Array) => string }
  | null {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return {
      length: 3,
      charset: 'UTF-8',
      label: 'UTF-8 BOM (EF BB BF)',
      decode: (b) => decodeUtf8(b).text,
    }
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return {
      length: 2,
      charset: 'UTF-16 LE',
      label: 'UTF-16 LE BOM',
      decode: decodeUtf16Le,
    }
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return {
      length: 2,
      charset: 'UTF-16 BE',
      label: 'UTF-16 BE BOM',
      decode: decodeUtf16Be,
    }
  }
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xfe && bytes[2] === 0 && bytes[3] === 0) {
    return {
      length: 4,
      charset: 'UTF-32 LE',
      label: 'UTF-32 LE BOM',
      decode: (b) => decodeUtf32Le(b),
    }
  }
  return null
}

function decodeUtf8(bytes: Uint8Array): { text: string; invalidRatio: number } {
  const decoder = new TextDecoder('utf-8', { fatal: false })
  const text = decoder.decode(bytes)
  const replacements = (text.match(/\uFFFD/g) ?? []).length
  return { text, invalidRatio: bytes.length > 0 ? replacements / bytes.length : 0 }
}

function decodeUtf16Le(bytes: Uint8Array): string {
  return new TextDecoder('utf-16le').decode(bytes)
}

function decodeUtf16Be(bytes: Uint8Array): string {
  return new TextDecoder('utf-16be').decode(bytes)
}

function decodeUtf32Le(bytes: Uint8Array): string {
  const chars: string[] = []
  for (let i = 0; i + 3 < bytes.length; i += 4) {
    const cp =
      bytes[i]! | (bytes[i + 1]! << 8) | (bytes[i + 2]! << 16) | (bytes[i + 3]! << 24)
    if (cp === 0) continue
    chars.push(String.fromCodePoint(cp))
  }
  return chars.join('')
}

function looksUtf16(head: Uint8Array): boolean {
  const n = Math.min(head.length, 200)
  let zeros = 0
  for (let i = 0; i < n; i++) {
    if (head[i] === 0) zeros++
  }
  return zeros / n > 0.3
}

function textStats(text: string): {
  lineEnding: string
  lines: number
  longestLine: number
  controlChars: number
  nullBytes: number
} {
  const crlf = (text.match(/\r\n/g) ?? []).length
  const lf = (text.match(/(?<!\r)\n/g) ?? []).length
  const cr = (text.match(/\r(?!\n)/g) ?? []).length
  let lineEnding = 'LF'
  if (crlf > lf && crlf > cr) lineEnding = 'CRLF'
  else if (cr > lf && cr > crlf) lineEnding = 'CR'
  else if (lf === 0 && cr === 0 && crlf === 0) lineEnding = 'none / single line'

  const lines = text.split(/\r\n|\n|\r/)
  let longestLine = 0
  let controlChars = 0
  let nullBytes = 0
  for (const line of lines) {
    longestLine = Math.max(longestLine, line.length)
    for (let i = 0; i < line.length; i++) {
      const code = line.charCodeAt(i)
      if (code === 0) nullBytes++
      if (code < 32 && code !== 9 && code !== 10 && code !== 13) controlChars++
    }
  }
  return { lineEnding, lines: lines.length, longestLine, controlChars, nullBytes }
}

function detectTextHeaders(text: string, head: Uint8Array): MetaRow[] {
  const rows: MetaRow[] = []
  const first = text.slice(0, 8192)
  const trimmed = first.trimStart()

  if (trimmed.startsWith('---')) {
    const end = trimmed.indexOf('\n---', 3)
    if (end > 0) rows.push({ label: 'YAML front matter', value: 'Leading --- block detected' })
  }
  if (trimmed.startsWith('#!')) {
    rows.push({ label: 'Shebang', value: trimmed.split('\n')[0] ?? '' })
  }
  if (/^<\?xml\b/i.test(trimmed)) {
    rows.push({ label: 'XML declaration', value: trimmed.match(/^<\?xml[^?]*\?>/)?.[0] ?? 'yes' })
  }
  if (/^<!DOCTYPE\s+html/i.test(trimmed) || /<html[\s>]/i.test(first)) {
    rows.push({ label: 'HTML document', value: 'DOCTYPE or <html> detected' })
  }
  if (/^HTTP\/\d(\.\d)?\s+\d{3}/m.test(first)) {
    rows.push({ label: 'HTTP message', value: 'Status line found in file' })
  }
  if (/^MIME-Version:/im.test(first) || /^Content-Type:/im.test(first)) {
    rows.push({ label: 'MIME / email headers', value: 'MIME-style headers detected' })
  }
  if (/^From:\s/m.test(first) && /^Subject:/im.test(first)) {
    rows.push({ label: 'Email', value: 'From / Subject headers detected' })
  }
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    rows.push({ label: 'JSON-like', value: 'Starts with { or [' })
  }

  const hex = hexPreview(head.slice(0, 16))
  rows.push({ label: 'First 16 bytes (hex)', value: hex })

  return rows
}

function hexPreview(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(' ')
}

function buildPreview(text: string): string {
  const normalized = text.replace(/\r\n/g, '\n')
  if (normalized.length <= METADATA_LIMITS.textPreviewChars) return normalized
  return `${normalized.slice(0, METADATA_LIMITS.textPreviewChars)}\n\n… [truncated]`
}

function formatNum(n: number): string {
  return n.toLocaleString()
}

export async function analyzeBinaryHead(file: File, head: Uint8Array): Promise<TextAnalysis> {
  const rows: MetaRow[] = [
    { label: 'File size', value: `${formatNum(file.size)} bytes` },
    { label: 'Browser MIME', value: file.type || '(empty)' },
    { label: 'First 64 bytes (hex)', value: hexPreview(head.slice(0, 64)) },
  ]
  const printable = previewPrintable(head.slice(0, 256))
  return {
    sections: [{ title: 'Binary file', rows }],
    raw: { head: Array.from(head.slice(0, 64)) },
    preview: printable,
  }
}

function previewPrintable(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : b === 9 || b === 10 || b === 13 ? String.fromCharCode(b) : '·')).join('')
}