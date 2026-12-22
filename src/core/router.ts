import type { Tool } from './types'

type RouterOptions = {
  content: HTMLElement
  renderHome: () => HTMLElement
  onRouteChange?: (path: string) => void
}

export function createRouter(tools: Tool[], options: RouterOptions) {
  const toolByPath = new Map(tools.map((t) => [t.path, t]))
  let cleanup: (() => void) | void

  function navigate(path: string, replace = false) {
    if (replace) {
      history.replaceState(null, '', path)
    } else if (location.pathname !== path) {
      history.pushState(null, '', path)
    }
    render()
  }

  function render() {
    cleanup?.()
    cleanup = undefined
    options.content.replaceChildren()

    const path = location.pathname.replace(/\/$/, '') || '/'
    const tool = toolByPath.get(path)

    if (tool) {
      const root = document.createElement('div')
      options.content.append(root)
      cleanup = tool.mount(root) ?? undefined
      document.title = `${tool.name} · tools.ella.top`
      options.onRouteChange?.(path)
      return
    }

    document.title = 'tools.ella.top'
    options.content.append(options.renderHome())
    options.onRouteChange?.(path)
  }

  document.addEventListener('click', (e) => {
    const anchor = (e.target as Element).closest('a[data-nav]')
    if (!(anchor instanceof HTMLAnchorElement)) return
    const href = anchor.getAttribute('href')
    if (!href?.startsWith('/') || anchor.target === '_blank') return
    e.preventDefault()
    navigate(href)
  })

  window.addEventListener('popstate', () => render())

  return { navigate, render, tools }
}