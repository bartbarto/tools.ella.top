import { analyzeFile } from './analyze'
import { formatBytes, limitsSummary } from './limits'
import { escapeHtml, jsonReplacer, renderSectionsHtml } from './format'
import type { AnalysisResult } from './types'

export function mountMetadata(root: HTMLElement): () => void {
  let objectUrls: string[] = []
  let busy = false
  let analyzeToken = 0

  root.innerHTML = `
    <div class="metadata-tool">
      <p class="text-muted mb-3">
        Drop a photo, video, audio, or text file to read embedded metadata. ${limitsSummary()}.
      </p>
      <div class="d-flex flex-wrap gap-2 mb-3">
        <label class="btn btn-primary mb-0" for="metadata-file-input">Choose file…</label>
        <input type="file" id="metadata-file-input" class="d-none" />
        <button type="button" class="btn btn-outline-secondary" data-action="clear" disabled>Clear</button>
      </div>
      <div
        class="metadata-dropzone border border-2 border-dashed rounded-3 p-4 text-center text-muted mb-3"
        data-field="dropzone"
      >
        <p class="mb-1 fw-semibold">Drop a file here</p>
        <p class="small mb-0">Images · video · audio · text / code · other files (hex header)</p>
      </div>
      <div class="small text-danger mb-2" data-field="error" hidden></div>
      <div data-field="results" hidden>
        <div class="row g-3">
          <div class="col-12 col-xl-5">
            <div class="card metadata-preview-card h-100">
              <div class="card-header py-2 d-flex justify-content-between align-items-center">
                <span class="fw-semibold small">Preview</span>
                <span class="badge text-bg-secondary" data-field="kind-badge"></span>
              </div>
              <div class="card-body metadata-preview-body d-flex flex-column align-items-center justify-content-center p-3" data-field="preview"></div>
            </div>
            <dl class="metadata-summary-dl mt-3 small" data-field="summary"></dl>
          </div>
          <div class="col-12 col-xl-7">
            <ul class="nav nav-tabs" role="tablist">
              <li class="nav-item" role="presentation">
                <button class="nav-link active" type="button" data-tab="structured" role="tab">Details</button>
              </li>
              <li class="nav-item" role="presentation">
                <button class="nav-link" type="button" data-tab="raw" role="tab">Raw JSON</button>
              </li>
            </ul>
            <div class="tab-content border border-top-0 rounded-bottom p-2 p-md-3 metadata-tab-panel" data-field="structured"></div>
            <pre class="tab-content border border-top-0 rounded-bottom p-3 metadata-raw small mb-0 d-none" data-field="raw"></pre>
          </div>
        </div>
      </div>
    </div>
  `

  const fileInput = root.querySelector<HTMLInputElement>('#metadata-file-input')!
  const dropzone = root.querySelector<HTMLElement>('[data-field="dropzone"]')!
  const errorEl = root.querySelector<HTMLElement>('[data-field="error"]')!
  const resultsEl = root.querySelector<HTMLElement>('[data-field="results"]')!
  const previewEl = root.querySelector<HTMLElement>('[data-field="preview"]')!
  const summaryEl = root.querySelector<HTMLElement>('[data-field="summary"]')!
  const structuredEl = root.querySelector<HTMLElement>('[data-field="structured"]')!
  const rawEl = root.querySelector<HTMLElement>('[data-field="raw"]')!
  const kindBadge = root.querySelector<HTMLElement>('[data-field="kind-badge"]')!
  const clearBtn = root.querySelector<HTMLButtonElement>('[data-action="clear"]')!
  const tabButtons = root.querySelectorAll<HTMLButtonElement>('[data-tab]')

  function setError(message: string) {
    if (!message) {
      errorEl.hidden = true
      errorEl.textContent = ''
      return
    }
    errorEl.hidden = false
    errorEl.textContent = message
  }

  function revokeObjectUrls() {
    for (const url of objectUrls) URL.revokeObjectURL(url)
    objectUrls = []
  }

  function setBusy(next: boolean) {
    busy = next
    clearBtn.disabled = busy
    fileInput.disabled = busy
  }

  function switchTab(which: 'structured' | 'raw') {
    for (const btn of tabButtons) {
      btn.classList.toggle('active', btn.dataset.tab === which)
    }
    structuredEl.classList.toggle('d-none', which !== 'structured')
    rawEl.classList.toggle('d-none', which !== 'raw')
  }

  function kindLabel(category: AnalysisResult['category']): string {
    switch (category) {
      case 'image':
        return 'Image'
      case 'media':
        return 'Media'
      case 'text':
        return 'Text'
      default:
        return 'Binary'
    }
  }

  function renderPreview(result: AnalysisResult) {
    previewEl.innerHTML = ''
    const prev = result.preview
    if (prev.kind === 'image') {
      objectUrls.push(prev.objectUrl)
      const img = document.createElement('img')
      img.src = prev.objectUrl
      img.alt = 'Preview'
      img.className = 'metadata-preview-img img-fluid'
      if (prev.rotation) img.style.transform = `rotate(${prev.rotation}deg)`
      previewEl.append(img)
      return
    }
    if (prev.kind === 'media') {
      objectUrls.push(prev.objectUrl)
      const el = document.createElement(prev.mediaTag)
      el.src = prev.objectUrl
      el.controls = true
      el.className = 'metadata-preview-media w-100'
      previewEl.append(el)
      return
    }
    if (prev.kind === 'text') {
      const pre = document.createElement('pre')
      pre.className = 'metadata-text-preview mb-0 w-100'
      pre.textContent = prev.sample
      previewEl.append(pre)
    }
  }

  function renderResult(result: AnalysisResult) {
    kindBadge.textContent = kindLabel(result.category)
    summaryEl.innerHTML = `
      <dt>Name</dt><dd>${escapeHtml(result.fileName)}</dd>
      <dt>Size</dt><dd>${escapeHtml(formatBytes(result.fileSize))}</dd>
      <dt>Detected</dt><dd>${escapeHtml(result.detectedLabel)}</dd>
      <dt>MIME (browser)</dt><dd>${escapeHtml(result.mime || '—')}</dd>
    `
    structuredEl.innerHTML = renderSectionsHtml(result.sections)
    rawEl.textContent = JSON.stringify(result.raw, jsonReplacer, 2)
    switchTab('structured')
    renderPreview(result)
    resultsEl.hidden = false
    dropzone.hidden = true
    clearBtn.disabled = false
  }

  function clear() {
    analyzeToken++
    revokeObjectUrls()
    resultsEl.hidden = true
    dropzone.hidden = false
    previewEl.innerHTML = ''
    structuredEl.innerHTML = ''
    rawEl.textContent = ''
    summaryEl.innerHTML = ''
    setError('')
    fileInput.value = ''
    clearBtn.disabled = true
  }

  async function handleFile(file: File | null) {
    if (!file || busy) return
    setBusy(true)
    setError('')
    revokeObjectUrls()
    const token = ++analyzeToken
    try {
      const result = await analyzeFile(file)
      if (token !== analyzeToken) return
      renderResult(result)
    } catch (err) {
      if (token !== analyzeToken) return
      setError(err instanceof Error ? err.message : 'Could not analyze file.')
    } finally {
      if (token === analyzeToken) setBusy(false)
    }
  }

  const onFileInput = () => handleFile(fileInput.files?.[0] ?? null)
  fileInput.addEventListener('change', onFileInput)

  const onClear = () => clear()
  clearBtn.addEventListener('click', onClear)

  const onTab = (e: Event) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-tab]')
    if (!btn) return
    switchTab(btn.dataset.tab === 'raw' ? 'raw' : 'structured')
  }
  root.addEventListener('click', onTab)

  const onDragOver = (e: DragEvent) => {
    e.preventDefault()
    dropzone.classList.add('metadata-dropzone--active')
  }
  const onDragLeave = () => dropzone.classList.remove('metadata-dropzone--active')
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    dropzone.classList.remove('metadata-dropzone--active')
    const file = e.dataTransfer?.files?.[0]
    if (file) void handleFile(file)
  }
  dropzone.addEventListener('dragover', onDragOver)
  dropzone.addEventListener('dragleave', onDragLeave)
  dropzone.addEventListener('drop', onDrop)

  return () => {
    analyzeToken++
    fileInput.removeEventListener('change', onFileInput)
    clearBtn.removeEventListener('click', onClear)
    root.removeEventListener('click', onTab)
    dropzone.removeEventListener('dragover', onDragOver)
    dropzone.removeEventListener('dragleave', onDragLeave)
    dropzone.removeEventListener('drop', onDrop)
    revokeObjectUrls()
  }
}