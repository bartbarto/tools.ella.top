const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'] as const

export type NoteInfo = {
  name: string
  octave: number
  frequency: number
  centsFromTarget: number
}

export function frequencyToMidi(freq: number): number {
  return 69 + 12 * Math.log2(freq / 440)
}

export function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12)
}

export function frequencyToNote(freq: number, targetFreq?: number): NoteInfo {
  const midi = frequencyToMidi(freq)
  const rounded = Math.round(midi)
  const cents = Math.round((midi - rounded) * 100)
  const noteIndex = ((rounded % 12) + 12) % 12
  const octave = Math.floor(rounded / 12) - 1
  const centsFromTarget =
    targetFreq !== undefined ? Math.round(1200 * Math.log2(freq / targetFreq)) : cents

  return {
    name: NOTE_NAMES[noteIndex]!,
    octave,
    frequency: freq,
    centsFromTarget,
  }
}

export function formatNoteLabel(name: string, octave: number): string {
  return `${name}${octave}`
}