import type { Tool } from '../core/types'
import { converterTool } from './converter'
import { pdfCombineTool } from './pdf-combine'
import { tunerTool } from './tuner'
import { visualizerTool } from './visualizer'

export const tools: Tool[] = [tunerTool, converterTool, visualizerTool, pdfCombineTool]