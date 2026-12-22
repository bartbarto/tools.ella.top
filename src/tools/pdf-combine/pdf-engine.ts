import { PDFDocument } from 'pdf-lib'
import * as pdfjs from 'pdfjs-dist'
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjs.GlobalWorkerOptions.workerSrc = pdfjsWorker

export type SourcePdf = {
  id: string
  name: string
  bytes: Uint8Array
}

export type PageSlot = {
  id: string
  sourceId: string
  pageIndex: number
  thumbDataUrl?: string
}

const pdfJsBySource = new Map<string, pdfjs.PDFDocumentProxy>()
const pdfLibBySource = new Map<string, PDFDocument>()

export function clearPdfCaches(sourceIds: Iterable<string>) {
  for (const id of sourceIds) {
    const doc = pdfJsBySource.get(id)
    if (doc) void doc.cleanup()
    pdfJsBySource.delete(id)
    pdfLibBySource.delete(id)
  }
}

async function getPdfJsDoc(source: SourcePdf): Promise<pdfjs.PDFDocumentProxy> {
  let doc = pdfJsBySource.get(source.id)
  if (!doc) {
    const task = pdfjs.getDocument({ data: source.bytes.slice() })
    doc = await task.promise
    pdfJsBySource.set(source.id, doc)
  }
  return doc
}

async function getPdfLibDoc(source: SourcePdf): Promise<PDFDocument> {
  let doc = pdfLibBySource.get(source.id)
  if (!doc) {
    doc = await PDFDocument.load(source.bytes)
    pdfLibBySource.set(source.id, doc)
  }
  return doc
}

export async function countPages(source: SourcePdf): Promise<number> {
  const doc = await getPdfJsDoc(source)
  return doc.numPages
}

export async function renderPageToDataUrl(
  source: SourcePdf,
  pageIndex: number,
  scale: number,
): Promise<string> {
  const doc = await getPdfJsDoc(source)
  const page = await doc.getPage(pageIndex + 1)
  const viewport = page.getViewport({ scale })
  const canvas = document.createElement('canvas')
  canvas.width = viewport.width
  canvas.height = viewport.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas not supported')
  await page.render({ canvas, canvasContext: ctx, viewport }).promise
  return canvas.toDataURL('image/jpeg', 0.82)
}

export async function mergeSlots(
  slots: PageSlot[],
  sources: Map<string, SourcePdf>,
): Promise<Uint8Array> {
  const out = await PDFDocument.create()
  for (const slot of slots) {
    const source = sources.get(slot.sourceId)
    if (!source) continue
    const src = await getPdfLibDoc(source)
    const [page] = await out.copyPages(src, [slot.pageIndex])
    out.addPage(page)
  }
  return out.save()
}