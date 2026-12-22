import type { Tool } from '../core/types'

export function mountShell(tools: Tool[]): {
  content: HTMLElement
  setActiveNav: (path: string) => void
} {
  const app = document.querySelector<HTMLElement>('#app')!
  app.innerHTML = `
    <nav class="navbar navbar-expand-lg bg-body-tertiary border-bottom mb-4">
      <div class="container">
        <a class="navbar-brand fw-semibold" href="/" data-nav>Tools.Ella.Top</a>
        <div class="navbar-nav ms-auto flex-row gap-2">
          ${tools
            .map(
              (t) =>
                `<a class="nav-link px-2" href="${t.path}" data-nav data-tool-nav="${t.path}">${t.name}</a>`,
            )
            .join('')}
        </div>
      </div>
    </nav>
    <main class="container pb-5" id="page-content"></main>
  `

  const content = app.querySelector<HTMLElement>('#page-content')!

  function setActiveNav(path: string) {
    app.querySelectorAll<HTMLAnchorElement>('[data-tool-nav]').forEach((link) => {
      link.classList.toggle('active', link.dataset.toolNav === path)
    })
  }

  return { content, setActiveNav }
}