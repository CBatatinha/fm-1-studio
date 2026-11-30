import { parseMidi } from 'midi-file'
import type { MidiNote, MidiSource, SourceTrack, Timed } from './types'

const families = [
  'Piano',
  'Chromatic percussion',
  'Organ',
  'Guitar',
  'Bass',
  'Strings',
  'Ensemble',
  'Brass',
  'Reed',
  'Pipe',
  'Synth lead',
  'Synth pad',
  'Synth effects',
  'Ethnic',
  'Percussive',
  'Sound effects',
]
const names: Record<number, string> = {
  0: 'Acoustic grand piano',
  4: 'Electric piano',
  5: 'FM electric piano',
  9: 'Glockenspiel',
  11: 'Vibraphone',
  12: 'Marimba',
  16: 'Drawbar organ',
  17: 'Percussive organ',
  26: 'Clean electric guitar',
  32: 'Acoustic bass',
  33: 'Fingered electric bass',
  38: 'Synth bass 1',
  39: 'Synth bass 2',
  48: 'Strings',
  52: 'Choir',
  73: 'Flute',
  80: 'Square lead',
  81: 'Sawtooth lead',
  88: 'New age pad',
}
export const programName = (program: number) =>
  names[program] ?? families[program >> 3] ?? 'Unknown program'

const majorKeys = [
  'C♭',
  'G♭',
  'D♭',
  'A♭',
  'E♭',
  'B♭',
  'F',
  'C',
  'G',
  'D',
  'A',
  'E',
  'B',
  'F♯',
  'C♯',
]
const minorKeys = [
  'A♭',
  'E♭',
  'B♭',
  'F',
  'C',
  'G',
  'D',
  'A',
  'E',
  'B',
  'F♯',
  'C♯',
  'G♯',
  'D♯',
  'A♯',
]
type OpenNote = Omit<MidiNote, 'end' | 'release'>
type TrackData = {
  notes: MidiNote[]
  programs: Timed<number>[]
  active: Map<number, { notes: OpenNote[]; next: number }>
  pedal: boolean
  sustained: (OpenNote & { release: number })[]
}
const mappingDefaults = { bpm: 120, meter: [4, 4] as const }
export const initialTempo = (source: MidiSource) =>
  source.tempos.findLast((e) => e.tick === 0)?.value ?? mappingDefaults.bpm
export const initialMeter = (source: MidiSource) =>
  source.meters.findLast((e) => e.tick === 0)?.value ?? mappingDefaults.meter

function checkContainer(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const text = (offset: number) =>
    String.fromCharCode(...bytes.subarray(offset, offset + 4))
  if (bytes.length < 14 || text(0) !== 'MThd')
    throw new Error('Choose a Standard MIDI file (.mid or .midi).')
  const headerSize = view.getUint32(4)
  if (headerSize < 6 || headerSize > bytes.length - 8)
    throw new Error('The MIDI header is incomplete.')
  const tracks = view.getUint16(10)
  if (!tracks) throw new Error('This MIDI file has no tracks.')
  // midi-file expects standard chunks in order. Strip optional unknown chunks.
  const chunks = [bytes.subarray(0, headerSize + 8)]
  let offset = headerSize + 8
  for (let count = 0; count < tracks; ) {
    if (offset + 8 > bytes.length)
      throw new Error('The MIDI track data is incomplete.')
    const length = view.getUint32(offset + 4)
    const end = offset + 8 + length
    if (end > bytes.length) throw new Error('A MIDI track ends unexpectedly.')
    if (text(offset) === 'MTrk') {
      chunks.push(bytes.subarray(offset, end))
      count++
    }
    offset = end
  }
  if (chunks.reduce((sum, chunk) => sum + chunk.length, 0) === offset)
    return bytes.subarray(0, offset)
  const standard = new Uint8Array(
    chunks.reduce((sum, chunk) => sum + chunk.length, 0),
  )
  offset = 0
  for (const chunk of chunks) {
    standard.set(chunk, offset)
    offset += chunk.length
  }
  return standard
}

export function parseSource(
  bytes: Uint8Array,
  filename: string,
  requestedSequence?: number,
): MidiSource {
  const input = checkContainer(bytes)
  let data: ReturnType<typeof parseMidi>
  try {
    data = parseMidi(input)
  } catch {
    throw new Error(
      'Could not read the MIDI events. Try opening and re-exporting the file in your sequencer.',
    )
  }
  const {
    format,
    ticksPerBeat: ppq,
    framesPerSecond,
    ticksPerFrame,
  } = data.header
  if (
    ![0, 1, 2].includes(format) ||
    (!ppq && !(framesPerSecond && ticksPerFrame))
  )
    throw new Error('This MIDI file has an invalid format or timing division.')
  const sequence =
    requestedSequence ??
    (format === 2
      ? data.tracks.findIndex((track) =>
          track.some((event) => event.type === 'noteOn' && event.velocity > 0),
        )
      : 0)
  if (format === 2 && !data.tracks[sequence])
    throw new Error('Choose an available MIDI sequence.')
  const tracks: SourceTrack[] = []
  const tempos: Timed<number>[] = []
  const meters: Timed<readonly [number, number]>[] = []
  const keys: Timed<string>[] = []
  const markers: Timed<string>[] = []
  const ignored = new Map<string, number>()
  const warnings: string[] = []
  let end = 0
  let inferredEnds = 0
  let unmatched = 0
  let sustainExtensions = 0
  const releasePedal = (track: TrackData, tick: number) => {
    for (const note of track.sustained) {
      if (tick > note.release) sustainExtensions++
      track.notes.push({ ...note, end: Math.max(note.start + 1, tick) })
    }
    track.sustained = []
  }
  let title = ''
  const ignore = (name: string) =>
    ignored.set(name, (ignored.get(name) ?? 0) + 1)

  data.tracks.forEach((events, index) => {
    if (format === 2 && index !== sequence) return
    const channels = new Map<number, TrackData>()
    let tick = 0
    let trackName = ''
    let instrument = ''
    for (const event of events) {
      tick += event.deltaTime
      if (!Number.isSafeInteger(tick) || tick < 0)
        throw new Error('A MIDI event has invalid timing.')
      if (event.type === 'endOfTrack') break
      if (event.type === 'trackName') trackName ||= event.text.trim()
      else if (event.type === 'instrumentName') instrument ||= event.text.trim()
      else if (event.type === 'setTempo' && event.microsecondsPerBeat > 0)
        tempos.push({ tick, value: 60_000_000 / event.microsecondsPerBeat })
      else if (event.type === 'timeSignature')
        meters.push({ tick, value: [event.numerator, event.denominator] })
      else if (event.type === 'keySignature') {
        const key = (event.scale ? minorKeys : majorKeys)[event.key + 7]
        if (key)
          keys.push({ tick, value: key + (event.scale ? ' minor' : ' major') })
      } else if (
        (event.type === 'marker' || event.type === 'cuePoint') &&
        event.text.trim()
      ) {
        markers.push({ tick, value: event.text.trim() })
      } else if (
        event.type === 'programChange' ||
        event.type === 'noteOn' ||
        event.type === 'noteOff' ||
        (event.type === 'controller' &&
          event.controllerType === 64 &&
          event.channel !== 9)
      ) {
        let track = channels.get(event.channel)
        if (!track) {
          track = {
            notes: [],
            programs: [],
            active: new Map(),
            pedal: false,
            sustained: [],
          }
          channels.set(event.channel, track)
        }
        if (event.type === 'controller') {
          track.pedal = event.value >= 64
          if (!track.pedal) releasePedal(track, tick)
          continue
        }
        if (event.type === 'programChange') {
          track.programs.push({ tick, value: event.programNumber })
          continue
        }
        if (event.noteNumber > 127 || event.velocity > 127)
          throw new Error('A MIDI note has an invalid pitch or velocity.')
        const pitch = event.noteNumber
        const queue = track.active.get(pitch) ?? { notes: [], next: 0 }
        if (event.type === 'noteOn' && event.velocity > 0) {
          queue.notes.push({
            pitch,
            start: tick,
            velocity: event.velocity / 127,
          })
          track.active.set(pitch, queue)
        } else {
          const note = queue.notes[queue.next]
          if (note) {
            queue.next++
            if (track.pedal) track.sustained.push({ ...note, release: tick })
            else
              track.notes.push({ ...note, end: Math.max(note.start + 1, tick) })
            if (queue.next === queue.notes.length) track.active.delete(pitch)
          } else unmatched++
        }
      } else if (event.type === 'controller')
        ignore(event.controllerType === 64 ? 'sustain pedal' : 'controller')
      else if (
        [
          'pitchBend',
          'channelAftertouch',
          'noteAftertouch',
          'sysEx',
          'endSysEx',
          'sequencerSpecific',
        ].includes(event.type)
      )
        ignore(event.type)
    }
    end = Math.max(end, tick)
    if (trackName && (index === 0 || format === 2)) title = trackName
    for (const [channel, track] of channels) {
      releasePedal(track, tick)
      for (const queue of track.active.values()) {
        for (const note of queue.notes.slice(queue.next)) {
          inferredEnds++
          track.notes.push({ ...note, end: Math.max(note.start + 1, tick) })
        }
      }
      if (!track.notes.length && !track.programs.length) continue
      const percussion = channel === 9
      track.notes.sort(
        (a, b) => a.start - b.start || a.pitch - b.pitch || a.end - b.end,
      )
      const program =
        track.programs.findLast((p) => p.tick <= (track.notes[0]?.start ?? 0))
          ?.value ?? 0
      const name =
        trackName ||
        instrument ||
        (percussion ? 'Drum kit' : programName(program))
      tracks.push({
        id: `track-${index + 1}-ch-${channel + 1}`,
        name: channels.size > 1 ? `${name} · MIDI ${channel + 1}` : name,
        instrument: percussion
          ? 'GM percussion'
          : instrument || programName(program),
        channel,
        percussion,
        programs: track.programs,
        notes: track.notes,
      })
      for (const note of track.notes) end = Math.max(end, note.end)
    }
  })
  if (!tracks.some((track) => track.notes.length))
    throw new Error('This MIDI sequence contains no playable notes.')
  if (!tempos.some((e) => e.tick === 0))
    warnings.push(
      'The source has no opening tempo. Using the MIDI default of 120 BPM until the first tempo event.',
    )
  if (!meters.some((e) => e.tick === 0))
    warnings.push(
      'The source has no opening time signature. Assuming 4/4 until the first meter event.',
    )
  if (format === 2)
    warnings.push(
      'Format 2 contains independent sequences. Export each sequence separately.',
    )
  if (!ppq)
    warnings.push(
      'The source uses SMPTE timecode. Its timestamps are converted to the selected BPM grid by elapsed time.',
    )
  if (sustainExtensions)
    warnings.push(
      `Rendered pedal sustain as longer note durations for ${sustainExtensions} notes. The source note-off ticks are available in Analyze.`,
    )
  if (
    tracks.some(
      (track) =>
        track.programs.length > 1 ||
        track.programs.some(
          (program) => program.tick > (track.notes[0]?.start ?? 0),
        ),
    )
  ) {
    warnings.push(
      'Program changes are listed in Analyze. The version-1 arrangement uses one suggested sound per FM-1 channel.',
    )
  }
  if (ignored.size)
    warnings.push(
      'Version 1 cannot play these source events: ' +
        [...ignored].map(([name, count]) => `${name} (${count})`).join(', ') +
        '.',
    )
  if (inferredEnds || unmatched)
    warnings.push(
      `Recovered ${inferredEnds} unclosed notes at their track ends and skipped ${unmatched} unmatched note-off events.`,
    )
  return Object.freeze({
    filename,
    title:
      title ||
      filename
        .replace(/\.midi?$/i, '')
        .replace(/[_-]+/g, ' ')
        .trim() ||
      'Imported MIDI',
    format,
    trackCount: data.tracks.length,
    sequence,
    ppq,
    framesPerSecond,
    ticksPerFrame,
    end,
    tempos: tempos.sort((a, b) => a.tick - b.tick),
    meters: meters.sort((a, b) => a.tick - b.tick),
    keys: keys.sort((a, b) => a.tick - b.tick),
    markers: markers.sort((a, b) => a.tick - b.tick),
    tracks,
    warnings,
  })
}
