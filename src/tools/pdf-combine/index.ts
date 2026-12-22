import type { Tool } from '../../core/types'
import { mountPdfCombine } from './view'

export const pdfCombineTool: Tool = {
  id: 'pdf-combine',
  name: 'PDF combine',
  description: 'Merge PDFs and reorder pages with drag and drop, like Preview on macOS.',
  path: '/pdf',
  mount: mountPdfCombine,
}