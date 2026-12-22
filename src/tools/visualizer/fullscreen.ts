type FsDocument = Document & {
  webkitFullscreenElement?: Element | null
  mozFullScreenElement?: Element | null
  msFullscreenElement?: Element | null
  webkitExitFullscreen?: () => Promise<void> | void
  mozCancelFullScreen?: () => Promise<void> | void
  msExitFullscreen?: () => Promise<void> | void
}

type FsElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void
  mozRequestFullScreen?: () => Promise<void> | void
  msRequestFullscreen?: () => Promise<void> | void
}

function asPromise(result: void | Promise<void>): Promise<void> {
  return result instanceof Promise ? result : Promise.resolve()
}

export function getFullscreenElement(): Element | null {
  const doc = document as FsDocument
  return (
    doc.fullscreenElement ??
    doc.webkitFullscreenElement ??
    doc.mozFullScreenElement ??
    doc.msFullscreenElement ??
    null
  )
}

export function isElementFullscreen(el: Element): boolean {
  return getFullscreenElement() === el
}

export function requestElementFullscreen(el: HTMLElement): Promise<void> {
  const node = el as FsElement
  const request =
    node.requestFullscreen ??
    node.webkitRequestFullscreen ??
    node.mozRequestFullScreen ??
    node.msRequestFullscreen
  if (!request) {
    return Promise.reject(new Error('Fullscreen API is not supported here.'))
  }
  return asPromise(request.call(node))
}

export function exitDocumentFullscreen(): Promise<void> {
  const doc = document as FsDocument
  const exit =
    doc.exitFullscreen ??
    doc.webkitExitFullscreen ??
    doc.mozCancelFullScreen ??
    doc.msExitFullscreen
  if (!exit) {
    return Promise.reject(new Error('Fullscreen API is not supported here.'))
  }
  return asPromise(exit.call(doc))
}

export const fullscreenChangeEvents = [
  'fullscreenchange',
  'webkitfullscreenchange',
  'mozfullscreenchange',
  'MSFullscreenChange',
] as const

export function onFullscreenChange(handler: () => void): () => void {
  for (const event of fullscreenChangeEvents) {
    document.addEventListener(event, handler)
  }
  return () => {
    for (const event of fullscreenChangeEvents) {
      document.removeEventListener(event, handler)
    }
  }
}