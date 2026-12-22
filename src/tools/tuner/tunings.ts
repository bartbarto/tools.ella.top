export type TuningString = {
  id: string
  label: string
  frequency: number
  note: string
}

export type TuningPreset = {
  id: string
  label: string
  instrument: 'guitar' | 'ukulele'
  strings: TuningString[]
}

export const tuningPresets: TuningPreset[] = [
  {
    id: 'guitar-standard',
    label: 'Guitar · standard (EADGBE)',
    instrument: 'guitar',
    strings: [
      { id: 'e2', label: 'E', note: 'E2', frequency: 82.41 },
      { id: 'a2', label: 'A', note: 'A2', frequency: 110.0 },
      { id: 'd3', label: 'D', note: 'D3', frequency: 146.83 },
      { id: 'g3', label: 'G', note: 'G3', frequency: 196.0 },
      { id: 'b3', label: 'B', note: 'B3', frequency: 246.94 },
      { id: 'e4', label: 'e', note: 'E4', frequency: 329.63 },
    ],
  },
  {
    id: 'ukulele-standard',
    label: 'Ukulele · standard GCEA',
    instrument: 'ukulele',
    strings: [
      { id: 'g4', label: 'G', note: 'G4', frequency: 392.0 },
      { id: 'c4', label: 'C', note: 'C4', frequency: 261.63 },
      { id: 'e4', label: 'E', note: 'E4', frequency: 329.63 },
      { id: 'a4', label: 'A', note: 'A4', frequency: 440.0 },
    ],
  },
  {
    id: 'ukulele-low-g',
    label: 'Ukulele · low G',
    instrument: 'ukulele',
    strings: [
      { id: 'g3', label: 'G', note: 'G3', frequency: 196.0 },
      { id: 'c4', label: 'C', note: 'C4', frequency: 261.63 },
      { id: 'e4', label: 'E', note: 'E4', frequency: 329.63 },
      { id: 'a4', label: 'A', note: 'A4', frequency: 440.0 },
    ],
  },
  {
    id: 'ukulele-baritone',
    label: 'Ukulele · baritone (DGBE)',
    instrument: 'ukulele',
    strings: [
      { id: 'd3', label: 'D', note: 'D3', frequency: 146.83 },
      { id: 'g3', label: 'G', note: 'G3', frequency: 196.0 },
      { id: 'b3', label: 'B', note: 'B3', frequency: 246.94 },
      { id: 'e4', label: 'E', note: 'E4', frequency: 329.63 },
    ],
  },
]

function centsToString(frequency: number, stringFreq: number): number {
  let cents = (1200 * Math.log2(frequency / stringFreq)) % 1200
  if (cents > 600) cents -= 1200
  if (cents < -600) cents += 1200
  return cents
}

export function findClosestString(
  frequency: number,
  strings: TuningString[],
): { string: TuningString; cents: number } | null {
  if (frequency <= 0) return null

  let best: TuningString | null = null
  let bestCents = 0
  let bestAbs = Infinity

  for (const s of strings) {
    const cents = centsToString(frequency, s.frequency)
    const abs = Math.abs(cents)
    if (abs < bestAbs) {
      bestAbs = abs
      best = s
      bestCents = cents
    }
  }

  if (!best) return null
  return { string: best, cents: Math.round(bestCents) }
}

export function centsForString(frequency: number, string: TuningString): number {
  return Math.round(1200 * Math.log2(frequency / string.frequency))
}