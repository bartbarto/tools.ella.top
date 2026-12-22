import { formatNoteLabel, frequencyToNote } from './notes'
import { PitchEngine } from './pitch-engine'
import { easeToward } from './smooth'
import {
  centsForString,
  findClosestString,
  tuningPresets,
  type TuningPreset,
  type TuningString,
} from './tunings'

const FREQ_TAU_MS = 90
const NEEDLE_TAU_MS = 110
const RETURN_TAU_MS = 140

function centsToNeedlePercent(cents: number): number {
  const clamped = Math.max(-50, Math.min(50, cents))
  return 50 + (clamped / 50) * 45
}

export function mountTuner(root: HTMLElement): () => void {
  let preset: TuningPreset = tuningPresets[0]!
  let selectedString: TuningString | null = null
  let listening = false
  let latestReading: { frequency: number; clarity: number } | null = null
  let smoothedFrequency: number | null = null
  let smoothedNeedlePercent = 50
  let lastUiTime = performance.now()
  let uiRaf = 0

  const engine = new PitchEngine((reading) => {
    latestReading = reading
  })

  root.innerHTML = `
    <div class="tuner">
      <p class="text-muted mb-4">
        Allow microphone access, pluck a string, and tune until the needle centers.
        Works best in a quiet room with the instrument close to your mic.
      </p>

      <div class="row g-3 mb-4">
        <div class="col-md-8">
          <label class="form-label" for="tuning-select">Tuning</label>
          <select id="tuning-select" class="form-select"></select>
        </div>
        <div class="col-md-4 d-flex align-items-end">
          <button type="button" class="btn btn-primary w-100" data-action="toggle-mic">
            Start listening
          </button>
        </div>
      </div>

      <div class="card tuner-display mb-4">
        <div class="card-body text-center">
          <div class="tuner-note display-4 fw-semibold" data-field="note">—</div>
          <div class="text-muted mb-3" data-field="frequency">— Hz</div>
          <div class="tuner-meter mx-auto mb-2" aria-hidden="true">
            <div class="tuner-meter-track">
              <div class="tuner-meter-center"></div>
              <div class="tuner-meter-needle" data-field="needle"></div>
            </div>
          </div>
          <div data-field="cents" class="small text-muted">Play a string to begin</div>
        </div>
      </div>

      <div class="mb-2 fw-medium">Strings <span class="text-muted fw-normal">(optional — auto-detects otherwise)</span></div>
      <div class="d-flex flex-wrap gap-2" data-field="strings"></div>
    </div>
  `

  const tuningSelect = root.querySelector<HTMLSelectElement>('#tuning-select')!
  const toggleBtn = root.querySelector<HTMLButtonElement>('[data-action="toggle-mic"]')!
  const stringsEl = root.querySelector<HTMLElement>('[data-field="strings"]')!
  const noteEl = root.querySelector<HTMLElement>('[data-field="note"]')!
  const freqEl = root.querySelector<HTMLElement>('[data-field="frequency"]')!
  const centsEl = root.querySelector<HTMLElement>('[data-field="cents"]')!
  const needleEl = root.querySelector<HTMLElement>('[data-field="needle"]')!

  for (const p of tuningPresets) {
    const opt = document.createElement('option')
    opt.value = p.id
    opt.textContent = p.label
    tuningSelect.append(opt)
  }
  tuningSelect.value = preset.id

  function renderStrings() {
    stringsEl.replaceChildren()
    for (const s of preset.strings) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className =
        'btn btn-outline-secondary tuner-string-btn' +
        (selectedString?.id === s.id ? ' active' : '')
      btn.textContent = `${s.label} · ${s.note}`
      btn.dataset.stringId = s.id
      btn.addEventListener('click', () => {
        selectedString = selectedString?.id === s.id ? null : s
        renderStrings()
      })
      stringsEl.append(btn)
    }
  }

  function resetSmoothedState() {
    smoothedFrequency = null
    smoothedNeedlePercent = 50
    lastUiTime = performance.now()
  }

  function updateDisplay(dtMs: number) {
    const reading = latestReading

    if (reading) {
      smoothedFrequency =
        smoothedFrequency === null
          ? reading.frequency
          : easeToward(smoothedFrequency, reading.frequency, dtMs, FREQ_TAU_MS)
    } else if (smoothedFrequency !== null) {
      smoothedNeedlePercent = easeToward(smoothedNeedlePercent, 50, dtMs, RETURN_TAU_MS)
      needleEl.style.left = `${smoothedNeedlePercent}%`

      if (Math.abs(smoothedNeedlePercent - 50) < 0.4) {
        resetSmoothedState()
        noteEl.textContent = '—'
        freqEl.textContent = '— Hz'
        centsEl.textContent = listening ? 'Listening…' : 'Play a string to begin'
        centsEl.className = 'small text-muted'
        if (!selectedString) {
          root.querySelectorAll('.tuner-string-btn').forEach((b) => b.classList.remove('active'))
        }
      }
      return
    } else {
      noteEl.textContent = '—'
      freqEl.textContent = '— Hz'
      centsEl.textContent = listening ? 'Listening…' : 'Play a string to begin'
      centsEl.className = 'small text-muted'
      needleEl.style.left = `${smoothedNeedlePercent}%`
      if (!selectedString) {
        root.querySelectorAll('.tuner-string-btn').forEach((b) => b.classList.remove('active'))
      }
      return
    }

    const freq = smoothedFrequency!
    const match = selectedString
      ? { string: selectedString, cents: centsForString(freq, selectedString) }
      : findClosestString(freq, preset.strings)

    const note = frequencyToNote(freq, match?.string.frequency)
    noteEl.textContent = formatNoteLabel(note.name, note.octave)
    freqEl.textContent = `${freq.toFixed(1)} Hz`

    if (match) {
      const targetNeedle = centsToNeedlePercent(match.cents)
      smoothedNeedlePercent = easeToward(smoothedNeedlePercent, targetNeedle, dtMs, NEEDLE_TAU_MS)
      needleEl.style.left = `${smoothedNeedlePercent}%`

      const abs = Math.abs(match.cents)
      const inTune = abs <= 5
      centsEl.textContent = inTune
        ? 'In tune'
        : `${match.cents > 0 ? 'Sharp' : 'Flat'} · ${Math.abs(match.cents)} cents`
      centsEl.className = 'small ' + (inTune ? 'text-success' : 'text-muted')
      if (!selectedString) {
        root
          .querySelectorAll<HTMLButtonElement>('.tuner-string-btn')
          .forEach((b) => b.classList.toggle('active', b.dataset.stringId === match.string.id))
      }
    } else {
      smoothedNeedlePercent = easeToward(smoothedNeedlePercent, 50, dtMs, RETURN_TAU_MS)
      needleEl.style.left = `${smoothedNeedlePercent}%`
      centsEl.textContent = 'Signal unclear — try plucking louder'
      centsEl.className = 'small text-muted'
    }
  }

  function startUiLoop() {
    const tick = (now: number) => {
      const dtMs = Math.min(now - lastUiTime, 50)
      lastUiTime = now
      updateDisplay(dtMs)
      uiRaf = requestAnimationFrame(tick)
    }
    cancelAnimationFrame(uiRaf)
    uiRaf = requestAnimationFrame(tick)
  }

  renderStrings()
  startUiLoop()

  tuningSelect.addEventListener('change', () => {
    const next = tuningPresets.find((p) => p.id === tuningSelect.value)
    if (next) {
      preset = next
      selectedString = null
      resetSmoothedState()
      renderStrings()
    }
  })

  toggleBtn.addEventListener('click', async () => {
    if (!listening) {
      toggleBtn.disabled = true
      try {
        await engine.start()
        listening = true
        toggleBtn.textContent = 'Stop listening'
        toggleBtn.classList.replace('btn-primary', 'btn-outline-danger')
      } catch {
        centsEl.textContent = 'Microphone permission denied or unavailable'
        centsEl.className = 'small text-danger'
      } finally {
        toggleBtn.disabled = false
      }
    } else {
      engine.stop()
      listening = false
      latestReading = null
      resetSmoothedState()
      toggleBtn.textContent = 'Start listening'
      toggleBtn.classList.replace('btn-outline-danger', 'btn-primary')
    }
  })

  return () => {
    cancelAnimationFrame(uiRaf)
    engine.stop()
  }
}