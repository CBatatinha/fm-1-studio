import { describe, expect, it } from 'vitest'
import demo from '../public/songs/after-hours.json'
import { archiveSchema, songSchema, ticksPerBar } from '../src/schemas/song'
import { arrangement, wrapTick } from '../src/music/arrangement'
import { fitVoicing, isBlack, pitchName, voicing } from '../src/music/theory'

describe('song format', () => {
  it('validates the teaching arrangement and library backup', () => {
    const song = songSchema.parse(demo)
    expect(song.sections).toHaveLength(4)
    expect(
      archiveSchema.safeParse({
        version: 1,
        songs: [song],
        progress: { [song.id]: { favorite: true, practiced: ['intro'] } },
      }).success,
    ).toBe(true)
    expect(
      archiveSchema.safeParse({ version: 1, songs: [song, song] }).success,
    ).toBe(false)
  })
  it('identifies invalid references and pattern overflow with field paths', () => {
    const input = structuredClone(demo)
    input.clips[0].trackId = 'missing'
    input.patterns[0].chords[0].duration = 9000
    const result = songSchema.safeParse(input)
    expect(result.error?.issues.map((i) => i.path)).toEqual([
      ['patterns', 0, 'chords', 0],
      ['clips', 0, 'trackId'],
    ])
  })
})
describe('musical timing and pitch', () => {
  it('uses MIDI pitch numbering for exact pitches, names and accidentals', () => {
    expect([41, 61, 67].map(pitchName)).toEqual(['F2', 'C♯4', 'G4'])
    expect([isBlack(61), isBlack(64), isBlack(65)]).toEqual([
      true,
      false,
      false,
    ])
    expect(voicing(0, 'Major', 4, 1)).toEqual([64, 67, 72])
  })
  it('builds one tick timeline across sections and preserves source pitches', () => {
    const song = songSchema.parse(demo)
    const score = arrangement(song)
    expect(ticksPerBar([6, 8])).toBe(1440)
    expect(score.sections.map((s) => s.start)).toEqual([0, 7680, 15360, 23040])
    expect(
      score.events
        .filter((e) => e.track === 'chords' && e.start === 0)
        .map((e) => e.pitch),
    ).toEqual([45, 55, 60, 64])
    expect(arrangement({ ...song, bpm: 48 }).events).toEqual(score.events)
    expect(wrapTick(7700, 1920, 7680)).toBe(1940)
  })
  it('fits a voicing by pitch class or reports that it cannot fit', () => {
    expect(fitVoicing([40, 48, 55], 60, 72, 0)).toEqual([60, 64, 67])
    expect(fitVoicing([40, 48, 55], 60, 62, 0)).toBeUndefined()
  })
})
