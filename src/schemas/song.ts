import { z } from 'zod'

const label = z.string().trim().min(1)
const id = label.regex(
  /^[a-zA-Z0-9_-]+$/,
  'Use letters, numbers, underscores or hyphens',
)
const tick = z.number().int().min(0)
const duration = tick.min(1)
const midi = tick.max(127)
const velocity = z.number().min(0).max(1)
const finger = tick.min(1).max(5)

export const voices = [
  'Kick',
  'Snare',
  'Clap',
  'Closed hat',
  'Open hat',
  'Percussion',
] as const
export const roles = ['Chords', 'Bass', 'Arpeggio', 'Lead', 'Drums'] as const
export const noteSchema = z.object({
  pitch: midi,
  start: tick,
  duration,
  velocity,
  finger: finger.optional(),
  tie: id.optional(),
})
export const chordSchema = z.object({
  symbol: label,
  root: tick.max(11),
  pitches: z.array(midi).min(1),
  start: tick,
  duration,
  inversion: tick.optional(),
  fingering: z.array(finger).optional(),
  explanation: z.string().optional(),
})
export const hitSchema = z.object({
  voice: z.enum(voices),
  gate: duration.optional(),
  start: tick,
  velocity,
})
export const patternSchema = z.object({
  id,
  name: label,
  length: duration,
  swing: tick.max(100).optional(),
  notes: z.array(noteSchema),
  hits: z.array(hitSchema),
  chords: z.array(chordSchema),
})
export const songShape = z.object({
  version: z.literal(1),
  id,
  title: label,
  artist: label,
  genre: label.max(80).optional(),
  folder: label.max(80).optional(),
  album: z.string().optional(),
  year: tick.min(1).max(9999).optional(),
  bpm: z.number().min(30).max(300),
  key: z.string(),
  timeSignature: z.tuple([
    tick.min(1).max(16),
    z.union([z.literal(2), z.literal(4), z.literal(8), z.literal(16)]),
  ]),
  difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']),
  verification: z.enum(['original', 'verified', 'draft', 'partial']),
  sources: z.array(
    z.object({
      title: label,
      url: z.url().optional(),
      notes: z.string().optional(),
    }),
  ),
  uncertainty: z.string().optional(),
  artwork: z.string().optional(),
  sections: z
    .array(z.object({ id, name: label, bars: tick.min(1).max(128) }))
    .max(64),
  tracks: z.array(
    z.object({
      id,
      name: label,
      role: z.enum(roles),
      color: z.string().regex(/^#[a-fA-F0-9]{6}$/),
      preset: z.string().optional(),
      alternatePreset: z.string().optional(),
      sound: z.string().optional(),
      octave: z.number().int().min(-1).max(9).optional(),
      loopBars: duration.optional(),
      quantization: z.string().optional(),
      recording: z.string().optional(),
      sloop: z.string().optional(),
    }),
  ),
  patterns: z.array(patternSchema),
  clips: z.array(
    z.object({ trackId: id, patternId: id, sectionId: id, start: tick }),
  ),
})

export const ticksPerBar = (signature: readonly [number, number]) =>
  (signature[0] * 1920) / signature[1]
export const songSchema = songShape.superRefine((song, ctx) => {
  const issue = (path: PropertyKey[], message: string) =>
    ctx.addIssue({ code: 'custom', path, message })
  for (const field of ['tracks', 'patterns', 'sections'] as const) {
    const seen = new Set<string>()
    song[field].forEach((item, i) => {
      if (seen.has(item.id))
        issue([field, i, 'id'], 'ID already used in this list')
      seen.add(item.id)
    })
  }
  song.patterns.forEach((pattern, i) => {
    for (const field of ['notes', 'chords', 'hits'] as const) {
      pattern[field].forEach((event, j) => {
        const end = event.start + ('duration' in event ? event.duration : 1)
        if (end > pattern.length)
          issue(['patterns', i, field, j], 'Event extends beyond its pattern')
      })
    }
    pattern.chords.forEach((chord, j) => {
      if (chord.fingering && chord.fingering.length !== chord.pitches.length)
        issue(
          ['patterns', i, 'chords', j, 'fingering'],
          'Use one finger number per pitch',
        )
    })
  })
  const patterns = new Map(
    song.patterns.map((pattern) => [pattern.id, pattern]),
  )
  const sections = new Map(
    song.sections.map((section) => [section.id, section]),
  )
  const trackIds = new Set(song.tracks.map((track) => track.id))
  song.clips.forEach((clip, i) => {
    const pattern = patterns.get(clip.patternId)
    const section = sections.get(clip.sectionId)
    if (!trackIds.has(clip.trackId))
      issue(['clips', i, 'trackId'], 'Choose an existing track')
    if (!pattern) issue(['clips', i, 'patternId'], 'Choose an existing pattern')
    if (!section) issue(['clips', i, 'sectionId'], 'Choose an existing section')
    if (
      pattern &&
      section &&
      clip.start + pattern.length >
        section.bars * ticksPerBar(song.timeSignature)
    )
      issue(['clips', i], 'Clip extends beyond its section')
  })
})
export type Song = z.infer<typeof songSchema>
export type Pattern = z.infer<typeof patternSchema>
export type Chord = z.infer<typeof chordSchema>
export type Voice = (typeof voices)[number]
export const archiveSchema = z
  .object({
    version: z.literal(1),
    songs: z.array(songSchema).min(1),
    progress: z
      .record(
        z.string(),
        z.object({
          favorite: z.boolean(),
          practiced: z.array(z.string()),
          produced: z.array(z.string()).optional(),
          last: tick.optional(),
        }),
      )
      .optional(),
  })
  .superRefine((archive, ctx) => {
    const seen = new Set<string>()
    archive.songs.forEach((song, i) => {
      if (seen.has(song.id))
        ctx.addIssue({
          code: 'custom',
          path: ['songs', i, 'id'],
          message: 'Duplicate song ID in archive',
        })
      seen.add(song.id)
    })
  })
export type Progress = NonNullable<z.infer<typeof archiveSchema>['progress']>
