import { describe, it, expect } from 'vitest'
import { parseSource } from '../src/midi/parser'
import { planFor } from '../src/midi/tracks'
import { sourceClock } from '../src/midi/timing'
import { buildArrangement } from '../src/midi/arrangementBuilder'
import { arrangement } from '../src/music/arrangement'
import { findDuplicateParts, separateVoices } from '../src/midi/inference'
import { songSchema } from '../src/schemas/song'
import { encode, eot, fixture, off, on, program } from './midi-fixture'

describe('MIDI import', () => {
  it('extracts actual source events and change metadata', () => {
    const source = parseSource(fixture(), 'practice.mid')
    expect(source.ppq).toBe(960)
    expect(source.title).toBe('Synthetic practice')
    expect(source.tracks[0].notes[0]).toEqual({
      pitch: 40,
      start: 1,
      end: 120,
      velocity: 100 / 127,
    })
    expect(source.tracks[0].programs.map((p) => p.value)).toEqual([38, 39])
    expect(source.tempos.map((p) => p.value)).toEqual([120, 60])
    expect(source.meters.map((p) => p.value)).toEqual([
      [4, 4],
      [3, 4],
    ])
    expect(sourceClock(source)(7680)).toBe(6)
  })
  it('requires a meter decision and normalizes between PPQs using start and end', () => {
    const source = parseSource(fixture(), 'practice.mid')
    const plan = planFor(source, 41, 67)
    plan.artist = 'Example'
    expect(buildArrangement(source, plan).errors).toContain(
      'Confirm the fixed time signature used in the export.',
    )
    plan.acknowledgeMeter = true
    plan.preserveSeconds = false
    plan.blockBars = 1
    const out = buildArrangement(source, plan)
    expect(out.errors).toEqual([])
    expect(songSchema.safeParse(out.song).success).toBe(true)
    const score = arrangement(out.song!)
    expect(
      score.events
        .filter((e) => e.pitch === 43)
        .map((e) => [e.start, e.duration]),
    ).toEqual([[1861, 300]])
    expect(
      out
        .song!.patterns.flatMap((p) => p.notes)
        .filter((n) => n.pitch === 43)
        .map((n) => n.duration),
    ).toEqual([59, 241])
    expect(
      score.events
        .filter((e) => e.voice)
        .map((e) => [e.voice, e.start, e.velocity, e.duration]),
    ).toEqual([
      ['Kick', 0, 1, 12],
      ['Closed hat', 33, 64 / 127, 11],
    ])
    expect(out.report.splitSegments).toBe(1)
  })
  it('handles independent format-2 sequences and invalid files', () => {
    const bytes = encode(
      [
        [on(0, 48), off(0, 48, 100), eot()],
        [on(0, 65), off(0, 65, 120), eot()],
      ],
      480,
      2,
    )
    expect(parseSource(bytes, 'two.mid', 1).tracks[0].notes[0].pitch).toBe(65)
    expect(() => parseSource(bytes.subarray(0, -1), 'broken.mid')).toThrow(
      /unexpectedly/,
    )
    expect(() => parseSource(new Uint8Array(3), 'wrong.mid')).toThrow(
      /Standard MIDI/,
    )
  })
})

describe('MIDI arrangement decisions', () => {
  it('maps a complex program and drum mix to five channels without discarding events', () => {
    const rows = Array.from({ length: 22 }, (_, i) => {
      const programs = [38, 81, 16, 0, 12]
      const channel = i % 5 === 3 ? 9 : i % 5
      const role = i % 5
      const pitch = [40, 72, 55, 36, 79][role]
      return [
        {
          type: 'trackName' as const,
          text: ['Bass', 'Saw', 'Organ', 'Kit', 'Mallet'][role],
          deltaTime: 0,
        },
        program(channel, programs[role]),
        ...(role === 2
          ? [
              on(channel, pitch),
              on(channel, pitch + 4),
              on(channel, pitch + 7),
              off(channel, pitch, 480),
              off(channel, pitch + 4),
              off(channel, pitch + 7),
            ]
          : [on(channel, pitch, 0), off(channel, pitch, 120)]),
        eot(),
      ]
    })
    const source = parseSource(encode(rows, 480), 'multi.mid')
    const out = buildArrangement(source, planFor(source, 41, 67))
    expect(out.errors).toEqual([])
    expect(out.song?.tracks.map((t) => t.role)).toEqual([
      'Bass',
      'Lead',
      'Chords',
      'Drums',
      'Arpeggio',
    ])
    expect(out.report.retainedNotes).toBe(30)
    expect(out.report.excludedNotes).toBe(0)
    expect(out.report.drumHits).toBe(4)
  })

  it('preserves every event during voice separation and reuses recurring harmony', () => {
    const stack = (delta: number) => [
      on(0, 48, delta),
      on(0, 52),
      on(0, 55),
      on(0, 60),
      off(0, 48, 720),
      off(0, 52),
      off(0, 55),
      off(0, 60),
      on(0, 57, 30),
      off(0, 57, 260),
    ]
    const source = parseSource(
      encode(
        [
          [
            { type: 'trackName', text: 'Flute', deltaTime: 0 },
            program(0, 73),
            ...stack(0),
            ...stack(910),
            eot(910),
          ],
        ],
        480,
        0,
      ),
      'voices.mid',
    )
    const plan = planFor(source, 41, 67)
    expect(plan.mappings[0].channel).toBe(2)
    const voices = separateVoices(plan.mappings[0], 480)
    expect(voices.length).toBeGreaterThan(1)
    expect(voices.flatMap((v) => v.notes)).toHaveLength(10)
    expect(new Set(voices.flatMap((v) => v.notes)).size).toBe(10)
    plan.blockBars = 1
    plan.structure = 'learning'
    const out = buildArrangement(source, plan)
    expect(out.errors).toEqual([])
    expect(out.report.repeatInstances).toBe(1)
    expect(out.report.chordGroups).toBe(2)
    expect(out.song?.sections).toEqual([
      { id: 'section-1', name: 'Pattern A', bars: 2 },
    ])
    const chord = out.song!.patterns[0].chords[0]
    expect(chord.pitches).toEqual([48, 52, 55, 60])
    expect(chord.fingering?.length).toBe(chord.pitches.length)
    expect(arrangement(out.song!).events).toHaveLength(10)
  })

  it('identifies exact, jittered, and octave layers and only removes selected redundancy', () => {
    const line = (pitch: number, shift = 0) => [
      on(0, pitch, shift),
      off(0, pitch, 121),
      on(0, pitch + 2, 94),
      off(0, pitch + 2, 80),
      eot(),
    ]
    const source = parseSource(
      encode([line(60), line(60), line(60, 4), line(72)], 480),
      'layers.mid',
    )
    const plan = planFor(source, 41, 67)
    plan.mappings = plan.mappings.map((row) => ({ ...row, channel: 1 }))
    expect(
      new Set(findDuplicateParts(plan.mappings).map((pair) => pair.kind)),
    ).toEqual(new Set(['Exact layer', 'Near layer', 'Octave double']))
    expect(buildArrangement(source, plan).report.retainedNotes).toBe(8)
    plan.deduplicate = true
    const out = buildArrangement(source, plan)
    expect(out.report.duplicateNotes).toBe(2)
    expect(out.report.retainedNotes).toBe(6)
    const pitches = arrangement(out.song!).events.map((e) => e.pitch)
    expect(pitches).toContain(72)
    expect(pitches).toContain(60)
  })

  it('keeps elapsed time at half tempo and merges multiple drum parts into one channel', () => {
    const source = parseSource(
      encode(
        [
          [
            { type: 'setTempo', microsecondsPerBeat: 230769, deltaTime: 0 },
            eot(3840),
          ],
          [program(0, 38), on(0, 40, 963), off(0, 40, 481), eot()],
          [on(9, 36, 0, 127), off(9, 36, 40), eot()],
          [on(9, 51, 157, 75), off(9, 51, 30), eot()],
        ],
        480,
      ),
      'double-grid.mid',
    )
    const plan = planFor(source, 41, 67)
    plan.tempo = 'half'
    plan.drumOverrides = { 51: 'Open hat' }
    const out = buildArrangement(source, plan)
    const score = arrangement(out.song!)
    expect(out.song!.bpm).toBeCloseTo(130, 2)
    expect(out.song!.tracks.filter((t) => t.role === 'Drums')).toHaveLength(1)
    const event = score.events.find((e) => e.pitch === 40)!
    expect(event.start).toBe(482)
    expect(event.duration).toBe(240)
    expect(score.events.find((e) => e.voice === 'Open hat')?.start).toBe(79)
  })

  it('retains sustain as an effective duration and fits a whole phrase without changing intervals', () => {
    const source = parseSource(
      encode(
        [
          [
            on(0, 72),
            {
              type: 'controller',
              channel: 0,
              controllerType: 64,
              value: 127,
              deltaTime: 0,
            },
            off(0, 72, 120),
            on(0, 76, 120),
            off(0, 76, 120),
            {
              type: 'controller',
              channel: 0,
              controllerType: 64,
              value: 0,
              deltaTime: 120,
            },
            eot(),
          ],
        ],
        480,
        0,
      ),
      'pedal.mid',
    )
    expect(source.tracks[0].notes.map((n) => [n.release, n.end])).toEqual([
      [120, 480],
      [360, 480],
    ])
    const plan = planFor(source, 41, 67)
    plan.mode = 'fit'
    const out = buildArrangement(source, plan)
    expect(arrangement(out.song!).events.map((e) => e.pitch)).toEqual([60, 64])
    expect(out.report.octaveNotes).toBe(2)
    expect(source.tracks[0].notes.map((n) => n.pitch)).toEqual([72, 76])
  })
})

it('suggests a finer, shorter loop within the step limit and keeps quantized gates on grid', () => {
  const source = parseSource(
    encode([[on(0, 60, 60), off(0, 60, 60), eot(1800)]], 480, 0),
    'grid.mid',
  )
  const plan = planFor(source, 41, 67)
  const precise = buildArrangement(source, plan)
  expect(precise.song!.tracks[0]).toMatchObject({
    loopBars: 2,
    sloop: expect.stringContaining('1/32 (64 steps)'),
  })
  plan.quantize = 120
  const quantized = buildArrangement(source, plan)
  expect(arrangement(quantized.song!).events[0]).toMatchObject({
    start: 120,
    duration: 120,
  })
  expect(quantized.song!.tracks[0].sloop).toContain('1/16 (64 steps)')
})
