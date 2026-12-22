export type Tool = {
  id: string
  name: string
  description: string
  path: string
  mount: (root: HTMLElement) => void | (() => void)
}