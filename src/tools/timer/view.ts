type TimerStatus = 'idle' | 'running' | 'paused' | 'done'

type TimerModel = {
  id: string
  name: string
  hours: number
  minutes: number
  seconds: number
  status: TimerStatus
  /** Remaining time when not running (ms). */
  remainingMs: number
  /** Wall-clock end when running. */
  endsAt: number | null
}

const TICK_MS = 200
const TIMER_STORAGE_KEY = 'tools.ella.timer'

type StoredTimerState = {
  v: 1
  timers: TimerModel[]
}

function createId(): string {
  return crypto.randomUUID()
}

function durationFromFields(h: number, m: number, s: number): number {
  const total = h * 3600 + m * 60 + s
  return Math.max(0, total) * 1000
}

function parseNonNegativeInt(raw: string, max: number): number {
  const n = Number.parseInt(raw, 10)
  if (!Number.isFinite(n) || n < 0) return 0
  return Math.min(n, max)
}

function formatRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  if (h > 0) {
    return `${h}:${mm}:${ss}`
  }
  return `${m}:${ss}`
}

function displayLabel(model: TimerModel): string {
  const trimmed = model.name.trim()
  return trimmed.length > 0 ? trimmed : 'Timer'
}

function remainingMsFor(model: TimerModel, now = Date.now()): number {
  if (model.status === 'running' && model.endsAt !== null) {
    return Math.max(0, model.endsAt - now)
  }
  return model.remainingMs
}

/** Four short beeps scheduled on the audio context clock (bip bip bip bip). */
function playDoneBips(audioCtx: AudioContext | null): void {
  if (!audioCtx) return
  const t0 = audioCtx.currentTime
  const freqHz = 1318
  const bipSec = 0.26
  const gapSec = 0.06
  const bips = 8

  for (let i = 0; i < bips; i++) {
    const start = t0 + i * (bipSec + gapSec)
    const osc = audioCtx.createOscillator()
    const gain = audioCtx.createGain()
    osc.type = 'sine'
    osc.frequency.value = freqHz
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(0.28, start + 0.006)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + bipSec)
    osc.connect(gain)
    gain.connect(audioCtx.destination)
    osc.start(start)
    osc.stop(start + bipSec + 0.02)
  }
}

function notifyDone(model: TimerModel): void {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
    return
  }
  try {
    new Notification(`${displayLabel(model)} finished`, {
      body: 'Time is up.',
      tag: `timer-${model.id}`,
    })
  } catch {
    // ignore - some browsers block without gesture
  }
}

function createDefaultTimer(): TimerModel {
  const minutes = 5
  const remainingMs = durationFromFields(0, minutes, 0)
  return {
    id: createId(),
    name: '',
    hours: 0,
    minutes,
    seconds: 0,
    status: 'idle',
    remainingMs,
    endsAt: null,
  }
}

function isTimerStatus(value: unknown): value is TimerStatus {
  return value === 'idle' || value === 'running' || value === 'paused' || value === 'done'
}

function parseTimerModel(raw: unknown): TimerModel | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  if (typeof o.id !== 'string' || o.id.length === 0) return null
  if (typeof o.name !== 'string') return null
  if (typeof o.hours !== 'number' || !Number.isFinite(o.hours)) return null
  if (typeof o.minutes !== 'number' || !Number.isFinite(o.minutes)) return null
  if (typeof o.seconds !== 'number' || !Number.isFinite(o.seconds)) return null
  if (!isTimerStatus(o.status)) return null
  if (typeof o.remainingMs !== 'number' || !Number.isFinite(o.remainingMs)) return null
  if (o.endsAt !== null && (typeof o.endsAt !== 'number' || !Number.isFinite(o.endsAt))) {
    return null
  }

  return {
    id: o.id,
    name: o.name,
    hours: Math.min(99, Math.max(0, Math.floor(o.hours))),
    minutes: Math.min(999, Math.max(0, Math.floor(o.minutes))),
    seconds: Math.min(59, Math.max(0, Math.floor(o.seconds))),
    status: o.status,
    remainingMs: Math.max(0, o.remainingMs),
    endsAt: o.endsAt,
  }
}

/** Running timers use wall-clock {@link TimerModel.endsAt} so reload does not drift. */
function reconcileTimerAfterLoad(model: TimerModel, now: number): boolean {
  if (model.status === 'running') {
    if (model.endsAt === null) {
      model.status = 'paused'
      return false
    }
    if (model.endsAt <= now) {
      model.status = 'done'
      model.endsAt = null
      model.remainingMs = 0
      return true
    }
    return false
  }
  if (model.status === 'done') {
    model.endsAt = null
    model.remainingMs = 0
  }
  return false
}

function loadPersistedTimers(): { timers: TimerModel[]; finishedWhileAway: TimerModel[] } {
  const empty = { timers: [createDefaultTimer()], finishedWhileAway: [] as TimerModel[] }
  try {
    const raw = localStorage.getItem(TIMER_STORAGE_KEY)
    if (!raw) return empty

    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object') return empty
    const state = parsed as StoredTimerState
    if (state.v !== 1 || !Array.isArray(state.timers) || state.timers.length === 0) {
      return empty
    }

    const restored: TimerModel[] = []
    for (const item of state.timers) {
      const model = parseTimerModel(item)
      if (model) restored.push(model)
    }
    if (restored.length === 0) return empty

    const finishedWhileAway: TimerModel[] = []
    const now = Date.now()
    for (const model of restored) {
      if (reconcileTimerAfterLoad(model, now)) {
        finishedWhileAway.push(model)
      }
    }
    return { timers: restored, finishedWhileAway }
  } catch {
    return empty
  }
}

function persistTimers(timers: TimerModel[]): void {
  const payload: StoredTimerState = { v: 1, timers }
  try {
    localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // ignore quota / private mode
  }
}

export function mountTimer(root: HTMLElement): () => void {
  const { timers, finishedWhileAway } = loadPersistedTimers()
  let tickHandle: ReturnType<typeof setInterval> | null = null
  let audioCtx: AudioContext | null = null

  root.innerHTML = `
    <div class="timer-tool">
      <p class="text-muted mb-4">
        Set a countdown and start. Timers are saved in this browser and keep running across reloads.
        Name and extra timers are optional.
      </p>
      <div class="d-flex flex-column gap-3" data-field="timer-list"></div>
      <div class="mt-3">
        <button type="button" class="btn btn-outline-secondary" data-action="add-timer">
          Add another timer
        </button>
      </div>
    </div>
  `

  const listEl = root.querySelector<HTMLElement>('[data-field="timer-list"]')!
  const addBtn = root.querySelector<HTMLButtonElement>('[data-action="add-timer"]')!

  function persist(): void {
    persistTimers(timers)
  }

  function ensureAudio(): AudioContext | null {
    if (audioCtx) return audioCtx
    try {
      audioCtx = new AudioContext()
    } catch {
      audioCtx = null
    }
    return audioCtx
  }

  function syncTickLoop(): void {
    const anyRunning = timers.some((t) => t.status === 'running')
    if (anyRunning && tickHandle === null) {
      tickHandle = setInterval(() => onTick(), TICK_MS)
    } else if (!anyRunning && tickHandle !== null) {
      clearInterval(tickHandle)
      tickHandle = null
    }
  }

  function onVisibilityChange(): void {
    if (document.visibilityState === 'visible') {
      onTick()
    }
  }

  document.addEventListener('visibilitychange', onVisibilityChange)

  function onTick(): void {
    const now = Date.now()
    let anyFinished = false
    for (const model of timers) {
      if (model.status !== 'running' || model.endsAt === null) continue
      const left = model.endsAt - now
      if (left <= 0) {
        model.status = 'done'
        model.endsAt = null
        model.remainingMs = 0
        anyFinished = true
        playDoneBips(ensureAudio())
        notifyDone(model)
        persist()
      } else {
        const displayEl = listEl.querySelector<HTMLElement>(
          `[data-timer-id="${model.id}"] [data-field="display"]`,
        )
        if (displayEl) {
          displayEl.textContent = formatRemaining(left)
        }
      }
    }
    if (anyFinished) {
      renderAll()
      syncTickLoop()
    }
  }

  function applyFieldsToRemaining(model: TimerModel): void {
    if (model.status === 'running' || model.status === 'done') return
    model.remainingMs = durationFromFields(model.hours, model.minutes, model.seconds)
    if (model.remainingMs === 0) {
      model.status = 'idle'
    }
  }

  function startTimer(model: TimerModel): void {
    void Notification.requestPermission().catch(() => {})
    ensureAudio()?.resume()
    if (model.status === 'idle' || model.status === 'done') {
      model.remainingMs = durationFromFields(model.hours, model.minutes, model.seconds)
    }
    if (model.remainingMs <= 0) return
    model.status = 'running'
    model.endsAt = Date.now() + model.remainingMs
    syncTickLoop()
    persist()
    renderCard(model.id)
  }

  function pauseTimer(model: TimerModel): void {
    if (model.status !== 'running' || model.endsAt === null) return
    model.remainingMs = Math.max(0, model.endsAt - Date.now())
    model.endsAt = null
    model.status = 'paused'
    syncTickLoop()
    persist()
    renderCard(model.id)
  }

  function resetTimer(model: TimerModel): void {
    model.status = 'idle'
    model.endsAt = null
    model.remainingMs = durationFromFields(model.hours, model.minutes, model.seconds)
    syncTickLoop()
    persist()
    renderCard(model.id)
  }

  function removeTimer(id: string): void {
    if (timers.length <= 1) {
      const t = timers[0]!
      t.name = ''
      t.hours = 0
      t.minutes = 5
      t.seconds = 0
      resetTimer(t)
      return
    }
    const idx = timers.findIndex((t) => t.id === id)
    if (idx === -1) return
    timers.splice(idx, 1)
    syncTickLoop()
    persist()
    renderAll()
  }

  function renderAll(): void {
    listEl.replaceChildren()
    for (const model of timers) {
      listEl.append(buildCard(model))
    }
  }

  function renderCard(id: string): void {
    const slot = listEl.querySelector<HTMLElement>(`[data-timer-id="${id}"]`)
    const model = timers.find((t) => t.id === id)
    if (!slot || !model) {
      renderAll()
      return
    }
    const next = buildCard(model)
    slot.replaceWith(next)
  }

  function buildCard(model: TimerModel): HTMLElement {
    const left = remainingMsFor(model)
    const running = model.status === 'running'
    const paused = model.status === 'paused'
    const done = model.status === 'done'
    const inputsDisabled = running

    const card = document.createElement('article')
    card.className = 'card timer-card'
    card.dataset.timerId = model.id

    card.innerHTML = `
      <div class="card-body">
        <div class="row g-2 align-items-end mb-3">
          <div class="col-sm">
            <label class="form-label" for="timer-name-${model.id}">Name <span class="text-muted fw-normal">(optional)</span></label>
            <input
              type="text"
              class="form-control"
              id="timer-name-${model.id}"
              placeholder="e.g. Pasta"
              maxlength="80"
              autocomplete="off"
              ${running ? 'disabled' : ''}
            />
          </div>
          <div class="col-auto">
            <button
              type="button"
              class="btn btn-outline-danger"
              data-action="remove"
              aria-label="Remove timer"
              ${timers.length <= 1 ? 'title="Clears this timer"' : ''}
            >
              ${timers.length <= 1 ? 'Clear' : 'Remove'}
            </button>
          </div>
        </div>

        <fieldset class="mb-3" ${inputsDisabled ? 'disabled' : ''}>
          <legend class="form-label col-form-label pt-0">Duration</legend>
          <div class="row g-2 timer-duration-inputs">
            <div class="col-4 col-md-3">
              <label class="form-label small text-muted" for="timer-h-${model.id}">Hours</label>
              <input type="number" class="form-control" id="timer-h-${model.id}" min="0" max="99" inputmode="numeric" value="0" />
            </div>
            <div class="col-4 col-md-3">
              <label class="form-label small text-muted" for="timer-m-${model.id}">Minutes</label>
              <input type="number" class="form-control" id="timer-m-${model.id}" min="0" max="999" inputmode="numeric" value="0" />
            </div>
            <div class="col-4 col-md-3">
              <label class="form-label small text-muted" for="timer-s-${model.id}">Seconds</label>
              <input type="number" class="form-control" id="timer-s-${model.id}" min="0" max="59" inputmode="numeric" value="0" />
            </div>
          </div>
        </fieldset>

        <div
          class="timer-display display-3 fw-semibold text-center mb-2 font-monospace"
          role="timer"
          aria-live="polite"
          data-field="display"
        ></div>
        <p class="text-center small mb-3" data-field="status"></p>

        <div class="d-flex flex-wrap gap-2 justify-content-center">
          <button type="button" class="btn btn-primary" data-action="start">Start</button>
          <button type="button" class="btn btn-outline-primary" data-action="pause" hidden>Pause</button>
          <button type="button" class="btn btn-outline-secondary" data-action="reset">Reset</button>
        </div>
      </div>
    `

    const nameInput = card.querySelector<HTMLInputElement>(`#timer-name-${model.id}`)!
    nameInput.value = model.name
    const hInput = card.querySelector<HTMLInputElement>(`#timer-h-${model.id}`)!
    const mInput = card.querySelector<HTMLInputElement>(`#timer-m-${model.id}`)!
    const sInput = card.querySelector<HTMLInputElement>(`#timer-s-${model.id}`)!
    hInput.value = String(model.hours)
    mInput.value = String(model.minutes)
    sInput.value = String(model.seconds)

    const displayEl = card.querySelector<HTMLElement>('[data-field="display"]')!
    const statusEl = card.querySelector<HTMLElement>('[data-field="status"]')!
    const startBtn = card.querySelector<HTMLButtonElement>('[data-action="start"]')!
    const pauseBtn = card.querySelector<HTMLButtonElement>('[data-action="pause"]')!
    const resetBtn = card.querySelector<HTMLButtonElement>('[data-action="reset"]')!
    const removeBtn = card.querySelector<HTMLButtonElement>('[data-action="remove"]')!

    displayEl.textContent = formatRemaining(left)
    displayEl.classList.toggle('text-success', running)
    displayEl.classList.toggle('text-danger', done)

    if (done) {
      statusEl.textContent = `${displayLabel(model)} - time’s up`
      statusEl.className = 'text-center small mb-3 text-danger'
    } else if (running) {
      statusEl.textContent = 'Running'
      statusEl.className = 'text-center small mb-3 text-muted'
    } else if (paused) {
      statusEl.textContent = 'Paused'
      statusEl.className = 'text-center small mb-3 text-muted'
    } else {
      statusEl.textContent = left === 0 ? 'Set a duration to start' : 'Ready'
      statusEl.className = 'text-center small mb-3 text-muted'
    }

    startBtn.hidden = running
    pauseBtn.hidden = !running
    startBtn.disabled = running || (left === 0 && !paused && !done)
    if (done) {
      startBtn.textContent = 'Restart'
      startBtn.disabled = false
    } else {
      startBtn.textContent = paused ? 'Resume' : 'Start'
    }

    const onDurationChange = (): void => {
      model.hours = parseNonNegativeInt(hInput.value, 99)
      model.minutes = parseNonNegativeInt(mInput.value, 999)
      model.seconds = parseNonNegativeInt(sInput.value, 59)
      hInput.value = String(model.hours)
      mInput.value = String(model.minutes)
      sInput.value = String(model.seconds)
      if (model.status === 'done') {
        model.status = 'idle'
      }
      applyFieldsToRemaining(model)
      persist()
      renderCard(model.id)
    }

    nameInput.addEventListener('input', () => {
      model.name = nameInput.value
      persist()
    })

    for (const input of [hInput, mInput, sInput]) {
      input.addEventListener('change', onDurationChange)
      input.addEventListener('input', onDurationChange)
    }

    startBtn.addEventListener('click', () => startTimer(model))
    pauseBtn.addEventListener('click', () => pauseTimer(model))
    resetBtn.addEventListener('click', () => resetTimer(model))
    removeBtn.addEventListener('click', () => removeTimer(model.id))

    return card
  }

  addBtn.addEventListener('click', () => {
    timers.push(createDefaultTimer())
    persist()
    renderAll()
  })

  renderAll()
  syncTickLoop()

  for (const model of finishedWhileAway) {
    notifyDone(model)
  }
  if (finishedWhileAway.length > 0) {
    const ctx = ensureAudio()
    if (ctx) {
      void ctx.resume().then(() => playDoneBips(ctx))
    }
  }

  return () => {
    document.removeEventListener('visibilitychange', onVisibilityChange)
    persist()
    if (tickHandle !== null) {
      clearInterval(tickHandle)
      tickHandle = null
    }
    void audioCtx?.close()
    audioCtx = null
  }
}