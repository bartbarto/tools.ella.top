import {
  clearPdfCaches,
  countPages,
  mergeSlots,
  renderPageToDataUrl,
  type PageSlot,
  type SourcePdf,
} from './pdf-engine'

function newId(): string {
  return crypto.randomUUID()
}

export function mountPdfCombine(root: HTMLElement): () => void {
  const sources = new Map<string, SourcePdf>()
  let pages: PageSlot[] = []
  let selectedId: string | null = null
  let dragPageId: string | null = null
  let dropBeforeId: string | null = null
  let busy = false
  let previewToken = 0

  root.innerHTML = `
    <div class="pdf-combine">
      <p class="text-muted mb-4">
        Add one or more PDFs, then drag pages in the sidebar to reorder or combine - like Preview on macOS.
        Everything stays in your browser.
      </p>
      <div class="d-flex flex-wrap gap-2 mb-3">
        <label class="btn btn-primary mb-0" for="pdf-combine-file-input">Add PDFs…</label>
        <input type="file" id="pdf-combine-file-input" class="d-none" accept="application/pdf,.pdf" multiple />
        <button type="button" class="btn btn-success" data-action="download" disabled>Download combined PDF</button>
        <button type="button" class="btn btn-outline-secondary" data-action="clear" disabled>Clear all</button>
      </div>
      <div class="pdf-combine-workspace row g-3" data-field="workspace" hidden>
        <div class="col-12 col-lg-4 col-xl-3">
          <div class="pdf-combine-sidebar card h-100">
            <div class="card-header py-2 small fw-semibold d-flex justify-content-between align-items-center">
              <span>Pages <span data-field="page-count"></span></span>
            </div>
            <div
              class="card-body p-2 pdf-combine-sidebar-list"
              data-field="sidebar"
              data-drop-zone="sidebar"
            ></div>
          </div>
        </div>
        <div class="col-12 col-lg-8 col-xl-9">
          <div class="card pdf-combine-preview-card h-100">
            <div class="card-body d-flex align-items-center justify-content-center p-3" data-field="preview-wrap">
              <p class="text-muted mb-0" data-field="preview-placeholder">Select a page</p>
              <img class="pdf-combine-preview img-fluid d-none" alt="" data-field="preview-img" />
            </div>
          </div>
        </div>
      </div>
      <div
        class="pdf-combine-empty border border-2 border-dashed rounded-3 p-5 text-center text-muted"
        data-field="empty"
        data-drop-zone="empty"
      >
        <p class="mb-2 fw-semibold">Drop PDF files here</p>
        <p class="small mb-0">or use <strong>Add PDFs</strong> above</p>
      </div>
      <div class="small text-danger mt-2" data-field="error" hidden></div>
    </div>
  `

  const fileInput = root.querySelector<HTMLInputElement>('#pdf-combine-file-input')!
  const workspace = root.querySelector<HTMLElement>('[data-field="workspace"]')!
  const empty = root.querySelector<HTMLElement>('[data-field="empty"]')!
  const sidebar = root.querySelector<HTMLElement>('[data-field="sidebar"]')!
  const pageCountEl = root.querySelector<HTMLElement>('[data-field="page-count"]')!
  const previewImg = root.querySelector<HTMLImageElement>('[data-field="preview-img"]')!
  const previewPlaceholder = root.querySelector<HTMLElement>('[data-field="preview-placeholder"]')!
  const downloadBtn = root.querySelector<HTMLButtonElement>('[data-action="download"]')!
  const clearBtn = root.querySelector<HTMLButtonElement>('[data-action="clear"]')!
  const errorEl = root.querySelector<HTMLElement>('[data-field="error"]')!

  function setError(message: string) {
    if (!message) {
      errorEl.hidden = true
      errorEl.textContent = ''
      return
    }
    errorEl.hidden = false
    errorEl.textContent = message
  }

  function updateChrome() {
    const hasPages = pages.length > 0
    workspace.hidden = !hasPages
    empty.hidden = hasPages
    downloadBtn.disabled = busy || !hasPages
    clearBtn.disabled = busy || !hasPages
    pageCountEl.textContent = hasPages ? `(${pages.length})` : ''
  }

  async function refreshPreview() {
    const slot = pages.find((p) => p.id === selectedId)
    if (!slot) {
      previewImg.classList.add('d-none')
      previewPlaceholder.classList.remove('d-none')
      previewImg.removeAttribute('src')
      return
    }
    const source = sources.get(slot.sourceId)
    if (!source) return
    const token = ++previewToken
    previewPlaceholder.classList.add('d-none')
    previewImg.classList.remove('d-none')
    try {
      const url = await renderPageToDataUrl(source, slot.pageIndex, 1.25)
      if (token !== previewToken) return
      previewImg.src = url
    } catch {
      if (token !== previewToken) return
      previewImg.classList.add('d-none')
      previewPlaceholder.classList.remove('d-none')
      previewPlaceholder.textContent = 'Could not render preview'
    }
  }

  function selectPage(id: string) {
    selectedId = id
    sidebar.querySelectorAll('[data-page-id]').forEach((el) => {
      el.classList.toggle('pdf-combine-page--selected', el.getAttribute('data-page-id') === id)
    })
    void refreshPreview()
  }

  function removePage(id: string) {
    pages = pages.filter((p) => p.id !== id)
    if (selectedId === id) {
      selectedId = pages[0]?.id ?? null
    }
    renderSidebar()
    updateChrome()
    void refreshPreview()
  }

  function movePage(draggedId: string, beforeId: string | null) {
    const fromIdx = pages.findIndex((p) => p.id === draggedId)
    if (fromIdx === -1) return
    const [item] = pages.splice(fromIdx, 1)
    if (beforeId === null) {
      pages.push(item)
    } else {
      let toIdx = pages.findIndex((p) => p.id === beforeId)
      if (toIdx === -1) pages.push(item)
      else pages.splice(toIdx, 0, item)
    }
  }

  function renderSidebar() {
    sidebar.innerHTML = ''
    pages.forEach((slot, index) => {
      const source = sources.get(slot.sourceId)
      const li = document.createElement('div')
      li.className = 'pdf-combine-page'
      li.draggable = true
      li.dataset.pageId = slot.id
      if (slot.id === selectedId) li.classList.add('pdf-combine-page--selected')
      if (dropBeforeId === slot.id) li.classList.add('pdf-combine-page--drop-before')

      li.innerHTML = `
        <div class="pdf-combine-page-thumb">
          ${
            slot.thumbDataUrl
              ? `<img src="${slot.thumbDataUrl}" alt="" />`
              : '<span class="pdf-combine-page-thumb-loading small text-muted">…</span>'
          }
        </div>
        <div class="pdf-combine-page-meta">
          <span class="pdf-combine-page-num">${index + 1}</span>
          <span class="pdf-combine-page-file text-truncate" title="${source?.name ?? ''}">${source?.name ?? ''}</span>
        </div>
        <button type="button" class="pdf-combine-page-remove btn-close btn-close-sm" aria-label="Remove page"></button>
      `

      li.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('.pdf-combine-page-remove')) return
        selectPage(slot.id)
      })

      li.querySelector('.pdf-combine-page-remove')!.addEventListener('click', (e) => {
        e.stopPropagation()
        removePage(slot.id)
      })

      li.addEventListener('dragstart', (e) => {
        if (busy) {
          e.preventDefault()
          return
        }
        dragPageId = slot.id
        dropBeforeId = null
        li.classList.add('pdf-combine-page--dragging')
        e.dataTransfer!.effectAllowed = 'move'
        e.dataTransfer!.setData('text/plain', slot.id)
        if (e.dataTransfer?.setDragImage) {
          const thumb = li.querySelector<HTMLElement>('.pdf-combine-page-thumb')
          if (thumb) e.dataTransfer.setDragImage(thumb, thumb.clientWidth / 2, thumb.clientHeight / 2)
        }
      })

      li.addEventListener('dragend', () => {
        dragPageId = null
        dropBeforeId = null
        li.classList.remove('pdf-combine-page--dragging')
        sidebar.querySelectorAll('.pdf-combine-page--drop-before').forEach((el) => {
          el.classList.remove('pdf-combine-page--drop-before')
        })
      })

      li.addEventListener('dragover', (e) => {
        if (!dragPageId || dragPageId === slot.id) return
        e.preventDefault()
        e.dataTransfer!.dropEffect = 'move'
        const rect = li.getBoundingClientRect()
        const before = e.clientY < rect.top + rect.height / 2
        const nextBeforeId = before ? slot.id : (pages[index + 1]?.id ?? null)
        if (dropBeforeId !== nextBeforeId) {
          dropBeforeId = nextBeforeId
          sidebar.querySelectorAll('.pdf-combine-page--drop-before').forEach((el) => {
            el.classList.remove('pdf-combine-page--drop-before')
          })
          const markId = nextBeforeId
          if (markId) {
            sidebar.querySelector(`[data-page-id="${markId}"]`)?.classList.add('pdf-combine-page--drop-before')
          } else {
            li.classList.add('pdf-combine-page--drop-before')
          }
        }
      })

      li.addEventListener('drop', (e) => {
        e.preventDefault()
        e.stopPropagation()
        const id = dragPageId ?? e.dataTransfer?.getData('text/plain')
        if (!id || id === slot.id) return
        const rect = li.getBoundingClientRect()
        const before = e.clientY < rect.top + rect.height / 2
        movePage(id, before ? slot.id : (pages[index + 1]?.id ?? null))
        dragPageId = null
        dropBeforeId = null
        renderSidebar()
        void refreshPreview()
      })

      sidebar.append(li)
    })

    if (dropBeforeId === null && dragPageId && pages.length > 0) {
      const last = sidebar.lastElementChild
      last?.classList.add('pdf-combine-page--drop-before')
    }
  }

  async function loadThumb(slot: PageSlot) {
    const source = sources.get(slot.sourceId)
    if (!source) return
    try {
      const thumbDataUrl = await renderPageToDataUrl(source, slot.pageIndex, 0.35)
      slot.thumbDataUrl = thumbDataUrl
      const el = sidebar.querySelector(`[data-page-id="${slot.id}"] .pdf-combine-page-thumb`)
      if (el) {
        el.innerHTML = `<img src="${thumbDataUrl}" alt="" />`
      }
    } catch {
      /* ignore thumb errors */
    }
  }

  async function addPdfFiles(files: FileList | File[]) {
    const list = [...files].filter((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'))
    if (list.length === 0) {
      setError('No PDF files in selection.')
      return
    }
    setError('')
    busy = true
    updateChrome()

    const newSlots: PageSlot[] = []
    try {
      for (const file of list) {
        const buffer = await file.arrayBuffer()
        const bytes = new Uint8Array(buffer)
        const source: SourcePdf = { id: newId(), name: file.name, bytes }
        sources.set(source.id, source)
        const n = await countPages(source)
        for (let i = 0; i < n; i++) {
          const slot: PageSlot = { id: newId(), sourceId: source.id, pageIndex: i }
          pages.push(slot)
          newSlots.push(slot)
        }
      }
      if (!selectedId && pages.length > 0) selectedId = pages[0].id
      renderSidebar()
      updateChrome()
      void refreshPreview()
      for (const slot of newSlots) void loadThumb(slot)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load PDF')
    } finally {
      busy = false
      updateChrome()
    }
  }

  function onFileDrop(e: DragEvent) {
    e.preventDefault()
    e.stopPropagation()
    const zone = (e.currentTarget as HTMLElement).dataset.dropZone
    if (zone === 'empty') empty.classList.remove('pdf-combine-empty--active')
    if (zone === 'sidebar') sidebar.classList.remove('pdf-combine-sidebar-list--active')
    const dt = e.dataTransfer
    if (!dt?.files?.length) return
    void addPdfFiles(dt.files)
  }

  function bindDropZone(el: HTMLElement) {
    el.addEventListener('dragover', (e) => {
      if (!e.dataTransfer?.types.includes('Files')) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
      if (el.dataset.dropZone === 'empty') empty.classList.add('pdf-combine-empty--active')
      if (el.dataset.dropZone === 'sidebar') sidebar.classList.add('pdf-combine-sidebar-list--active')
    })
    el.addEventListener('dragleave', (e) => {
      if (el.contains(e.relatedTarget as Node)) return
      if (el.dataset.dropZone === 'empty') empty.classList.remove('pdf-combine-empty--active')
      if (el.dataset.dropZone === 'sidebar') sidebar.classList.remove('pdf-combine-sidebar-list--active')
    })
    el.addEventListener('drop', onFileDrop)
  }

  bindDropZone(empty)
  bindDropZone(sidebar)

  sidebar.addEventListener('dragover', (e) => {
    if (dragPageId) {
      e.preventDefault()
      if ((e.target as HTMLElement) === sidebar) {
        dropBeforeId = null
        sidebar.querySelectorAll('.pdf-combine-page--drop-before').forEach((el) => {
          el.classList.remove('pdf-combine-page--drop-before')
        })
        sidebar.lastElementChild?.classList.add('pdf-combine-page--drop-before')
      }
      return
    }
    if (e.dataTransfer?.types.includes('Files')) {
      e.preventDefault()
    }
  })

  sidebar.addEventListener('drop', (e) => {
    if (dragPageId && (e.target as HTMLElement) === sidebar) {
      e.preventDefault()
      const id = dragPageId
      movePage(id, null)
      dragPageId = null
      dropBeforeId = null
      renderSidebar()
      void refreshPreview()
      return
    }
    if (dragPageId) return
    onFileDrop(e)
  })

  fileInput.addEventListener('change', () => {
    if (fileInput.files?.length) void addPdfFiles(fileInput.files)
    fileInput.value = ''
  })

  downloadBtn.addEventListener('click', async () => {
    if (!pages.length) return
    busy = true
    updateChrome()
    setError('')
    try {
      const bytes = await mergeSlots(pages, sources)
      const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'combined.pdf'
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed')
    } finally {
      busy = false
      updateChrome()
    }
  })

  clearBtn.addEventListener('click', () => {
    const ids = [...sources.keys()]
    clearPdfCaches(ids)
    sources.clear()
    pages = []
    selectedId = null
    previewToken++
    previewImg.classList.add('d-none')
    previewPlaceholder.classList.remove('d-none')
    previewPlaceholder.textContent = 'Select a page'
    previewImg.removeAttribute('src')
    sidebar.innerHTML = ''
    setError('')
    updateChrome()
  })

  updateChrome()

  return () => {
    previewToken++
    clearPdfCaches([...sources.keys()])
  }
}