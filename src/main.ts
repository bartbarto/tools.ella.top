import './styles/main.css'
import { renderHome } from './app/home'
import { mountShell } from './app/layout'
import { createRouter } from './core/router'
import { tools } from './tools/registry'

const { content, setActiveNav } = mountShell(tools)

const router = createRouter(tools, {
  content,
  renderHome: () => renderHome(tools),
  onRouteChange: (path) => setActiveNav(path === '/' ? '' : path),
})

router.render()