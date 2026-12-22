import type { Tool } from '../core/types'
import { converterTool } from './converter'
import { tunerTool } from './tuner'
import { visualizerTool } from './visualizer'

export const tools: Tool[] = [tunerTool, converterTool, visualizerTool]