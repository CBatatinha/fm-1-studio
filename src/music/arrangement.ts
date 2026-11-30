import { ticksPerBar, type Song, type Chord, type Voice } from '../schemas/song'

export type Event = {
  start: number
  duration: number
  velocity: number
  track: string
  role: string
  pitch?: number
  voice?: Voice
  finger?: number
}
export function swungTick(tick: number, swing: number, limit: number) {
  return Math.min(
    limit - 1,
    tick + (tick % 240 === 120 ? Math.round(swing * 0.6) : 0),
  )
}

export function arrangement(song: Song) {
  const bar = ticksPerBar(song.timeSignature)
  let length = 0
  const sections = song.sections.map((section) => {
    const start = length
    length += section.bars * bar
    return { ...section, start, end: length }
  })
  const events: Event[] = []
  const chords: (Chord & { track: string })[] = []
  const sectionIndex = new Map(sections.map((section) => [section.id, section]))
  const trackIndex = new Map(song.tracks.map((track) => [track.id, track]))
  const patternIndex = new Map(
    song.patterns.map((pattern) => [pattern.id, pattern]),
  )
  const clips = song.clips.flatMap((clip) => {
    const section = sectionIndex.get(clip.sectionId)
    const track = trackIndex.get(clip.trackId)
    const pattern = patternIndex.get(clip.patternId)
    if (!section || !track || !pattern) return []
    const start = section.start + clip.start
    const shared = { track: track.id, role: track.role }
    pattern.notes.forEach((note) =>
      events.push({ ...note, ...shared, start: start + note.start }),
    )
    pattern.hits.forEach((hit) =>
      events.push({
        ...hit,
        ...shared,
        start: start + swungTick(hit.start, pattern.swing ?? 0, pattern.length),
        duration: 120,
      }),
    )
    pattern.chords.forEach((chord) => {
      chords.push({ ...chord, track: track.id, start: start + chord.start })
      if (!pattern.notes.length)
        chord.pitches.forEach((pitch) =>
          events.push({
            ...shared,
            start: start + chord.start,
            duration: chord.duration,
            pitch,
            velocity: 0.66,
          }),
        )
    })
    return [{ ...clip, pattern, track, start }]
  })
  return {
    bar,
    length,
    sections,
    clips,
    events: events.sort((a, b) => a.start - b.start),
    chords: chords.sort((a, b) => a.start - b.start),
  }
}

export function wrapTick(tick: number, start: number, end: number) {
  return tick < end ? tick : start + ((tick - end) % (end - start))
}
