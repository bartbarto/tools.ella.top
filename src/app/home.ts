import type { Tool } from '../core/types'

export function renderHome(tools: Tool[]): HTMLElement {
  const section = document.createElement('section')
  section.innerHTML = `
    <h1 class="h3 mb-4">Ella's Utilities</h1>
    <div class="list-group" data-field="list"></div>
  `

  const list = section.querySelector<HTMLElement>('[data-field="list"]')!
  for (const tool of tools) {
    const a = document.createElement('a')
    a.href = tool.path
    a.className = 'list-group-item list-group-item-action'
    a.dataset.nav = '1'
    a.innerHTML = `
      <div class="d-flex w-100 justify-content-between align-items-center">
        <span class="fw-medium">${tool.name}</span>
        <span class="text-muted small">Open →</span>
      </div>
      <p class="mb-0 small text-muted">${tool.description}</p>
    `
    list.append(a)
  }

  return section
}