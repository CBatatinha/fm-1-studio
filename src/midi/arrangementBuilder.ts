import { songSchema, type Pattern, type Song } from '../schemas/song'
import {
  channelColors,
  channelNames,
  type Channel,
  type MidiSource,
  type Plan,
} from './types'
import { timing } from './timing'
import { drumVoice } from './tracks'
import { adaptChords, fingerMelody, recognizeChords } from './chords'
import { fitPhrases, simplify } from './practice'
import { learningSections } from './sections'

type Note = Pattern['notes'][number]
type Hit = Pattern['hits'][number]
type Block = {
  sectionId: string
  start: number
  offset: number
  length: number
}
const slug = (value: string) =>
  value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{Mark}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
export function songId(artist: string, title: string) {
  const text = [artist.trim(), title.trim()].filter(Boolean).join(' ')
  let hash = 0
  for (const char of text)
    hash = (Math.imul(hash, 31) + char.codePointAt(0)!) >>> 0
  return slug(text) || `midi-${hash.toString(36)}`
}
export const clipKey = (clip: Song['clips'][number]) =>
  `${clip.sectionId}:${clip.trackId}:${clip.start}`

function layout(
  source: MidiSource,
  plan: Plan,
  bars: number,
  bar: number,
  convert: (tick: number) => number,
) {
  const warnings: string[] = []
  const markers = new Map<number, string>()
  let rounded = 0
  for (const marker of source.markers) {
    const tick = convert(marker.tick)
    const at = Math.round(tick / bar)
    if (at < 0 || at >= bars) continue
    if (tick !== at * bar) rounded++
    const previous = markers.get(at)
    markers.set(at, previous ? previous + ' / ' + marker.value : marker.value)
  }
  if (rounded)
    warnings.push(
      `${rounded} marker positions were rounded to bar boundaries. Notes kept their own timing.`,
    )
  const hasMarkers = markers.size > 0
  const groupBars = hasMarkers
    ? 128
    : Math.min(
        128,
        Math.ceil(Math.max(plan.blockBars, bars / 64) / plan.blockBars) *
          plan.blockBars,
      )
  const cuts = [
    0,
    ...[...markers.keys()].filter((n) => n > 0).sort((a, b) => a - b),
    bars,
  ]
  const all: number[] = []
  const buildCuts = (ranges: number[]) => {
    all.length = 0
    for (let i = 0; i < ranges.length - 1; i++)
      for (let n = ranges[i]; n < ranges[i + 1]; n += groupBars) all.push(n)
  }
  buildCuts(cuts)
  if (all.length > 64) {
    buildCuts([0, bars])
    warnings.push(
      'The source has too many marked sections for version 1. Audio is retained in longer sections, with markers listed in Analyze.',
    )
  } else if (!hasMarkers && groupBars > plan.blockBars) {
    warnings.push(
      'Practice blocks are grouped into longer sections to fit the version-1 section limit.',
    )
  }
  const sections: Song['sections'] = []
  const blocks: Block[] = []
  all.forEach((start, i) => {
    const end = all[i + 1] ?? bars
    const id = `section-${i + 1}`
    sections.push({
      id,
      name:
        plan.sectionNames[id]?.trim() ||
        markers.get(start) ||
        (plan.structure === 'learning'
          ? `Bars ${start + 1}–${end}`
          : `Practice block ${i + 1}`),
      bars: end - start,
    })
    for (let n = start; n < end; n += plan.blockBars)
      blocks.push({
        sectionId: id,
        start: n * bar,
        offset: (n - start) * bar,
        length: Math.min(plan.blockBars, end - n) * bar,
      })
  })
  return { sections, blocks, warnings }
}

export function buildArrangement(source: MidiSource, plan: Plan) {
  const clock = timing(source, plan)
  const warnings = [...source.warnings, ...clock.warnings]
  const errors = [...clock.errors]
  const report = {
    sourceTracks: source.trackCount,
    sourceParts: source.tracks.length,
    originalNotes: source.tracks.reduce((sum, t) => sum + t.notes.length, 0),
    retainedNotes: 0,
    excludedNotes: 0,
    duplicateNotes: 0,
    splitSegments: 0,
    outsideRange: 0,
    drumHits: 0,
    quantizedNotes: 0,
    octaveNotes: 0,
    simplifiedNotes: 0,
    respacedNotes: 0,
    chordGroups: 0,
    melodyFingerings: 0,
    uniquePatterns: 0,
    repeatInstances: 0,
  }
  const changes: string[] = []
  if (!plan.title.trim() || !plan.artist.trim())
    errors.push('Enter a song title and artist.')
  if (
    !Number.isInteger(plan.low) ||
    !Number.isInteger(plan.high) ||
    plan.low < 0 ||
    plan.high > 127 ||
    plan.low > plan.high
  )
    errors.push('Choose a valid keyboard range from MIDI 0 through 127.')
  const bpm = clock.bpm
  const bar = clock.bar
  const bars = Math.max(1, Math.ceil(clock.tick(source.end) / bar))
  if (bars > 8192 || !Number.isSafeInteger(bars))
    errors.push(
      'This arrangement exceeds the version-1 limit of 8,192 bars. Export a shorter source segment.',
    )
  if (
    !errors.length &&
    !plan.mappings.some((m) => m.channel !== 'exclude' && m.notes.length)
  )
    errors.push('Assign at least one part to an FM-1 channel.')
  if (errors.length)
    return {
      song: undefined,
      warnings,
      errors,
      report,
      changes,
      clipKeys: [] as string[],
    }
  const quantize = (tick: number) =>
    plan.quantize ? Math.round(tick / plan.quantize) * plan.quantize : tick
  const notesByChannel = new Map<Channel, Note[]>()
  const hitsByChannel = new Map<Channel, Hit[]>()
  const exactKeys = new Set<string>()
  const drumPitches = new Set<number>()
  let requiredEnd = clock.tick(source.end)

  for (const row of plan.mappings) {
    if (row.channel === 'exclude') {
      report.excludedNotes += row.notes.length
      changes.push(`Excluded ${row.label} (${row.notes.length} events).`)
      continue
    }
    const slot = row.channel
    if (row.inferredVoice) changes.push(`Inferred voice: ${row.label}.`)
    const isDrum = plan.channelRoles[slot] === 'Drums'
    if (isDrum !== row.percussion)
      changes.push(
        `${row.label} uses ${isDrum ? 'GM drum mapping' : 'pitched playback'} by channel assignment.`,
      )
    const notes = notesByChannel.get(slot) ?? []
    const hits = hitsByChannel.get(slot) ?? []
    notesByChannel.set(slot, notes)
    hitsByChannel.set(slot, hits)
    for (const note of row.notes) {
      const start = quantize(clock.tick(note.start))
      const end = Math.max(start + 1, quantize(clock.tick(note.end)))
      const key = `${slot}:${note.pitch + (isDrum ? 0 : row.octaves * 12)}:${start}:${isDrum ? 0 : end}`
      if (plan.deduplicate && exactKeys.has(key)) {
        report.duplicateNotes++
        continue
      }
      exactKeys.add(key)
      if (
        start !== clock.tick(note.start) ||
        end !== Math.max(clock.tick(note.start) + 1, clock.tick(note.end))
      )
        report.quantizedNotes++
      if (isDrum) {
        drumPitches.add(note.pitch)
        hits.push({
          voice: drumVoice(note.pitch, plan.drumOverrides),
          start,
          velocity: note.velocity,
        })
        report.drumHits++
        requiredEnd = Math.max(requiredEnd, start + 1)
      } else {
        const pitch = note.pitch + row.octaves * 12
        if (pitch < 0 || pitch > 127) {
          if (
            !errors.includes(
              'An octave adjustment creates pitches outside MIDI 0–127.',
            )
          )
            errors.push(
              'An octave adjustment creates pitches outside MIDI 0–127.',
            )
          continue
        }
        if (row.octaves) report.octaveNotes++
        notes.push({
          pitch,
          start,
          duration: end - start,
          velocity: note.velocity,
        })
        requiredEnd = Math.max(requiredEnd, end)
      }
      report.retainedNotes++
    }
  }
  const songBars = Math.max(bars, Math.ceil(requiredEnd / bar))
  if (songBars > 8192)
    errors.push(
      'The selected timing moves events beyond the version-1 bar limit.',
    )
  if (errors.length)
    return {
      song: undefined,
      warnings,
      errors,
      report,
      changes,
      clipKeys: [] as string[],
    }
  if (drumPitches.size)
    changes.push(
      `Mapped ${drumPitches.size} source drum pitches to studio voices. Drum gate lengths are unavailable in version 1.`,
    )
  if (report.quantizedNotes)
    changes.push(
      `Quantized ${report.quantizedNotes} events on a ${plan.quantize}-tick grid.`,
    )
  if (report.duplicateNotes)
    changes.push(
      `Removed ${report.duplicateNotes} events sharing destination, pitch and timing.`,
    )
  const {
    sections,
    blocks,
    warnings: layoutWarnings,
  } = layout(source, plan, songBars, bar, clock.tick)
  warnings.push(...layoutWarnings)
  const findBlock = (tick: number) => {
    let low = 0,
      high = blocks.length
    while (high - low > 1) {
      const middle = (low + high) >> 1
      if (blocks[middle].start <= tick) low = middle
      else high = middle
    }
    return low
  }
  const patterns: Pattern[] = []
  const clips: Song['clips'] = []
  const tracks: Song['tracks'] = []
  const signatures = new Map<string, Pattern>()
  const counts = new Map<Channel, number>()
  const grid = 1920 / plan.division
  for (const [slot, sourceNotes] of [...notesByChannel].sort(
    (a, b) => a[0] - b[0],
  )) {
    const role = plan.channelRoles[slot]
    const name = plan.channelLabels[slot].trim() || channelNames[slot]
    let notes = sourceNotes
    if (plan.mode === 'beginner') {
      notes = simplify(notes, plan)
      report.simplifiedNotes += sourceNotes.length - notes.length
    }
    if (role === 'Chords' && plan.voicing !== 'original') {
      const adapted = adaptChords(
        notes,
        plan.voicing,
        plan.chordTolerance,
        plan.key,
        plan.low,
        plan.high,
      )
      notes = adapted.notes
      report.simplifiedNotes += adapted.removed
      report.respacedNotes += adapted.respaced
    }
    if (plan.mode !== 'original') {
      const fit = fitPhrases(notes, plan.low, plan.high)
      notes = fit.notes
      report.octaveNotes += fit.moved
    }
    report.outsideRange += notes.filter(
      (note) => note.pitch < plan.low || note.pitch > plan.high,
    ).length
    const hits = hitsByChannel.get(slot)!
    if (!notes.length && !hits.length) continue
    const trackId = `fm-${slot + 1}`
    const members = plan.mappings.filter(
      (m) => m.channel === slot && m.notes.length,
    )
    if (members.length > 1)
      changes.push(
        `Merged ${members.map((m) => m.label).join(', ')} on channel ${slot + 1}.`,
      )
    const suggestionBars = Math.min(
      plan.blockBars,
      Math.max(1, Math.floor((plan.stepLimit * grid) / bar)),
    )
    const steps = Math.ceil((suggestionBars * bar) / grid)
    const offGrid =
      notes.some((note) => note.start % grid || note.duration % grid) ||
      hits.some((hit) => hit.start % grid)
    if (offGrid || steps > plan.stepLimit)
      warnings.push(
        `Channel ${slot + 1} needs a finer grid, a shorter loop or live recording to preserve detail under your ${plan.stepLimit}-step setting.`,
      )
    tracks.push({
      id: trackId,
      name,
      role,
      color: channelColors[slot],
      sound: plan.sounds[slot]?.trim() || undefined,
      octave: notes.length
        ? Math.floor(
            notes.map((n) => n.pitch).sort((a, b) => a - b)[notes.length >> 1] /
              12,
          ) - 1
        : undefined,
      loopBars: suggestionBars,
      quantization: plan.quantize ? `${plan.quantize} ticks` : 'Off',
      recording: `${role === 'Drums' ? 'Program the percussion hits' : 'Practice and record the written pitches'} at ${Math.round(bpm * 100) / 100} BPM. Build drums and bass first when present, then chords, lead and extra. Record layers in separate passes when they are difficult to play together.`,
      sloop: `Suggested loop: ${suggestionBars} bar(s), 1/${plan.division} grid, ${steps} steps. ${offGrid ? 'Use live recording or a finer grid for off-grid events.' : 'Step sequencing is an option.'} Confirm available divisions and step limits on your firmware.`,
    })
    const notesAt = new Map<number, Note[]>()
    const hitsAt = new Map<number, Hit[]>()
    for (const note of notes) {
      let blockIndex = findBlock(note.start)
      const end = note.start + note.duration
      while (blockIndex < blocks.length && blocks[blockIndex].start < end) {
        const block = blocks[blockIndex]
        const start = Math.max(note.start, block.start)
        const duration = Math.min(end, block.start + block.length) - start
        const list = notesAt.get(blockIndex) ?? []
        list.push({ ...note, start: start - block.start, duration })
        notesAt.set(blockIndex, list)
        if (start !== note.start) report.splitSegments++
        blockIndex++
      }
    }
    for (const hit of hits) {
      const i = findBlock(hit.start)
      const list = hitsAt.get(i) ?? []
      list.push({ ...hit, start: hit.start - blocks[i].start })
      hitsAt.set(i, list)
    }
    const occupied = [...new Set([...notesAt.keys(), ...hitsAt.keys()])].sort(
      (a, b) => a - b,
    )
    for (const index of occupied) {
      const block = blocks[index]
      const rawNotes = (notesAt.get(index) ?? []).sort(
        (a, b) =>
          a.start - b.start ||
          a.pitch - b.pitch ||
          a.duration - b.duration ||
          a.velocity - b.velocity,
      )
      const notes = role === 'Lead' ? fingerMelody(rawNotes) : rawNotes
      report.melodyFingerings += notes.filter(
        (note) => note.finger !== undefined,
      ).length
      const hits = (hitsAt.get(index) ?? []).sort(
        (a, b) =>
          a.start - b.start ||
          a.voice.localeCompare(b.voice) ||
          a.velocity - b.velocity,
      )
      const signature = JSON.stringify([slot, block.length, notes, hits])
      let pattern = signatures.get(signature)
      if (!pattern) {
        const number = (counts.get(slot) ?? 0) + 1
        counts.set(slot, number)
        const chords =
          role === 'Chords'
            ? recognizeChords(notes, plan.chordTolerance, plan.key).map(
                (group) => group.chord,
              )
            : []
        pattern = {
          id: `${trackId}-pattern-${number}`,
          name: `${name} ${number}`,
          length: block.length,
          notes,
          hits,
          chords,
        }
        signatures.set(signature, pattern)
        patterns.push(pattern)
      }
      report.chordGroups += pattern.chords.length
      clips.push({
        trackId,
        patternId: pattern.id,
        sectionId: block.sectionId,
        start: block.offset,
      })
    }
  }
  if (!clips.length)
    errors.push('There are no playable clips after conversion.')
  if (report.splitSegments)
    warnings.push(
      `Split sustained notes at ${report.splitSegments} pattern boundaries. Version 1 retriggers these continuations.`,
    )
  report.retainedNotes -= report.simplifiedNotes
  if (report.octaveNotes)
    changes.push(
      `Shifted ${report.octaveNotes} pitched events by whole octaves, counting manual and phrase adjustments.`,
    )
  if (report.simplifiedNotes)
    changes.push(
      `Removed ${report.simplifiedNotes} events through the selected simplification settings.`,
    )
  if (report.respacedNotes)
    changes.push(
      `Revoiced ${report.respacedNotes} chord events using only existing pitch classes.`,
    )
  if (report.outsideRange)
    warnings.push(
      `${report.outsideRange} pitched events fall outside the selected keyboard range. Switch octaves or review Keyboard fit.`,
    )
  if (report.chordGroups)
    changes.push(
      `Inferred ${report.chordGroups} chord labels from overlapping notes. MIDI notes carry playback; chord groups are learning annotations.`,
    )
  if (report.melodyFingerings)
    changes.push(
      `Suggested right-hand fingering for ${report.melodyFingerings} notes in monophonic lead phrases.`,
    )
  if (plan.structure === 'learning' && !source.markers.length) {
    const detected = learningSections(
      sections,
      clips,
      patterns,
      plan.sectionNames,
      bar,
    )
    sections.splice(0, sections.length, ...detected)
    changes.push(
      'Inferred learning sections from recurring note shapes and changes in density across the channel mix. Section names are suggestions.',
    )
  }
  report.uniquePatterns = patterns.length
  report.repeatInstances = clips.length - patterns.length
  const clipKeys = clips.map(clipKey)
  const moved = clips.filter((clip, i) => {
    const edit = plan.clipEdits[clipKeys[i]]
    return (
      edit && (edit.sectionId !== clip.sectionId || edit.start !== clip.start)
    )
  }).length
  if (moved) changes.push(`Moved ${moved} clips during review.`)
  const song: Song = {
    version: 1,
    id: songId(plan.artist, plan.title),
    title: plan.title,
    artist: plan.artist,
    genre: plan.genre.trim() || undefined,
    folder: plan.folder.trim() || undefined,
    bpm,
    key: plan.key.trim() || 'Unknown',
    timeSignature: plan.meter,
    difficulty: plan.mode === 'beginner' ? 'Beginner' : 'Intermediate',
    verification: 'partial',
    uncertainty: [
      'Imported MIDI. Source transcription accuracy is unverified. Channel roles and recording guidance are suggestions.',
      ...warnings,
      ...changes,
    ].join(' '),
    sources: [
      {
        title: source.filename,
        notes: `MIDI format ${source.format}. ${source.ppq ? `${source.ppq} PPQ` : 'SMPTE timecode'}.`,
      },
    ],
    sections,
    tracks,
    patterns,
    clips: clips.map((clip) => ({ ...clip, ...plan.clipEdits[clipKey(clip)] })),
  }
  if (tracks.length > 5) errors.push('Choose no more than five channels.')
  const parsed = songSchema.safeParse(song)
  if (!parsed.success)
    errors.push(
      ...parsed.error.issues
        .slice(0, 20)
        .map((issue) => `${issue.path.join(' › ')}: ${issue.message}`),
    )
  return {
    song: parsed.success && !errors.length ? parsed.data : undefined,
    warnings,
    errors,
    report,
    changes,
    clipKeys,
  }
}
export type Conversion = ReturnType<typeof buildArrangement>
