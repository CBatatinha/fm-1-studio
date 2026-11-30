import { writeMidi, type MidiEvent } from 'midi-file'

const meta = (text: string): MidiEvent => ({
  type: 'trackName',
  text,
  deltaTime: 0,
})
const tempo = (bpm: number, deltaTime = 0): MidiEvent => ({
  type: 'setTempo',
  microsecondsPerBeat: Math.round(60_000_000 / bpm),
  deltaTime,
})
const meter = (
  numerator: number,
  denominator: number,
  deltaTime = 0,
): MidiEvent => ({
  type: 'timeSignature',
  numerator,
  denominator,
  metronome: 24,
  thirtyseconds: 8,
  deltaTime,
})
export const on = (
  channel: number,
  noteNumber: number,
  deltaTime = 0,
  velocity = 100,
): MidiEvent => ({ type: 'noteOn', channel, noteNumber, velocity, deltaTime })
export const off = (
  channel: number,
  noteNumber: number,
  deltaTime = 0,
): MidiEvent => ({
  type: 'noteOff',
  channel,
  noteNumber,
  velocity: 0,
  deltaTime,
})
export const program = (
  channel: number,
  programNumber: number,
  deltaTime = 0,
): MidiEvent => ({ type: 'programChange', channel, programNumber, deltaTime })
export const eot = (deltaTime = 0): MidiEvent => ({
  type: 'endOfTrack',
  deltaTime,
})
export const encode = (
  tracks: MidiEvent[][],
  ppq = 960,
  format: 0 | 1 | 2 = 1,
) =>
  Uint8Array.from(
    writeMidi({
      header: { format, numTracks: tracks.length, ticksPerBeat: ppq },
      tracks,
    }),
  )
export function fixture() {
  return encode([
    [
      meta('Synthetic practice'),
      tempo(120),
      meter(4, 4),
      { type: 'marker', text: 'Intro', deltaTime: 0 },
      { type: 'marker', text: 'Refrain', deltaTime: 3840 },
      tempo(60),
      meter(3, 4, 0),
      eot(3840),
    ],
    [
      meta('Synth Bass'),
      program(0, 38),
      on(0, 40, 1),
      off(0, 40, 119),
      on(0, 43, 3602),
      off(0, 43, 600),
      program(0, 39),
      eot(),
    ],
    [
      meta('Drums'),
      on(9, 36, 0, 127),
      off(9, 36, 23),
      on(9, 42, 42, 64),
      off(9, 42, 23),
      eot(),
    ],
  ])
}
