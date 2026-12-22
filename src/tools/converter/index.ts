import type { Tool } from '../../core/types'
import { mountConverter } from './view'

export const converterTool: Tool = {
  id: 'converter',
  name: 'Media converter',
  description: 'Convert video or audio locally with FFmpeg in WebAssembly.',
  path: '/converter',
  mount: mountConverter,
}