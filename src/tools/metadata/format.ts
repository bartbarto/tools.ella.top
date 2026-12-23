import type { MetaRow, MetaSection } from './types'

export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

export function rowsFromObject(
  obj: Record<string, unknown>,
  options: { skipKeys?: Set<string>; maxDepth?: number } = {},
): MetaRow[] {
  const skip = options.skipKeys ?? new Set()
  const rows: MetaRow[] = []
  for (const [key, value] of Object.entries(obj)) {
    if (skip.has(key) || value === undefined) continue
    rows.push({ label: key, value: formatValue(value, options.maxDepth ?? 2) })
  }
  return rows.sort((a, b) => a.label.localeCompare(b.label))
}

function formatValue(value: unknown, depth: number): string {
  if (value === null) return 'null'
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'bigint') return value.toString()
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (typeof value === 'string') return value
  if (value instanceof ArrayBuffer) return `ArrayBuffer (${value.byteLength} bytes)`
  if (ArrayBuffer.isView(value)) return `${value.constructor.name} (${value.byteLength} bytes)`
  if (Array.isArray(value)) {
    if (depth <= 0) return `[${value.length} items]`
    return value.map((item) => formatValue(item, depth - 1)).join(', ')
  }
  if (typeof value === 'object') {
    if (depth <= 0) return '{…}'
    return JSON.stringify(value, jsonReplacer, 0)
  }
  return String(value)
}

export function jsonReplacer(_key: string, value: unknown): unknown {
  if (typeof value === 'bigint') return value.toString()
  if (value instanceof Date) return value.toISOString()
  if (value instanceof ArrayBuffer) return `[ArrayBuffer ${value.byteLength}]`
  if (ArrayBuffer.isView(value)) return `[${value.constructor.name} ${value.byteLength}]`
  return value
}

export function renderSectionsHtml(sections: MetaSection[]): string {
  return sections.map(renderSectionHtml).join('')
}

function renderSectionHtml(section: MetaSection): string {
  const rows =
    section.rows.length > 0
      ? `<dl class="metadata-dl mb-0">${section.rows
          .map(
            (row) =>
              `<dt>${escapeHtml(row.label)}</dt><dd>${escapeHtml(row.value)}</dd>`,
          )
          .join('')}</dl>`
      : ''
  const subs = section.subsections?.length
    ? `<div class="metadata-subsections">${section.subsections.map((sub) => `<div class="metadata-subsection"><h6 class="metadata-subtitle">${escapeHtml(sub.title)}</h6>${renderSectionHtml(sub)}</div>`).join('')}</div>`
    : ''
  return `
    <section class="metadata-section card mb-3">
      <div class="card-header py-2">
        <h5 class="h6 mb-0">${escapeHtml(section.title)}</h5>
      </div>
      <div class="card-body">${rows}${subs}</div>
    </section>`
}

export function formatDurationSeconds(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '—'
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${s.toFixed(3).replace(/\.?0+$/, '')}`
  return `${m}:${s.toFixed(3).padStart(2, '0').replace(/\.?0+$/, '')}`
}