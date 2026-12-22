import type { Tool } from '../../core/types'
import { mountTuner } from './view'

export const tunerTool: Tool = {
  id: 'tuner',
  name: 'Guitar & ukulele tuner',
  description: 'Tune by ear with your microphone - guitar and ukulele presets.',
  path: '/tuner',
  mount: mountTuner,
}