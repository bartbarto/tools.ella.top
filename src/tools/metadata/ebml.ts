/** Minimal EBML reader for Matroska / WebM metadata (browser-safe, no Node Buffer). */

export type EbmlVint = { length: number; value: number }

export function readEbmlVint(buf: Uint8Array, pos: number): EbmlVint | null {
  if (pos >= buf.length) return null
  const first = buf[pos]!
  let length = 1
  let mask = 0x80
  while (length <= 8 && (first & mask) === 0) {
    mask >>= 1
    length++
  }
  if (length > 8 || pos + length > buf.length) return null
  let value = first & (mask - 1)
  for (let i = 1; i < length; i++) {
    value = (value << 8) | buf[pos + i]!
  }
  return { length, value }
}

export function ebmlSizeIsUnknown(sizeVint: EbmlVint): boolean {
  const max = (1 << (7 * sizeVint.length)) - 1
  return sizeVint.value === max
}

export function readEbmlUInt(buf: Uint8Array, pos: number, size: number): number {
  let value = 0
  for (let i = 0; i < size; i++) {
    value = (value << 8) | buf[pos + i]!
  }
  return value
}

export function readEbmlFloat(buf: Uint8Array, pos: number, size: number): number {
  const view = new DataView(buf.buffer, buf.byteOffset + pos, size)
  if (size === 4) return view.getFloat32(0, false)
  if (size === 8) return view.getFloat64(0, false)
  return NaN
}

export function readEbmlString(buf: Uint8Array, pos: number, size: number): string {
  return new TextDecoder('utf-8', { fatal: false }).decode(buf.subarray(pos, pos + size))
}

export type EbmlElementKind = 'master' | 'uint' | 'string' | 'float' | 'binary' | 'skip'

const MATROSKA_ELEMENTS: Record<number, { name: string; kind: EbmlElementKind }> = {
  0x1a45dfa3: { name: 'EBML', kind: 'master' },
  0x4282: { name: 'DocType', kind: 'string' },
  0x4286: { name: 'DocTypeVersion', kind: 'uint' },
  0x42f7: { name: 'DocTypeReadVersion', kind: 'uint' },
  0x18538067: { name: 'Segment', kind: 'master' },
  0x1549a966: { name: 'Info', kind: 'master' },
  0x2ad7b1: { name: 'TimecodeScale', kind: 'uint' },
  0x4489: { name: 'Duration', kind: 'float' },
  0x4d80: { name: 'MuxingApp', kind: 'string' },
  0x5741: { name: 'WritingApp', kind: 'string' },
  0x1654ae6b: { name: 'Tracks', kind: 'master' },
  0xae: { name: 'TrackEntry', kind: 'master' },
  0xd7: { name: 'TrackNumber', kind: 'uint' },
  0x83: { name: 'TrackType', kind: 'uint' },
  0x86: { name: 'CodecID', kind: 'string' },
  0x536e: { name: 'Name', kind: 'string' },
  0x22b59c: { name: 'Language', kind: 'string' },
  0xe0: { name: 'Video', kind: 'master' },
  0xb0: { name: 'PixelWidth', kind: 'uint' },
  0xba: { name: 'PixelHeight', kind: 'uint' },
  0xe1: { name: 'Audio', kind: 'master' },
  0xb5: { name: 'SamplingFrequency', kind: 'float' },
  0x9f: { name: 'Channels', kind: 'float' },
  0x6264: { name: 'BitDepth', kind: 'uint' },
}

export type EbmlLeaf = {
  name: string
  kind: Exclude<EbmlElementKind, 'master'>
  value: string | number
  path: string[]
}

export type EbmlVisitor = {
  onLeaf: (leaf: EbmlLeaf) => void
  onMasterStart?: (name: string, path: string[]) => void
  onMasterEnd?: (name: string, path: string[]) => void
}

export function walkEbml(buf: Uint8Array, start: number, end: number, path: string[], visitor: EbmlVisitor): void {
  let pos = start
  while (pos < end) {
    const idVint = readEbmlVint(buf, pos)
    if (!idVint) break
    pos += idVint.length

    const sizeVint = readEbmlVint(buf, pos)
    if (!sizeVint) break
    pos += sizeVint.length

    const unknownSize = ebmlSizeIsUnknown(sizeVint)
    const contentSize = sizeVint.value
    const contentEnd = unknownSize ? end : Math.min(pos + contentSize, end, buf.length)
    if (!unknownSize && pos + contentSize > buf.length) break

    const schema = MATROSKA_ELEMENTS[idVint.value] ?? { name: `0x${idVint.value.toString(16)}`, kind: 'skip' as const }
    const nextPath = schema.kind === 'master' ? [...path, schema.name] : path

    if (schema.kind === 'master') {
      visitor.onMasterStart?.(schema.name, nextPath)
      walkEbml(buf, pos, contentEnd, nextPath, visitor)
      visitor.onMasterEnd?.(schema.name, nextPath)
      pos = contentEnd
      continue
    }

    if (schema.kind === 'uint') {
      visitor.onLeaf({
        name: schema.name,
        kind: 'uint',
        value: readEbmlUInt(buf, pos, contentSize),
        path: nextPath,
      })
    } else if (schema.kind === 'string') {
      visitor.onLeaf({
        name: schema.name,
        kind: 'string',
        value: readEbmlString(buf, pos, contentSize),
        path: nextPath,
      })
    } else if (schema.kind === 'float') {
      visitor.onLeaf({
        name: schema.name,
        kind: 'float',
        value: readEbmlFloat(buf, pos, contentSize),
        path: nextPath,
      })
    }

    pos = contentEnd
  }
}