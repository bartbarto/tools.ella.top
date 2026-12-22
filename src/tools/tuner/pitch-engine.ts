import { PitchDetector } from 'pitchy'

const BUFFER_LENGTH = 2048

export type PitchReading = {
  frequency: number
  clarity: number
}

export class PitchEngine {
  private context: AudioContext | null = null
  private stream: MediaStream | null = null
  private analyser: AnalyserNode | null = null
  private detector = PitchDetector.forFloat32Array(BUFFER_LENGTH)
  private buffer = new Float32Array(BUFFER_LENGTH)
  private raf = 0
  private onReading: (reading: PitchReading | null) => void

  constructor(onReading: (reading: PitchReading | null) => void) {
    this.onReading = onReading
    this.detector.minVolumeDecibels = -50
    this.detector.clarityThreshold = 0.85
  }

  get isRunning(): boolean {
    return this.context?.state === 'running'
  }

  async start(): Promise<void> {
    if (this.context) return

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    })

    const context = new AudioContext()
    const analyser = context.createAnalyser()
    analyser.fftSize = BUFFER_LENGTH * 2
    const source = context.createMediaStreamSource(stream)
    source.connect(analyser)

    this.stream = stream
    this.context = context
    this.analyser = analyser

    const tick = () => {
      if (!this.analyser) return
      this.analyser.getFloatTimeDomainData(this.buffer)
      const [frequency, clarity] = this.detector.findPitch(
        this.buffer,
        context.sampleRate,
      )
      if (frequency > 0 && clarity > 0) {
        this.onReading({ frequency, clarity })
      } else {
        this.onReading(null)
      }
      this.raf = requestAnimationFrame(tick)
    }
    this.raf = requestAnimationFrame(tick)

    if (context.state === 'suspended') {
      await context.resume()
    }
  }

  stop(): void {
    cancelAnimationFrame(this.raf)
    this.analyser = null
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = null
    void this.context?.close()
    this.context = null
    this.onReading(null)
  }
}