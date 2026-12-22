import './styles/main.css'
import { renderHome } from './app/home'
import { mountShell } from './app/layout'
import { initTheme, mountThemeToggle } from './app/theme'
import { createRouter } from './core/router'
import { tools } from './tools/registry'

initTheme()
mountThemeToggle()

const { content, setActiveNav, bindNavigate } = mountShell(tools)

const router = createRouter(tools, {
  content,
  renderHome: () => renderHome(tools),
  onRouteChange: (path) => setActiveNav(path === '/' ? '' : path),
})

bindNavigate(router.navigate)
router.render()