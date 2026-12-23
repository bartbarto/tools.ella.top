import type { Tool } from '../../core/types'
import { mountMetadata } from './view'

export const metadataTool: Tool = {
  id: 'metadata',
  name: 'Metadata',
  description: 'Inspect EXIF, video streams & codecs, and text file headers — with preview when possible.',
  path: '/metadata',
  mount: mountMetadata,
}