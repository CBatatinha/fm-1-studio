import type { Chord, Pattern } from '../schemas/song'
import { pitchClasses } from '../music/theory'

type Note = Pattern['notes'][number]
type Quality = readonly [suffix: string, intervals: readonly number[]]
const shapes: Quality[] = [
  ['', [0, 4, 7]],
  ['m', [0, 3, 7]],
  ['dim', [0, 3, 6]],
  ['aug', [0, 4, 8]],
  ['sus2', [0, 2, 7]],
  ['sus4', [0, 5, 7]],
  ['5', [0, 7]],
  ['7', [0, 4, 7, 10]],
  ['maj7', [0, 4, 7, 11]],
  ['m7', [0, 3, 7, 10]],
  ['mMaj7', [0, 3, 7, 11]],
  ['m7♭5', [0, 3, 6, 10]],
  ['dim7', [0, 3, 6, 9]],
  ['6', [0, 4, 7, 9]],
  ['m6', [0, 3, 7, 9]],
  ['add9', [0, 2, 4, 7]],
  ['m(add9)', [0, 2, 3, 7]],
  ['9', [0, 2, 4, 7, 10]],
  ['maj9', [0, 2, 4, 7, 11]],
  ['m9', [0, 2, 3, 7, 10]],
  ['11', [0, 2, 4, 5, 7, 10]],
  ['m11', [0, 2, 3, 5, 7, 10]],
  ['13', [0, 2, 4, 5, 7, 9, 10]],
]

function chordShape(pitches: number[], key: string, previous?: Chord) {
  const bass = pitches[0] % 12
  const pcs = [...new Set(pitches.map((p) => p % 12))]
  const tonic = pitchClasses.findIndex((p) =>
    key.replace('#', '♯').startsWith(p + ' '),
  )
  return pcs
    .flatMap((root) =>
      shapes.flatMap(([suffix, intervals]) => {
        const values = intervals.map((interval) => (root + interval) % 12)
        if (
          values.length !== pcs.length ||
          values.some((p) => !pcs.includes(p))
        )
          return []
        const rank =
          Number(root === bass) * 4 +
          Number(root === tonic) * 2 +
          Number(previous?.root === root) +
          Number(
            previous !== undefined && (root - previous.root + 12) % 12 === 5,
          )
        const inversion = values.indexOf(bass)
        return [
          {
            root,
            rank,
            inversion,
            symbol:
              pitchClasses[root] +
              suffix +
              (inversion ? '/' + pitchClasses[bass] : ''),
          },
        ]
      }),
    )
    .sort((a, b) => b.rank - a.rank)[0]
}

const black = (pitch: number) => [1, 3, 6, 8, 10].includes(pitch % 12)
export function suggestFingering(pitches: number[], previous?: Chord) {
  if (pitches.length > 5 || pitches.at(-1)! - pitches[0] > 12) return undefined
  const options: number[][] = []
  function add(fingers: number[], next: number) {
    if (fingers.length === pitches.length) {
      options.push(fingers)
      return
    }
    for (let finger = next; finger <= 5; finger++)
      add([...fingers, finger], finger + 1)
  }
  add([], 1)
  const cost = (fingers: number[]) =>
    fingers.reduce((sum, finger, i) => {
      const gap = i > 0 ? pitches[i] - pitches[i - 1] : 0
      const distance = i > 0 ? finger - fingers[i - 1] : 0
      const last = previous?.pitches.indexOf(pitches[i]) ?? -1
      return (
        sum +
        (i === 0 ? (finger - 1) * 0.22 : Math.abs(gap / distance - 2) * 0.65) +
        (black(pitches[i]) && (finger === 1 || finger === 5) ? 2.5 : 0) +
        (last >= 0 &&
        previous?.fingering?.[last] !== undefined &&
        previous.fingering[last] !== finger
          ? 0.5
          : 0)
      )
    }, 0)
  return options.sort((a, b) => cost(a) - cost(b))[0]
}

export function recognizeChords(
  notes: readonly Note[],
  tolerance: number,
  key: string,
) {
  const sorted = [...notes].sort(
    (a, b) => a.start - b.start || a.pitch - b.pitch,
  )
  const recognized: { chord: Chord; members: Note[] }[] = []
  for (let i = 0; i < sorted.length; ) {
    const start = sorted[i].start
    let next = i + 1
    while (next < sorted.length && sorted[next].start - start <= tolerance)
      next++
    const group = sorted.slice(i, next)
    i = next
    if (group.length < 2) continue
    const latest = group.at(-1)!.start
    const end = group.reduce(
      (end, n) => Math.min(end, n.start + n.duration),
      Infinity,
    )
    const longest = group.reduce((max, n) => Math.max(max, n.duration), 0)
    if (end - latest < Math.max(25, longest * 0.55)) continue
    const pitches = [...new Set(group.map((n) => n.pitch))].sort(
      (a, b) => a - b,
    )
    const previous = recognized.at(-1)?.chord
    const shape = chordShape(pitches, key, previous)
    if (!shape) continue
    const fingering = suggestFingering(pitches, previous)
    recognized.push({
      members: group,
      chord: {
        symbol: shape.symbol,
        root: shape.root,
        inversion: shape.inversion,
        pitches,
        start,
        duration: end - start,
        fingering,
        explanation: fingering
          ? 'Inferred chord label. Suggested right-hand fingering.'
          : 'Inferred chord label. Split the voicing between hands or try a simpler inversion.',
      },
    })
  }
  return recognized
}

const pitchClassChoice = (
  pc: number,
  center: number,
  low: number,
  high: number,
) =>
  Array.from({ length: Math.max(0, high - low + 1) }, (_, i) => low + i)
    .filter((p) => p % 12 === pc)
    .sort((a, b) => Math.abs(a - center) - Math.abs(b - center))[0]

export function adaptChords(
  notes: readonly Note[],
  mode: 'simplified' | 'root' | 'closest' | 'beginner',
  tolerance: number,
  key: string,
  low: number,
  high: number,
) {
  const replacements = new Map<Note, Note | undefined>()
  let previous: number[] | undefined
  for (const { chord, members } of recognizeChords(notes, tolerance, key)) {
    const ordered = [...members].sort((a, b) => a.pitch - b.pitch)
    const unique = ordered.filter(
      (note, i) =>
        ordered.findIndex((other) => other.pitch % 12 === note.pitch % 12) ===
        i,
    )
    if (mode === 'simplified') {
      for (const note of ordered)
        if (!unique.includes(note)) replacements.set(note, undefined)
      continue
    }
    const extra = ordered.filter((note) => !unique.includes(note))
    const startOptions = Array.from(
      { length: unique.length },
      (_, i) => i,
    ).filter((i) => mode !== 'root' || unique[i].pitch % 12 === chord.root)
    const center = (chord.pitches[0] + chord.pitches.at(-1)!) / 2
    const candidates: { pitches: number[]; notes: Note[]; score: number }[] = []
    for (const i of startOptions) {
      const order = [...unique.slice(i), ...unique.slice(0, i)]
      for (
        let first = low + (((order[0].pitch % 12) - (low % 12) + 12) % 12);
        first <= high;
        first += 12
      ) {
        const pitches = [first]
        for (const n of order.slice(1))
          pitches.push(
            pitchClassChoice(
              n.pitch % 12,
              pitches.at(-1)! + 1,
              pitches.at(-1)! + 1,
              high,
            ),
          )
        if (pitches.some((p) => p === undefined)) continue
        const used = [...pitches]
        const members = [...order]
        if (mode !== 'beginner') {
          for (const note of extra) {
            const options = Array.from(
              { length: high - first },
              (_, i) => first + i + 1,
            )
              .filter((p) => p % 12 === note.pitch % 12 && !used.includes(p))
              .sort(
                (a, b) => Math.abs(a - note.pitch) - Math.abs(b - note.pitch),
              )
            if (options.length) {
              used.push(options[0])
              members.push(note)
            } else break
          }
          if (members.length !== ordered.length) continue
        }
        const span = Math.max(...used) - first
        if (mode === 'beginner' && span > 12) continue
        const anchor = previous ?? chord.pitches
        const motion = used.reduce(
          (sum, p) => sum + Math.min(...anchor.map((a) => Math.abs(a - p))),
          0,
        )
        candidates.push({
          pitches: used,
          notes: members,
          score:
            motion +
            Math.abs((first + pitches.at(-1)!) / 2 - center) * 0.5 +
            span * (mode === 'beginner' ? 1.3 : 0.1),
        })
      }
    }
    const best = candidates.sort((a, b) => a.score - b.score)[0]
    if (!best) continue
    previous = best.pitches
    for (const note of ordered) replacements.set(note, undefined)
    best.notes.forEach((note, i) =>
      replacements.set(note, { ...note, pitch: best.pitches[i] }),
    )
  }
  return {
    notes: notes.flatMap((note) =>
      replacements.has(note)
        ? replacements.get(note)
          ? [replacements.get(note)!]
          : []
        : [note],
    ),
    removed: [...replacements.values()].filter((n) => !n).length,
    respaced: [...replacements].filter(
      ([original, next]) => next && next.pitch !== original.pitch,
    ).length,
  }
}

// A small dynamic program chooses comfortable one-hand transitions for an
// unambiguous, monophonic right-hand line. Polyphonic parts use chord guides.
export function fingerMelody(notes: Note[]) {
  if (
    notes.length < 2 ||
    notes.some(
      (note, i) =>
        i > 0 && notes[i - 1].start + notes[i - 1].duration > note.start,
    )
  )
    return notes
  const fingers = [1, 2, 3, 4, 5]
  const keyCost = (pitch: number, finger: number) =>
    black(pitch) && (finger === 1 || finger === 5) ? 2 : 0
  let cost = fingers.map(
    (finger) => keyCost(notes[0].pitch, finger) + Math.abs(finger - 2) * 0.2,
  )
  const predecessors: number[][] = []
  for (let i = 1; i < notes.length; i++) {
    const previous = notes[i - 1],
      current = notes[i]
    const gap = current.pitch - previous.pitch
    const pause = current.start - previous.start - previous.duration >= 240
    const choices = fingers.map((finger) => {
      let best = Infinity,
        choice = 0
      fingers.forEach((from, index) => {
        const motion = finger - from
        const cross = gap !== 0 && Math.sign(gap) !== Math.sign(motion)
        const transition = pause
          ? 0.2
          : gap === 0
            ? motion === 0
              ? 0
              : 1.3
            : Math.abs(Math.abs(gap) - Math.abs(motion) * 2) * 0.45 +
              (cross ? (finger === 1 || from === 1 ? 1.1 : 2.8) : 0)
        const next = cost[index] + transition + keyCost(current.pitch, finger)
        if (next < best) {
          best = next
          choice = index
        }
      })
      return { best, choice }
    })
    cost = choices.map((option) => option.best)
    predecessors.push(choices.map((option) => option.choice))
  }
  let current = cost.indexOf(Math.min(...cost))
  const result = [...notes]
  for (let i = notes.length - 1; i >= 0; i--) {
    result[i] = { ...notes[i], finger: fingers[current] }
    current = predecessors[i - 1]?.[current] ?? 0
  }
  return result
}
