import type { Tool } from '../core/types'
import { converterTool } from './converter'
import { pdfCombineTool } from './pdf-combine'
import { tunerTool } from './tuner'
import { timerTool } from './timer'
import { visualizerTool } from './visualizer'
import { metadataTool } from './metadata'

export const tools: Tool[] = [
  tunerTool,
  converterTool,
  visualizerTool,
  pdfCombineTool,
  timerTool,
  metadataTool,
]