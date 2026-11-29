export const pitchClasses = [
  'C',
  'C♯',
  'D',
  'D♯',
  'E',
  'F',
  'F♯',
  'G',
  'G♯',
  'A',
  'A♯',
  'B',
]
export const pitchName = (pitch: number) =>
  pitchClasses[pitch % 12] + (Math.floor(pitch / 12) - 1)
export const isBlack = (pitch: number) => [1, 3, 6, 8, 10].includes(pitch % 12)
export const qualities = {
  Major: { intervals: [0, 4, 7], formula: '1 · 3 · 5' },
  Minor: { intervals: [0, 3, 7], formula: '1 · ♭3 · 5' },
  Diminished: { intervals: [0, 3, 6], formula: '1 · ♭3 · ♭5' },
  Augmented: { intervals: [0, 4, 8], formula: '1 · 3 · ♯5' },
  Sus2: { intervals: [0, 2, 7], formula: '1 · 2 · 5' },
  Sus4: { intervals: [0, 5, 7], formula: '1 · 4 · 5' },
  'Major sixth': { intervals: [0, 4, 7, 9], formula: '1 · 3 · 5 · 6' },
  'Minor sixth': { intervals: [0, 3, 7, 9], formula: '1 · ♭3 · 5 · 6' },
  'Major seventh': { intervals: [0, 4, 7, 11], formula: '1 · 3 · 5 · 7' },
  'Minor seventh': { intervals: [0, 3, 7, 10], formula: '1 · ♭3 · 5 · ♭7' },
  'Dominant seventh': { intervals: [0, 4, 7, 10], formula: '1 · 3 · 5 · ♭7' },
  'Half-diminished seventh': {
    intervals: [0, 3, 6, 10],
    formula: '1 · ♭3 · ♭5 · ♭7',
  },
  'Diminished seventh': {
    intervals: [0, 3, 6, 9],
    formula: '1 · ♭3 · ♭5 · 𝄫7',
  },
}
export type Quality = keyof typeof qualities
export function voicing(
  root: number,
  quality: Quality,
  octave: number,
  inversion: number,
) {
  return qualities[quality].intervals
    .map(
      (interval, i) =>
        (octave + 1) * 12 + root + interval + (i < inversion ? 12 : 0),
    )
    .sort((a, b) => a - b)
}
export function fitVoicing(
  pitches: number[],
  low: number,
  high: number,
  root: number,
) {
  const classes = [...new Set(pitches.map((p) => p % 12))]
  const notes = Array.from({ length: high - low + 1 }, (_, i) => low + i)
  const candidates = notes
    .filter((n) => n % 12 === root)
    .map((bass) =>
      classes.map((pc) => notes.find((n) => n >= bass && n % 12 === pc)),
    )
  return candidates
    .find((notes) => notes.every((n) => n !== undefined))
    ?.map((n) => n!)
    .sort((a, b) => a - b)
}
