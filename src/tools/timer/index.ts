import type { Tool } from '../../core/types'
import { mountTimer } from './view'

export const timerTool: Tool = {
  id: 'timer',
  name: 'Timer',
  description: 'Countdown timers in the browser - optional labels and multiple at once.',
  path: '/timer',
  mount: mountTimer,
}