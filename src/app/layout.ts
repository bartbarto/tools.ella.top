import type { Tool } from '../core/types'

function filterTools(tools: Tool[], query: string): Tool[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return tools
  return tools.filter(
    (t) =>
      t.name.toLowerCase().includes(needle) ||
      t.description.toLowerCase().includes(needle) ||
      t.id.toLowerCase().includes(needle),
  )
}

export function mountShell(tools: Tool[]): {
  content: HTMLElement
  setActiveNav: (path: string) => void
  bindNavigate: (navigate: (path: string) => void) => void
} {
  const app = document.querySelector<HTMLElement>('#app')!
  app.innerHTML = `
    <nav class="navbar bg-body-tertiary border-bottom mb-4">
      <div class="container gap-3 flex-nowrap">
        <a class="navbar-brand fw-semibold flex-shrink-0" href="/" data-nav>Tools.Ella.Top</a>
        <div class="nav-tool-search ms-auto position-relative flex-grow-1" style="max-width: 22rem;">
          <label class="visually-hidden" for="nav-tool-search">Search tools</label>
          <input
            type="search"
            class="form-control"
            id="nav-tool-search"
            placeholder="Search tools…"
            autocomplete="off"
            spellcheck="false"
            role="combobox"
            aria-expanded="false"
            aria-controls="nav-tool-search-results"
            aria-autocomplete="list"
          />
          <ul
            class="nav-tool-search-results list-unstyled mb-0"
            id="nav-tool-search-results"
            role="listbox"
            hidden
          ></ul>
        </div>
      </div>
    </nav>
    <main class="container pb-5" id="page-content"></main>
  `

  const content = app.querySelector<HTMLElement>('#page-content')!
  const searchWrap = app.querySelector<HTMLElement>('.nav-tool-search')!
  const input = app.querySelector<HTMLInputElement>('#nav-tool-search')!
  const resultsEl = app.querySelector<HTMLUListElement>('#nav-tool-search-results')!

  let navigate: ((path: string) => void) | null = null
  let open = false
  let activeIndex = -1
  let visibleTools: Tool[] = []

  function bindNavigate(fn: (path: string) => void): void {
    navigate = fn
  }

  function closeResults(): void {
    open = false
    activeIndex = -1
    visibleTools = []
    resultsEl.hidden = true
    resultsEl.replaceChildren()
    input.setAttribute('aria-expanded', 'false')
  }

  function renderResults(matches: Tool[]): void {
    visibleTools = matches
    activeIndex = matches.length > 0 ? 0 : -1
    resultsEl.replaceChildren()

    if (matches.length === 0) {
      const empty = document.createElement('li')
      empty.className = 'nav-tool-search-empty px-3 py-2 small text-muted'
      empty.textContent = input.value.trim() ? 'No matching tools' : 'No tools'
      empty.setAttribute('role', 'presentation')
      resultsEl.append(empty)
    } else {
      for (let i = 0; i < matches.length; i++) {
        const tool = matches[i]!
        const li = document.createElement('li')
        li.setAttribute('role', 'option')
        li.id = `nav-tool-option-${i}`
        li.dataset.index = String(i)
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = 'nav-tool-search-option dropdown-item-text w-100 text-start border-0 bg-transparent'
        btn.innerHTML = `
          <span class="fw-medium d-block">${tool.name}</span>
          <span class="small text-muted">${tool.description}</span>
        `
        btn.addEventListener('click', () => selectTool(tool))
        li.append(btn)
        resultsEl.append(li)
      }
    }

    resultsEl.hidden = false
    input.setAttribute('aria-expanded', 'true')
    syncActiveOption()
  }

  function syncActiveOption(): void {
    const options = resultsEl.querySelectorAll<HTMLElement>('[role="option"]')
    options.forEach((el, i) => {
      const selected = i === activeIndex
      el.classList.toggle('active', selected)
      el.setAttribute('aria-selected', selected ? 'true' : 'false')
      if (selected) {
        input.setAttribute('aria-activedescendant', el.id)
      }
    })
    if (activeIndex < 0) {
      input.removeAttribute('aria-activedescendant')
    }
  }

  function openResults(): void {
    open = true
    renderResults(filterTools(tools, input.value))
  }

  function selectTool(tool: Tool): void {
    closeResults()
    input.value = ''
    input.blur()
    if (navigate) {
      navigate(tool.path)
    } else {
      const a = document.createElement('a')
      a.href = tool.path
      a.dataset.nav = '1'
      a.click()
    }
  }

  input.addEventListener('focus', () => {
    openResults()
  })

  input.addEventListener('input', () => {
    if (!open) open = true
    renderResults(filterTools(tools, input.value))
  })

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeResults()
      input.blur()
      return
    }
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      openResults()
      e.preventDefault()
      return
    }
    if (!open) return

    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (visibleTools.length === 0) return
      activeIndex = Math.min(activeIndex + 1, visibleTools.length - 1)
      syncActiveOption()
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (visibleTools.length === 0) return
      activeIndex = Math.max(activeIndex - 1, 0)
      syncActiveOption()
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const tool = visibleTools[activeIndex]
      if (tool) selectTool(tool)
    }
  })

  document.addEventListener('click', (e) => {
    if (!searchWrap.contains(e.target as Node)) {
      closeResults()
    }
  })

  function setActiveNav(_path: string): void {
    closeResults()
    input.value = ''
  }

  return { content, setActiveNav, bindNavigate }
}