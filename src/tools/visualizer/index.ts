import type { Tool } from '../../core/types'
import { mountVisualizer } from './view'

export const visualizerTool: Tool = {
  id: 'visualizer',
  name: 'Audio visualizer',
  description: 'Windows Media Player–style spectrum and shader presets — file or microphone.',
  path: '/visualizer',
  mount: mountVisualizer,
}