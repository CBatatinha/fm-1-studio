import type { Pattern } from '../schemas/song'
import type { Plan } from './types'

type Note = Pattern['notes'][number]
export function fitPhrases(notes: readonly Note[], low: number, high: number) {
  const ordered = [...notes].sort(
    (a, b) => a.start - b.start || a.pitch - b.pitch,
  )
  const phrases: Note[][] = []
  let end = -Infinity
  for (const note of ordered) {
    if (!phrases.length || note.start - end >= 240) phrases.push([])
    phrases.at(-1)!.push(note)
    end = Math.max(end, note.start + note.duration)
  }
  let moved = 0
  const result = phrases.flatMap((phrase) => {
    let minimum = 127,
      maximum = 0
    for (const note of phrase) {
      minimum = Math.min(minimum, note.pitch)
      maximum = Math.max(maximum, note.pitch)
    }
    const first = Math.ceil((low - minimum) / 12),
      last = Math.floor((high - maximum) / 12)
    if (first > last) return phrase
    const offset = Math.max(first, Math.min(last, 0)) * 12
    if (!offset) return phrase
    moved += phrase.length
    return phrase.map((note) => ({ ...note, pitch: note.pitch + offset }))
  })
  return { notes: result, moved }
}
export function simplify(notes: readonly Note[], plan: Plan) {
  const ordered = [...notes].sort(
    (a, b) => a.start - b.start || a.duration - b.duration || a.pitch - b.pitch,
  )
  const seen = new Set<string>()
  return ordered.filter((note, i) => {
    if (plan.removeOctaves) {
      const key = `${note.start}:${note.duration}:${note.pitch % 12}`
      if (seen.has(key)) return false
      seen.add(key)
    }
    if (plan.removeOrnaments && note.duration <= 60) {
      const next = ordered[i + 1],
        previous = ordered[i - 1]
      if (
        next &&
        previous &&
        previous.start + previous.duration <= note.start &&
        next.start >= note.start + note.duration &&
        next.start - note.start <= 120 &&
        Math.abs(note.pitch - next.pitch) <= 2 &&
        Math.abs(note.pitch - previous.pitch) <= 2
      )
        return false
    }
    return true
  })
}
