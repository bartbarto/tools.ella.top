export type MetaRow = { label: string; value: string }

export type MetaSection = {
  title: string
  rows: MetaRow[]
  subsections?: MetaSection[]
}

export type FileCategory = 'image' | 'media' | 'text' | 'binary'

export type AnalysisResult = {
  category: FileCategory
  fileName: string
  fileSize: number
  mime: string
  detectedLabel: string
  sections: MetaSection[]
  raw: unknown
  preview:
    | { kind: 'image'; objectUrl: string; rotation?: number }
    | { kind: 'media'; objectUrl: string; mediaTag: 'video' | 'audio' }
    | { kind: 'text'; sample: string }
    | { kind: 'none' }
}