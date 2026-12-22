const FFT_SIZE = 2048
/** Keep uploads reasonable in the browser tab. */
export const MAX_AUDIO_FILE_BYTES = 48 * 1024 * 1024

export type AudioBands = {
  level: number
  bass: number
  mid: number
  treble: number
}

export class VisualizerAudio {
  private context: AudioContext | null = null
  private analyser: AnalyserNode | null = null
  private elementSource: MediaElementAudioSourceNode | null = null
  private streamSource: MediaStreamAudioSourceNode | null = null
  private stream: MediaStream | null = null
  private audioEl: HTMLAudioElement | null = null
  private objectUrl: string | null = null

  readonly frequency = new Uint8Array(FFT_SIZE / 2)
  readonly timeDomain = new Uint8Array(FFT_SIZE)
  readonly frequencyScaled = new Uint8Array(FFT_SIZE / 2)
  readonly timeDomainScaled = new Uint8Array(FFT_SIZE)

  private sensitivity = 1

  get isFileLoaded(): boolean {
    return this.audioEl !== null
  }

  get isMicActive(): boolean {
    return this.stream !== null
  }

  get isPlaying(): boolean {
    return Boolean(this.audioEl && !this.audioEl.paused)
  }

  get audioElement(): HTMLAudioElement | null {
    return this.audioEl
  }

  getSensitivity(): number {
    return this.sensitivity
  }

  setSensitivity(value: number): void {
    this.sensitivity = Math.max(0.25, Math.min(3, value))
  }

  private ensureContext(): AudioContext {
    if (!this.context) {
      this.context = new AudioContext()
      const analyser = this.context.createAnalyser()
      analyser.fftSize = FFT_SIZE
      analyser.smoothingTimeConstant = 0.75
      this.analyser = analyser
    }
    return this.context
  }

  async loadFile(file: File): Promise<void> {
    if (file.size > MAX_AUDIO_FILE_BYTES) {
      throw new Error(
        `File is too large (max ${Math.round(MAX_AUDIO_FILE_BYTES / (1024 * 1024))} MB).`,
      )
    }
    if (!file.type.startsWith('audio/') && !/\.(mp3|wav|ogg|m4a|aac|flac|webm)$/i.test(file.name)) {
      throw new Error('Choose an audio file (MP3, WAV, OGG, etc.).')
    }

    this.stopMic()
    this.teardownFile()

    const ctx = this.ensureContext()
    const url = URL.createObjectURL(file)
    const el = new Audio(url)
    el.crossOrigin = 'anonymous'
    el.preload = 'auto'

    this.objectUrl = url
    this.audioEl = el
    this.elementSource = ctx.createMediaElementSource(el)
    this.elementSource.connect(this.analyser!)
    this.analyser!.connect(ctx.destination)

    await new Promise<void>((resolve, reject) => {
      el.addEventListener('canplaythrough', () => resolve(), { once: true })
      el.addEventListener(
        'error',
        () => reject(new Error('Could not load this audio file.')),
        { once: true },
      )
      el.load()
    })

    if (ctx.state === 'suspended') {
      await ctx.resume()
    }
  }

  async startMic(): Promise<void> {
    this.teardownFile()
    if (this.stream) return

    const ctx = this.ensureContext()
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    })

    this.stream = stream
    this.streamSource = ctx.createMediaStreamSource(stream)
    this.streamSource.connect(this.analyser!)
    if (ctx.state === 'suspended') {
      await ctx.resume()
    }
  }

  stopMic(): void {
    this.streamSource?.disconnect()
    this.streamSource = null
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = null
  }

  async playFile(): Promise<void> {
    if (!this.audioEl) return
    const ctx = this.ensureContext()
    if (ctx.state === 'suspended') {
      await ctx.resume()
    }
    await this.audioEl.play()
  }

  pauseFile(): void {
    this.audioEl?.pause()
  }

  teardownFile(): void {
    if (this.audioEl) {
      this.audioEl.pause()
      this.audioEl.src = ''
    }
    this.elementSource?.disconnect()
    this.elementSource = null
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl)
      this.objectUrl = null
    }
    this.audioEl = null
  }

  sample(): void {
    if (!this.analyser) return
    this.analyser.getByteFrequencyData(this.frequency)
    this.analyser.getByteTimeDomainData(this.timeDomain)
    this.applySensitivity()
  }

  private applySensitivity(): void {
    const gain = this.sensitivity
    for (let i = 0; i < this.frequency.length; i++) {
      this.frequencyScaled[i] = Math.min(255, Math.round(this.frequency[i]! * gain))
    }
    for (let i = 0; i < this.timeDomain.length; i++) {
      const scaled = (this.timeDomain[i]! - 128) * gain + 128
      this.timeDomainScaled[i] = Math.max(0, Math.min(255, Math.round(scaled)))
    }
  }

  getBands(): AudioBands {
    const data = this.frequencyScaled
    const len = data.length
    if (len === 0) {
      return { level: 0, bass: 0, mid: 0, treble: 0 }
    }

    const bassEnd = Math.floor(len * 0.08)
    const midEnd = Math.floor(len * 0.45)

    let bassSum = 0
    let midSum = 0
    let trebleSum = 0
    let total = 0

    for (let i = 0; i < len; i++) {
      const v = data[i]! / 255
      total += v
      if (i < bassEnd) bassSum += v
      else if (i < midEnd) midSum += v
      else trebleSum += v
    }

    const norm = (sum: number, count: number) => (count > 0 ? sum / count : 0)

    return {
      level: total / len,
      bass: norm(bassSum, bassEnd),
      mid: norm(midSum, midEnd - bassEnd),
      treble: norm(trebleSum, len - midEnd),
    }
  }

  dispose(): void {
    this.stopMic()
    this.teardownFile()
    this.analyser?.disconnect()
    this.analyser = null
    void this.context?.close()
    this.context = null
  }
}