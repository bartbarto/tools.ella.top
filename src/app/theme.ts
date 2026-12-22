export type ThemePreference = 'light' | 'dark' | 'system'

export const THEME_STORAGE_KEY = 'tools.ella.theme'

const media = () => window.matchMedia('(prefers-color-scheme: dark)')

export function getStoredTheme(): ThemePreference {
  const value = localStorage.getItem(THEME_STORAGE_KEY)
  if (value === 'light' || value === 'dark' || value === 'system') return value
  return 'system'
}

export function applyTheme(preference: ThemePreference): void {
  const resolved = preference === 'system' ? 'auto' : preference
  document.documentElement.setAttribute('data-bs-theme', resolved)
}

export function setTheme(preference: ThemePreference): void {
  localStorage.setItem(THEME_STORAGE_KEY, preference)
  applyTheme(preference)
}

export function initTheme(): void {
  applyTheme(getStoredTheme())
  media().addEventListener('change', () => {
    if (getStoredTheme() === 'system') applyTheme('system')
  })
}

export function mountThemeToggle(): void {
  const preference = getStoredTheme()
  const wrap = document.createElement('div')
  wrap.className = 'theme-toggle'
  wrap.setAttribute('aria-label', 'Color theme')
  wrap.innerHTML = `
    <div class="btn-group btn-group-sm shadow-sm" role="group" aria-label="Color theme">
      <input type="radio" class="btn-check" name="theme-pref" id="theme-light" value="light" autocomplete="off" ${preference === 'light' ? 'checked' : ''}>
      <label class="btn btn-outline-secondary" for="theme-light">Light</label>
      <input type="radio" class="btn-check" name="theme-pref" id="theme-dark" value="dark" autocomplete="off" ${preference === 'dark' ? 'checked' : ''}>
      <label class="btn btn-outline-secondary" for="theme-dark">Dark</label>
      <input type="radio" class="btn-check" name="theme-pref" id="theme-system" value="system" autocomplete="off" ${preference === 'system' ? 'checked' : ''}>
      <label class="btn btn-outline-secondary" for="theme-system">System</label>
    </div>
  `

  wrap.addEventListener('change', (e) => {
    const input = e.target
    if (!(input instanceof HTMLInputElement) || input.name !== 'theme-pref') return
    const next = input.value
    if (next === 'light' || next === 'dark' || next === 'system') setTheme(next)
  })

  document.body.append(wrap)
}